CREATE TABLE event_links (
  slug text PRIMARY KEY,
  event_id uuid NOT NULL REFERENCES events(id)
);

ALTER TABLE events
  ADD COLUMN public_slug text UNIQUE REFERENCES event_links(slug);

CREATE FUNCTION set_event_public_slug(target_event uuid, event_name text, first_day date)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  name_slug text;
  base_slug text;
  candidate text;
  suffix integer := 1;
BEGIN
  name_slug := regexp_replace(normalize(lower(event_name), NFKD), U&'[\0300-\036f]', '', 'g');
  name_slug := trim(both '-' FROM left(regexp_replace(name_slug, '[^a-z0-9]+', '-', 'g'), 100));
  base_slug := coalesce(nullif(name_slug, ''), 'evento') || '-' || to_char(first_day, 'DD-MM-YYYY');
  candidate := base_slug;

  LOOP
    INSERT INTO event_links (slug, event_id) VALUES (candidate, target_event)
    ON CONFLICT (slug) DO NOTHING;
    EXIT WHEN EXISTS (
      SELECT 1 FROM event_links WHERE slug = candidate AND event_id = target_event
    );
    suffix := suffix + 1;
    candidate := base_slug || '-' || suffix;
  END LOOP;

  UPDATE events SET public_slug = candidate
  WHERE id = target_event AND public_slug IS DISTINCT FROM candidate;
END;
$$;

SELECT set_event_public_slug(id, name, first_day)
FROM (
  SELECT e.id, e.name, e.created_at, min(s.day) AS first_day
  FROM events e JOIN shifts s ON s.event_id = e.id AND s.active
  GROUP BY e.id
) existing_events
ORDER BY created_at, id;
