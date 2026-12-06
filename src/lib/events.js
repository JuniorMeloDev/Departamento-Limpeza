import 'server-only';
import { db, transaction } from './db.js';

export async function listEvents() {
  const { rows } = await db().query(`
    SELECT e.id, e.name, e.open,
      (SELECT min(day)::text FROM shifts WHERE event_id = e.id AND active) AS first_day,
      (SELECT count(*)::int FROM registrations WHERE event_id = e.id) AS volunteers
    FROM events e ORDER BY e.created_at DESC
  `);
  return rows;
}

export async function getEvent(id, slug = null) {
  const { rows } = await db().query(`
    SELECT e.id, e.name, e.open, e.public_slug, coalesce((
      SELECT json_agg(json_build_object(
        'id', s.id, 'day', s.day::text, 'period', s.period, 'active', s.active,
        'workPeriods', coalesce((
          SELECT json_agg(json_build_object(
            'id', p.id, 'start', left(p.starts_at::text, 5),
            'end', left(p.ends_at::text, 5), 'active', p.active
          ) ORDER BY p.starts_at, p.ends_at, p.id)
          FROM work_periods p WHERE p.shift_id = s.id
        ), '[]'::json)
      ) ORDER BY s.day, s.period)
      FROM shifts s WHERE s.event_id = e.id
    ), '[]'::json) AS shifts
    FROM events e WHERE e.id = coalesce($1::uuid, (SELECT event_id FROM event_links WHERE slug = $2))
  `, [id, slug]);
  return rows[0];
}

export async function getSectors() {
  const { rows } = await db().query('SELECT id, name, active, required_sex, capacity FROM sectors ORDER BY position');
  return rows;
}

export async function getAssignments(eventId) {
  const { rows } = await db().query(`
    SELECT a.shift_id, a.work_period_id, a.sector_id, a.registration_id, r.name, r.phone, r.congregation, r.sex
    FROM assignments a JOIN registrations r ON r.id = a.registration_id
    WHERE a.event_id = $1
    ORDER BY CASE WHEN a.sector_id IS NULL THEN r.created_at END,
      CASE WHEN a.sector_id IS NULL THEN r.id END, lower(r.name), r.id
  `, [eventId]);
  return rows;
}

async function lockEvent(client, id) {
  const { rows } = await client.query('SELECT id, open FROM events WHERE id = $1 FOR UPDATE', [id]);
  return rows[0];
}

async function fillWaitingShifts(client, eventId = null) {
  await client.query(`
    SELECT fill_shift_vacancies(s.id) FROM shifts s
    WHERE s.active AND ($1::uuid IS NULL OR s.event_id = $1)
      AND EXISTS (SELECT 1 FROM assignments a WHERE a.shift_id = s.id AND a.work_period_id IS NULL
        AND (a.sector_id IS NULL OR EXISTS (SELECT 1 FROM work_periods p WHERE p.shift_id = s.id AND p.active)))
  `, [eventId]);
}

export function saveEvent(id, name, shifts) {
  return transaction(async (client) => {
    await client.query('LOCK TABLE sectors IN SHARE MODE');
    if (id) {
      if (!(await lockEvent(client, id))) return null;
      await client.query('UPDATE events SET name = $2 WHERE id = $1', [id, name]);
      await client.query('UPDATE shifts SET active = false WHERE event_id = $1 AND active', [id]);
    } else {
      const { rows } = await client.query('INSERT INTO events (name) VALUES ($1) RETURNING id', [name]);
      id = rows[0].id;
    }

    await client.query(`
      INSERT INTO shifts (event_id, day, period)
      SELECT $1, day, period FROM json_to_recordset($2) AS input(day date, period text)
      ON CONFLICT (event_id, day, period) DO UPDATE SET active = true
    `, [id, JSON.stringify(shifts)]);
    const workPeriods = shifts.flatMap(({ day, period, workPeriods = [] }) =>
      workPeriods.map(({ id, start, end }) => ({ day, period, id, start_time: start, end_time: end })));
    await client.query(`
      UPDATE work_periods p SET active = false
      FROM shifts s WHERE p.shift_id = s.id AND s.event_id = $1 AND s.active AND p.active
    `, [id]);
    await client.query(`
      WITH desired AS (
        SELECT s.id AS shift_id, w.id, w.start_time, w.end_time
        FROM json_to_recordset($2) AS w(day date, period text, id uuid, start_time time, end_time time)
        JOIN shifts s ON s.event_id = $1 AND s.active AND s.day = w.day AND s.period = w.period
      ), updated AS (
        UPDATE work_periods p SET starts_at = d.start_time, ends_at = d.end_time, active = true
        FROM desired d WHERE p.id = d.id AND p.shift_id = d.shift_id
        RETURNING p.id, p.shift_id
      )
      INSERT INTO work_periods (shift_id, starts_at, ends_at)
      SELECT d.shift_id, d.start_time, d.end_time FROM desired d
      WHERE NOT EXISTS (SELECT 1 FROM updated u WHERE u.id = d.id AND u.shift_id = d.shift_id)
    `, [id, JSON.stringify(workPeriods)]);
    await client.query(`
      SELECT set_event_public_slug($1, $2, min(day)) FROM shifts WHERE event_id = $1 AND active
    `, [id, name]);
    await fillWaitingShifts(client, id);
    return id;
  });
}

