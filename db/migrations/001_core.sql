CREATE TABLE plants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL UNIQUE,
  timezone text NOT NULL DEFAULT 'Asia/Kolkata'
);
CREATE TABLE areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), plant_id uuid NOT NULL REFERENCES plants(id),
  name text NOT NULL, active boolean NOT NULL DEFAULT true, UNIQUE(plant_id, name)
);
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
  email text NOT NULL UNIQUE CHECK(email = lower(email)), password_hash text NOT NULL,
  role text NOT NULL CHECK(role IN ('REQUESTER','AREA_OWNER','SAFETY_OFFICER','ADMIN')),
  active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE user_areas (
  user_id uuid NOT NULL REFERENCES users(id), area_id uuid NOT NULL REFERENCES areas(id),
  PRIMARY KEY(user_id, area_id)
);
CREATE TABLE equipment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), area_id uuid NOT NULL REFERENCES areas(id),
  tag text NOT NULL UNIQUE, name text NOT NULL, active boolean NOT NULL DEFAULT true,
  UNIQUE(id, area_id)
);
CREATE TABLE sessions (
  token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE login_attempts (
  id bigserial PRIMARY KEY, email text NOT NULL, attempted_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX login_attempts_window ON login_attempts(email, attempted_at);
CREATE SEQUENCE permit_number_seq START 1001;
CREATE TABLE permits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE DEFAULT ('PTW-' || lpad(nextval('permit_number_seq')::text, 5, '0')),
  type text NOT NULL CHECK(type IN ('HOT_WORK','CONFINED_SPACE','WORKING_AT_HEIGHT','ELECTRICAL_LOTO')),
  schema_version integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','PENDING_APPROVAL','APPROVED','ACTIVE','SUSPENDED','REJECTED','EXPIRED','CLOSED','CLOSED_VERIFIED','CANCELLED')),
  requester_id uuid NOT NULL REFERENCES users(id), equipment_id uuid, area_id uuid REFERENCES areas(id),
  title text NOT NULL DEFAULT '', team text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '',
  exact_location text NOT NULL DEFAULT '', planned_start timestamptz, planned_end timestamptz,
  original_end timestamptz, extended_hours integer NOT NULL DEFAULT 0 CHECK(extended_hours BETWEEN 0 AND 4),
  hazards jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(hazards) = 'array'),
  ppe jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(ppe) = 'array'),
  precautions jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(precautions) = 'array'),
  additional_precautions text NOT NULL DEFAULT '', work_order_ref text NOT NULL DEFAULT '', reference_url text NOT NULL DEFAULT '',
  type_data jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(type_data) = 'object'),
  revision integer NOT NULL DEFAULT 1, content_revision integer NOT NULL DEFAULT 1,
  completion_notes text, verification_notes text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY(equipment_id, area_id) REFERENCES equipment(id, area_id),
  CHECK((equipment_id IS NULL) = (area_id IS NULL)),
  CHECK(planned_start IS NULL OR planned_end IS NULL OR planned_start < planned_end)
);
CREATE INDEX permits_expiry ON permits(planned_end) WHERE status IN ('PENDING_APPROVAL','APPROVED','ACTIVE','SUSPENDED');
CREATE INDEX permits_location_window ON permits(area_id, planned_start, planned_end);
CREATE INDEX permits_requester ON permits(requester_id, status);
CREATE TABLE approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), permit_id uuid NOT NULL REFERENCES permits(id),
  content_revision integer NOT NULL, role text NOT NULL CHECK(role IN ('AREA_OWNER','SAFETY_OFFICER')),
  actor_id uuid NOT NULL REFERENCES users(id), decision text NOT NULL CHECK(decision IN ('APPROVED','REJECTED')),
  comment text NOT NULL, signature text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE(permit_id, content_revision, role), UNIQUE(permit_id, content_revision, actor_id)
);
CREATE TABLE audit_events (
  id bigserial PRIMARY KEY, permit_id uuid NOT NULL REFERENCES permits(id),
  actor_id uuid REFERENCES users(id), actor_name text NOT NULL, action text NOT NULL,
  from_value jsonb, to_value jsonb, comment text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX audit_permit_timeline ON audit_events(permit_id, id);
CREATE TABLE work_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), permit_id uuid NOT NULL REFERENCES permits(id),
  actor_id uuid NOT NULL REFERENCES users(id), minutes integer NOT NULL CHECK(minutes BETWEEN 1 AND 480),
  note text NOT NULL CHECK(length(btrim(note)) > 0), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), permit_id uuid NOT NULL REFERENCES permits(id),
  name text NOT NULL, company text NOT NULL, recorded_by uuid NOT NULL REFERENCES users(id),
  entered_at timestamptz NOT NULL DEFAULT clock_timestamp(), exited_at timestamptz,
  exit_recorded_by uuid REFERENCES users(id), CHECK(exited_at IS NULL OR exited_at >= entered_at)
);
CREATE UNIQUE INDEX one_open_entry_per_person ON entries(permit_id, lower(name)) WHERE exited_at IS NULL;
CREATE TABLE extension_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), permit_id uuid NOT NULL REFERENCES permits(id),
  requester_id uuid NOT NULL REFERENCES users(id), hours integer NOT NULL CHECK(hours BETWEEN 1 AND 2),
  reason text NOT NULL CHECK(length(btrim(reason)) > 0), status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','APPROVED','REJECTED')),
  decision_by uuid REFERENCES users(id), decision_comment text, decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE UNIQUE INDEX one_pending_extension ON extension_requests(permit_id) WHERE status = 'PENDING';

