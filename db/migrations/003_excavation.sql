-- Extend the discriminator without a new form, API route or lifecycle table.
ALTER TABLE permits DROP CONSTRAINT permits_type_check;
ALTER TABLE permits ADD CONSTRAINT permits_type_check
  CHECK(type IN ('HOT_WORK','CONFINED_SPACE','WORKING_AT_HEIGHT','ELECTRICAL_LOTO','EXCAVATION'));
