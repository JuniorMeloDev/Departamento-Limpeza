CREATE TABLE sector_supervisors (
  shift_id uuid NOT NULL REFERENCES shifts(id),
  sector_id uuid NOT NULL REFERENCES sectors(id),
  names text[] NOT NULL CHECK (cardinality(names) > 0),
  PRIMARY KEY (shift_id, sector_id)
);
