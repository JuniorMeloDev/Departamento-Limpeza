ALTER TABLE registrations
  ADD COLUMN sex text CHECK (sex IN ('masculino', 'feminino'));

ALTER TABLE sectors
  ADD COLUMN male_only boolean NOT NULL DEFAULT false;

UPDATE sectors SET male_only = true
WHERE name ~* '\mbanheiros?\s+masculinos?\M';