export function saveSector(id, name, requiredSex, capacity) {
  return transaction(async (client) => {
    // Catalog writes exclude allocations. Event-scoped operations acquire the catalog lock first.
    await client.query('LOCK TABLE sectors IN SHARE ROW EXCLUSIVE MODE');
    if (!id) {
      await client.query('INSERT INTO sectors (name, required_sex, capacity) VALUES ($1, $2, $3)', [name, requiredSex, capacity]);
      if (capacity > 0) await fillWaitingShifts(client);
      return 'saved';
    }
    const { rows: [previous] } = await client.query('SELECT active, capacity, required_sex FROM sectors WHERE id = $1', [id]);
    if (requiredSex && previous?.required_sex !== requiredSex) {
      const { rowCount } = await client.query(`
        SELECT 1 FROM assignments a
        JOIN registrations r ON r.id = a.registration_id
        WHERE a.sector_id = $1 AND r.sex IS DISTINCT FROM $2 LIMIT 1
      `, [id, requiredSex]);
      if (rowCount) return 'incompatible';
    }
    await client.query('UPDATE sectors SET name = $2, required_sex = $3, capacity = $4 WHERE id = $1', [id, name, requiredSex, capacity]);
    if (previous?.active && (capacity > previous.capacity || previous.required_sex !== requiredSex)) {
      await fillWaitingShifts(client);
    }
    return 'saved';
  });
}

export function setSectorActive(id, active) {
  return transaction(async (client) => {
    await client.query('LOCK TABLE sectors IN SHARE ROW EXCLUSIVE MODE');
    await client.query('UPDATE sectors SET active = $2 WHERE id = $1', [id, active]);
    if (active) await fillWaitingShifts(client);
  });
}

export function register(eventId, { name, phone, congregation, sex, shiftIds }) {
  return transaction(async (client) => {
    await client.query('LOCK TABLE sectors IN SHARE MODE');
    const event = await lockEvent(client, eventId);
    if (!event?.open) return { status: 'closed' };

    const { rowCount } = await client.query(`
      SELECT id FROM shifts WHERE event_id = $1 AND active AND id = ANY($2::uuid[])
    `, [eventId, shiftIds]);
    if (rowCount !== shiftIds.length) return { status: 'unavailable' };

    const { rows } = await client.query(`
      INSERT INTO registrations (event_id, name, phone, congregation, sex, created_at)
      VALUES ($1, $2, $3, $4, $5, clock_timestamp())
      ON CONFLICT (event_id, phone, lower(name)) DO NOTHING RETURNING id
    `, [eventId, name, phone, congregation, sex]);
    if (!rows.length) return { status: 'saved' };

    // Reserve a place in each chosen shift's queue before filling seats in arrival order.
    await client.query(`
      INSERT INTO assignments (event_id, registration_id, shift_id)
      SELECT $1, $2, chosen.id
      FROM unnest($3::uuid[]) AS chosen(id)
    `, [eventId, rows[0].id, shiftIds]);
    await client.query('SELECT fill_shift_vacancies(id) FROM unnest($1::uuid[]) AS shifts(id)', [shiftIds]);
    const { rows: slots } = await client.query(`
      SELECT a.shift_id, a.sector_id IS NULL AS waiting,
        left(p.starts_at::text, 5) AS start_time, left(p.ends_at::text, 5) AS end_time
      FROM assignments a LEFT JOIN work_periods p ON p.id = a.work_period_id
      WHERE a.registration_id = $1
    `, [rows[0].id]);
    return { status: 'saved', slots };
  });
}

export function moveAssignment(eventId, registrationId, shiftId, sectorId, workPeriodId = null) {
  return transaction(async (client) => {
    await client.query('LOCK TABLE sectors IN SHARE MODE');
    if (!(await lockEvent(client, eventId))) return false;
    const { rowCount } = await client.query(`
      UPDATE assignments a SET sector_id = s.sector_id, work_period_id = s.work_period_id
      FROM registrations r, available_work_slots($3) s
      WHERE a.event_id = $1 AND a.registration_id = $2 AND a.shift_id = $3
        AND a.sector_id IS NOT NULL
        AND (a.sector_id, a.work_period_id) IS DISTINCT FROM (s.sector_id, s.work_period_id)
        AND r.id = a.registration_id AND s.sector_id = $4
        AND s.work_period_id IS NOT DISTINCT FROM $5::uuid
        AND (s.required_sex IS NULL OR r.sex = s.required_sex)
    `, [eventId, registrationId, shiftId, sectorId, workPeriodId]);
    if (rowCount) await client.query('SELECT fill_shift_vacancies($1)', [shiftId]);
    return rowCount > 0;
  });
}
