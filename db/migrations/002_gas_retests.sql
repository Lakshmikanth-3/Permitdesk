CREATE TABLE gas_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  permit_id uuid NOT NULL REFERENCES permits(id),
  actor_id uuid NOT NULL REFERENCES users(id),
  test_time timestamptz NOT NULL,
  data jsonb NOT NULL CHECK(jsonb_typeof(data) = 'object'),
  comment text NOT NULL CHECK(length(btrim(comment)) > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX gas_tests_latest ON gas_tests(permit_id, created_at DESC);
CREATE TRIGGER immutable_gas_test BEFORE UPDATE OR DELETE OR TRUNCATE ON gas_tests FOR EACH STATEMENT EXECUTE FUNCTION immutable_record();

CREATE FUNCTION guard_gas_retest() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p permits; reviewer users; suspended_at timestamptz; previous_time timestamptz;
BEGIN
  SELECT * INTO p FROM permits WHERE id=NEW.permit_id FOR UPDATE;
  SELECT * INTO reviewer FROM users WHERE id=NEW.actor_id;
  IF NOT reviewer.active OR reviewer.role NOT IN ('SAFETY_OFFICER','ADMIN') OR reviewer.id=p.requester_id THEN
    RAISE EXCEPTION 'Independent safety review is required for a gas retest';
  END IF;
  IF p.status <> 'SUSPENDED' OR p.type NOT IN ('HOT_WORK','CONFINED_SPACE') OR p.planned_end <= clock_timestamp() THEN
    RAISE EXCEPTION 'Gas retests require a suspended, unexpired gas permit';
  END IF;
  SELECT max(created_at) INTO suspended_at FROM audit_events
    WHERE permit_id=p.id AND action='STATE_CHANGED' AND to_value='"SUSPENDED"'::jsonb;
  SELECT max(test_time) INTO previous_time FROM gas_tests WHERE permit_id=p.id;
  IF suspended_at IS NULL OR NEW.test_time < suspended_at OR NEW.test_time > clock_timestamp()
    OR (previous_time IS NOT NULL AND NEW.test_time < previous_time) THEN
    RAISE EXCEPTION 'Retest must be performed after suspension and previous tests, not in the future';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER gas_retest_guard BEFORE INSERT ON gas_tests FOR EACH ROW EXECUTE FUNCTION guard_gas_retest();