CREATE FUNCTION immutable_record() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'This record is immutable'; END;
$$;
CREATE TRIGGER immutable_audit BEFORE UPDATE OR DELETE OR TRUNCATE ON audit_events FOR EACH STATEMENT EXECUTE FUNCTION immutable_record();
CREATE TRIGGER immutable_approval BEFORE UPDATE OR DELETE OR TRUNCATE ON approvals FOR EACH STATEMENT EXECUTE FUNCTION immutable_record();
CREATE TRIGGER immutable_work_log BEFORE UPDATE OR DELETE OR TRUNCATE ON work_logs FOR EACH STATEMENT EXECUTE FUNCTION immutable_record();

CREATE FUNCTION audit_event(p_id uuid, event_action text, before_value jsonb, after_value jsonb, event_comment text DEFAULT '') RETURNS void LANGUAGE plpgsql AS $$
DECLARE a_id uuid; a_name text;
BEGIN
  a_id := nullif(current_setting('app.actor_id', true), '')::uuid;
  SELECT name INTO a_name FROM users WHERE id = a_id;
  INSERT INTO audit_events(permit_id, actor_id, actor_name, action, from_value, to_value, comment)
    VALUES(p_id, a_id, coalesce(a_name, 'System'), event_action, before_value, after_value, event_comment);
END;
$$;
CREATE FUNCTION audit_permit() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE field_name text; old_value jsonb; new_value jsonb; event_comment text;
BEGIN
  event_comment := coalesce(current_setting('app.comment', true), '');
  IF TG_OP = 'INSERT' THEN
    PERFORM audit_event(NEW.id, 'CREATED', NULL, jsonb_build_object('status',NEW.status,'title',NEW.title,'type',NEW.type), event_comment);
  ELSE
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      PERFORM audit_event(NEW.id, CASE WHEN NEW.status = 'EXPIRED' THEN 'EXPIRED' ELSE 'STATE_CHANGED' END, to_jsonb(OLD.status), to_jsonb(NEW.status), event_comment);
    END IF;
    FOR field_name, new_value IN SELECT key, value FROM jsonb_each(to_jsonb(NEW) - ARRAY['status','updated_at','revision','content_revision']) LOOP
      old_value := to_jsonb(OLD) -> field_name;
      IF old_value IS DISTINCT FROM new_value THEN
        PERFORM audit_event(NEW.id, 'FIELD_EDITED', jsonb_build_object('field',field_name,'value',old_value), jsonb_build_object('field',field_name,'value',new_value), event_comment);
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER permit_audit AFTER INSERT OR UPDATE ON permits FOR EACH ROW EXECUTE FUNCTION audit_permit();

