CREATE TABLE work_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_id uuid NOT NULL REFERENCES shifts(id),
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  active boolean NOT NULL DEFAULT true,
  CHECK (starts_at < ends_at),
  UNIQUE (shift_id, id)
);

ALTER TABLE assignments
  ADD COLUMN work_period_id uuid,
  ADD FOREIGN KEY (shift_id, work_period_id) REFERENCES work_periods (shift_id, id),
  ADD CHECK (sector_id IS NOT NULL OR work_period_id IS NULL);

CREATE INDEX assignments_period_capacity_idx ON assignments (shift_id, work_period_id, sector_id);

CREATE FUNCTION available_work_slots(target_shift uuid)
RETURNS TABLE (
  sector_id uuid, work_period_id uuid, male_only boolean, sort_order integer,
  starts_at time, occupied bigint
)
LANGUAGE sql STABLE
AS $$
  WITH active_periods AS (
    SELECT id, starts_at FROM work_periods WHERE shift_id = target_shift AND active
  ), slots AS (
    SELECT id, starts_at FROM active_periods
    UNION ALL
    SELECT NULL, NULL WHERE NOT EXISTS (SELECT 1 FROM active_periods)
  )
  SELECT s.id, w.id, s.male_only, s.position, w.starts_at, count(a.shift_id)
  FROM sectors s CROSS JOIN slots w
  LEFT JOIN assignments a ON a.sector_id = s.id AND a.shift_id = target_shift
    AND a.work_period_id IS NOT DISTINCT FROM w.id
  WHERE s.active
  GROUP BY s.id, w.id, w.starts_at
  HAVING count(a.shift_id) < s.capacity;
$$;

CREATE OR REPLACE FUNCTION fill_shift_vacancies(target_shift uuid)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  next_registration uuid;
  next_sector uuid;
  next_period uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM shifts WHERE id = target_shift AND active) THEN
    RETURN;
  END IF;

  LOOP
    SELECT a.registration_id, s.sector_id, s.work_period_id INTO next_registration, next_sector, next_period
    FROM assignments a
    JOIN registrations r ON r.id = a.registration_id
    JOIN available_work_slots(target_shift) s ON (NOT s.male_only OR r.sex = 'masculino')
      AND (a.sector_id IS NULL OR (a.sector_id = s.sector_id AND s.work_period_id IS NOT NULL))
    WHERE a.shift_id = target_shift AND a.work_period_id IS NULL
    -- Give previously assigned volunteers a time in their sector before filling places from the reserve.
    ORDER BY a.sector_id IS NULL, r.created_at, r.id, s.occupied, s.sort_order, s.starts_at
    LIMIT 1;
    EXIT WHEN NOT FOUND;

    UPDATE assignments SET sector_id = next_sector, work_period_id = next_period
    WHERE shift_id = target_shift AND registration_id = next_registration;
  END LOOP;
END;
$$;

DROP FUNCTION available_shift_sectors(uuid);
