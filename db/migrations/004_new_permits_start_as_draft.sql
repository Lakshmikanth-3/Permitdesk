-- The activation guard runs on UPDATE only, so a row inserted directly as ACTIVE skipped the two approvals.
-- Every permit must now start as a draft and reach other states through guarded updates.
CREATE FUNCTION guard_new_permit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'New permits must start as drafts'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER new_permit_guard BEFORE INSERT ON permits FOR EACH ROW EXECUTE FUNCTION guard_new_permit();