CREATE FUNCTION guard_approval() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p permits; actor users;
BEGIN
  SELECT * INTO p FROM permits WHERE id = NEW.permit_id FOR UPDATE;
  SELECT * INTO actor FROM users WHERE id = NEW.actor_id;
  IF actor.id = p.requester_id THEN RAISE EXCEPTION 'Self approval is forbidden'; END IF;
  IF NOT actor.active OR (actor.role <> NEW.role AND actor.role <> 'ADMIN') THEN RAISE EXCEPTION 'Wrong approval role'; END IF;
  IF actor.role = 'AREA_OWNER' AND NOT EXISTS(SELECT 1 FROM user_areas WHERE user_id = actor.id AND area_id = p.area_id) THEN RAISE EXCEPTION 'Area not assigned'; END IF;
  IF p.status <> 'PENDING_APPROVAL' OR p.content_revision <> NEW.content_revision OR p.planned_end <= clock_timestamp() THEN RAISE EXCEPTION 'Permit is not awaiting a valid approval'; END IF;
  IF length(btrim(NEW.comment)) = 0 THEN RAISE EXCEPTION 'Approval decision comment is required'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER approval_guard BEFORE INSERT ON approvals FOR EACH ROW EXECUTE FUNCTION guard_approval();
CREATE FUNCTION audit_approval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM audit_event(NEW.permit_id, NEW.decision, NULL, jsonb_build_object('role',NEW.role,'actorId',NEW.actor_id,'contentRevision',NEW.content_revision), NEW.comment);
  RETURN NEW;
END;
$$;
CREATE TRIGGER approval_audit AFTER INSERT ON approvals FOR EACH ROW EXECUTE FUNCTION audit_approval();

CREATE FUNCTION guard_activation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE approval_count integer; actor_count integer;
BEGIN
  IF NEW.status = 'ACTIVE' AND OLD.status <> 'ACTIVE' THEN
    IF OLD.status NOT IN ('APPROVED','SUSPENDED') THEN RAISE EXCEPTION 'Illegal activation'; END IF;
    IF NEW.planned_start > clock_timestamp() OR NEW.planned_end <= clock_timestamp() THEN RAISE EXCEPTION 'Outside validity window'; END IF;
    SELECT count(DISTINCT role), count(DISTINCT actor_id) INTO approval_count, actor_count FROM approvals
      WHERE permit_id = NEW.id AND content_revision = NEW.content_revision AND decision = 'APPROVED' AND actor_id <> NEW.requester_id;
    IF approval_count <> 2 OR actor_count <> 2 THEN RAISE EXCEPTION 'Both independent approvals are required'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER activation_guard BEFORE UPDATE ON permits FOR EACH ROW EXECUTE FUNCTION guard_activation();

CREATE FUNCTION guard_work() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p permits;
BEGIN
  SELECT * INTO p FROM permits WHERE id = NEW.permit_id FOR UPDATE;
  IF p.status <> 'ACTIVE' OR p.planned_start > clock_timestamp() OR p.planned_end <= clock_timestamp() THEN RAISE EXCEPTION 'Work requires a currently active permit'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER work_guard BEFORE INSERT ON work_logs FOR EACH ROW EXECUTE FUNCTION guard_work();
CREATE TRIGGER entry_guard BEFORE INSERT ON entries FOR EACH ROW EXECUTE FUNCTION guard_work();

CREATE FUNCTION expire_due_permits() RETURNS integer LANGUAGE plpgsql AS $$
DECLARE p permits; affected integer := 0;
BEGIN
  PERFORM set_config('app.actor_id','',true);
  PERFORM set_config('app.comment','Validity window ended. Stop work; a new permit is required.',true);
  FOR p IN SELECT * FROM permits WHERE status IN ('PENDING_APPROVAL','APPROVED','ACTIVE','SUSPENDED') AND planned_end <= clock_timestamp() ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 500 LOOP
    UPDATE permits SET status = 'EXPIRED', revision = revision + 1, updated_at = clock_timestamp() WHERE id = p.id;
    UPDATE extension_requests SET status = 'REJECTED', decision_comment = 'Permit expired before extension approval', decided_at = clock_timestamp() WHERE permit_id = p.id AND status = 'PENDING';
    affected := affected + 1;
  END LOOP;
  RETURN affected;
END;
$$;
