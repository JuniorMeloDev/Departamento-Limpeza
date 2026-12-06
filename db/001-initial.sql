CREATE TABLE events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  open boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id),
  day date NOT NULL CHECK (extract(isodow FROM day) IN (5, 6, 7)),
  period text NOT NULL CHECK (period IN ('manha', 'tarde')),
  active boolean NOT NULL DEFAULT true,
  UNIQUE (event_id, day, period),
  UNIQUE (event_id, id)
);

CREATE TABLE sectors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  position integer GENERATED ALWAYS AS IDENTITY
);

CREATE UNIQUE INDEX sectors_name_idx ON sectors (lower(name));

CREATE TABLE registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events(id),
  name text NOT NULL,
  phone text NOT NULL,
  congregation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, id)
);

CREATE UNIQUE INDEX registrations_person_idx ON registrations (event_id, phone, lower(name));

CREATE TABLE assignments (
  event_id uuid NOT NULL,
  registration_id uuid NOT NULL,
  shift_id uuid NOT NULL,
  sector_id uuid NOT NULL REFERENCES sectors(id),
  PRIMARY KEY (registration_id, shift_id),
  FOREIGN KEY (event_id, registration_id) REFERENCES registrations(event_id, id),
  FOREIGN KEY (event_id, shift_id) REFERENCES shifts(event_id, id)
);

CREATE INDEX assignments_shift_sector_idx ON assignments (shift_id, sector_id);

INSERT INTO sectors (name) VALUES
  ('Área atrás do palco'),
  ('Banheiro masculino bloco A'),
  ('Banheiro masculino bloco C'),
  ('Banheiro feminino bloco A'),
  ('Banheiro feminino bloco C'),
  ('Depto. da Limpeza (Almoxarifado)');
