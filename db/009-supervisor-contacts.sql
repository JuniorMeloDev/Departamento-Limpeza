CREATE TABLE sector_supervisor_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id uuid NOT NULL REFERENCES shifts(id),
  sector_id uuid NOT NULL REFERENCES sectors(id),
  name text NOT NULL,
  phone text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sector_supervisor_contacts_shift_idx
  ON sector_supervisor_contacts (shift_id, sector_id, created_at);

INSERT INTO sector_supervisor_contacts (shift_id, sector_id, name, phone)
SELECT shift_id, sector_id, supervisor_name, ''
FROM sector_supervisors, unnest(names) AS supervisor_name;

DROP TABLE sector_supervisors;
