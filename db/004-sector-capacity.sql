ALTER TABLE sectors
  ADD COLUMN capacity integer NOT NULL DEFAULT 1 CHECK (capacity >= 0);

-- Existing assignments set the minimum starting capacity for each sector.
UPDATE sectors s SET capacity = peak.occupied
FROM (
  SELECT sector_id, max(occupied)::integer AS occupied
  FROM (
    SELECT sector_id, count(*) AS occupied
    FROM assignments GROUP BY sector_id, shift_id
  ) per_shift
  GROUP BY sector_id
) peak
WHERE s.id = peak.sector_id AND peak.occupied > s.capacity;

-- An assignment without a sector is waiting for a place in that shift.
ALTER TABLE assignments ALTER COLUMN sector_id DROP NOT NULL;

CREATE INDEX assignments_waiting_idx ON assignments (shift_id) WHERE sector_id IS NULL;

CREATE FUNCTION available_shift_sectors(target_shift uuid)
RETURNS TABLE (id uuid, male_only boolean, sort_order integer, occupied bigint)
LANGUAGE sql STABLE
AS $$
  SELECT s.id, s.male_only, s.position, count(a.shift_id)
  FROM sectors s
  LEFT JOIN assignments a ON a.sector_id = s.id AND a.shift_id = target_shift
  WHERE s.active
  GROUP BY s.id
  HAVING count(a.shift_id) < s.capacity;
$$;

CREATE FUNCTION fill_shift_vacancies(target_shift uuid)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  next_registration uuid;
  next_sector uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM shifts WHERE id = target_shift AND active) THEN
    RETURN;
  END IF;

  LOOP
    SELECT a.registration_id, s.id INTO next_registration, next_sector
    FROM assignments a
    JOIN registrations r ON r.id = a.registration_id
    JOIN available_shift_sectors(target_shift) s ON NOT s.male_only OR r.sex = 'masculino'
    WHERE a.shift_id = target_shift AND a.sector_id IS NULL
    ORDER BY r.created_at, r.id, s.occupied, s.sort_order
    LIMIT 1;
    EXIT WHEN NOT FOUND;

    UPDATE assignments SET sector_id = next_sector
    WHERE shift_id = target_shift AND registration_id = next_registration;
  END LOOP;
END;
$$;
