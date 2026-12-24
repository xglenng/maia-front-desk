-- Extend accepted request categories; preserve every existing form, link and submission.
ALTER TABLE request_forms DROP CONSTRAINT request_forms_type_check;
ALTER TABLE request_forms ADD CONSTRAINT request_forms_type_check CHECK (request_type IN ('PIERCING_REQUEST','TATTOO_REQUEST','HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST','BARBER_REQUEST','MASSAGE_REQUEST','GENERAL_REQUEST'));
ALTER TABLE request_submissions DROP CONSTRAINT request_submissions_type_check;
ALTER TABLE request_submissions ADD CONSTRAINT request_submissions_type_check CHECK (request_type IN ('PIERCING_REQUEST','TATTOO_REQUEST','HAIR_REQUEST','NAILS_REQUEST','ESTHETICS_REQUEST','BARBER_REQUEST','MASSAGE_REQUEST','GENERAL_REQUEST'));
