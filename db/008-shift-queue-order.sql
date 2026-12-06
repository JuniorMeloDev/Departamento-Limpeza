ALTER TABLE assignments ADD COLUMN joined_at timestamptz;

UPDATE assignments a SET joined_at = r.created_at
FROM registrations r WHERE r.id = a.registration_id;

ALTER TABLE assignments
  ALTER COLUMN joined_at SET NOT NULL,
  ALTER COLUMN joined_at SET DEFAULT clock_timestamp();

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
    JOIN available_work_slots(target_shift) s ON (s.required_sex IS NULL OR r.sex = s.required_sex)
      AND (a.sector_id IS NULL OR (a.sector_id = s.sector_id AND s.work_period_id IS NOT NULL))
    WHERE a.shift_id = target_shift AND a.work_period_id IS NULL
    -- Give previously assigned volunteers a time in their sector before filling places from the reserve.
    ORDER BY a.sector_id IS NULL, a.joined_at, r.id, s.occupied, s.sort_order, s.starts_at
    LIMIT 1;
    EXIT WHEN NOT FOUND;

    UPDATE assignments SET sector_id = next_sector, work_period_id = next_period
    WHERE shift_id = target_shift AND registration_id = next_registration;
  END LOOP;
END;
$$;
