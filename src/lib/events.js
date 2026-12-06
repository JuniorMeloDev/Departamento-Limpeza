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
  const { rows } = await db().query('SELECT id, name, active, required_sex, capacity, manual_only FROM sectors ORDER BY position');
  return rows;
}

export async function getSectorSupervisors(eventId) {
  const { rows } = await db().query(`
    SELECT a.id, a.shift_id, a.sector_id, a.name, a.phone
    FROM sector_supervisor_contacts a JOIN shifts s ON s.id = a.shift_id
    WHERE s.event_id = $1
    ORDER BY a.created_at, a.name
  `, [eventId]);
  return rows;
}

export async function addSectorSupervisor(eventId, shiftId, sectorId, name, phone) {
  const { rowCount } = await db().query(`
    INSERT INTO sector_supervisor_contacts (shift_id, sector_id, name, phone)
    SELECT s.id, t.id, $4, $5 FROM shifts s CROSS JOIN sectors t
    WHERE s.event_id = $1 AND s.id = $2 AND t.id = $3
  `, [eventId, shiftId, sectorId, name, phone]);
  return rowCount > 0;
}

export async function removeSectorSupervisor(eventId, shiftId, supervisorId) {
  const { rowCount } = await db().query(`
    DELETE FROM sector_supervisor_contacts a USING shifts s
    WHERE a.shift_id = s.id AND s.event_id = $1 AND s.id = $2 AND a.id = $3
  `, [eventId, shiftId, supervisorId]);
  return rowCount > 0;
}

export async function getAssignments(eventId) {
  const { rows } = await db().query(`
    SELECT a.shift_id, a.work_period_id, a.sector_id, a.registration_id, r.name, r.phone, r.congregation, r.sex
    FROM assignments a JOIN registrations r ON r.id = a.registration_id
    WHERE a.event_id = $1
    ORDER BY CASE WHEN a.sector_id IS NULL THEN a.joined_at END,
      CASE WHEN a.sector_id IS NULL THEN r.id END, lower(r.name), r.id
  `, [eventId]);
  return rows;
}

async function lockEvent(client, id) {
  const { rows } = await client.query('SELECT id, open FROM events WHERE id = $1 FOR UPDATE', [id]);
  return rows[0];
}

async function lockRoster(client, eventId) {
  await client.query('LOCK TABLE sectors IN SHARE MODE');
  return lockEvent(client, eventId);
}

async function insertRegistration(client, eventId, { name, phone, congregation, sex }) {
  const { rows } = await client.query(`
    INSERT INTO registrations (event_id, name, phone, congregation, sex, created_at)
    VALUES ($1, $2, $3, $4, $5, clock_timestamp())
    ON CONFLICT (event_id, phone, lower(name)) DO NOTHING RETURNING id
  `, [eventId, name, phone, congregation, sex]);
  return rows[0]?.id;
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

export function saveSector(id, name, requiredSex, capacity, manualOnly = false) {
  return transaction(async (client) => {
    // Catalog writes exclude allocations. Event-scoped operations acquire the catalog lock first.
    await client.query('LOCK TABLE sectors IN SHARE ROW EXCLUSIVE MODE');
    if (!id) {
      await client.query(
        'INSERT INTO sectors (name, required_sex, capacity, manual_only) VALUES ($1, $2, $3, $4)',
        [name, requiredSex, capacity, manualOnly],
      );
      if (capacity > 0 && !manualOnly) await fillWaitingShifts(client);
      return 'saved';
    }
    const { rows: [previous] } = await client.query(
      'SELECT active, capacity, required_sex, manual_only FROM sectors WHERE id = $1',
      [id],
    );
    if (requiredSex && previous?.required_sex !== requiredSex) {
      const { rowCount } = await client.query(`
        SELECT 1 FROM assignments a
        JOIN registrations r ON r.id = a.registration_id
        WHERE a.sector_id = $1 AND r.sex IS DISTINCT FROM $2 LIMIT 1
      `, [id, requiredSex]);
      if (rowCount) return 'incompatible';
    }
    await client.query(
      'UPDATE sectors SET name = $2, required_sex = $3, capacity = $4, manual_only = $5 WHERE id = $1',
      [id, name, requiredSex, capacity, manualOnly],
    );
    if (previous?.active && !manualOnly
      && (previous.manual_only || capacity > previous.capacity || previous.required_sex !== requiredSex)) {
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

export function register(eventId, { shiftIds, ...volunteer }) {
  return transaction(async (client) => {
    const event = await lockRoster(client, eventId);
    if (!event?.open) return { status: 'closed' };

    const { rowCount } = await client.query(`
      SELECT id FROM shifts WHERE event_id = $1 AND active AND id = ANY($2::uuid[])
    `, [eventId, shiftIds]);
    if (rowCount !== shiftIds.length) return { status: 'unavailable' };

    const registrationId = await insertRegistration(client, eventId, volunteer);
    if (!registrationId) return { status: 'saved' };

    // Reserve a place in each chosen shift's queue before filling seats in arrival order.
    await client.query(`
      INSERT INTO assignments (event_id, registration_id, shift_id)
      SELECT $1, $2, chosen.id
      FROM unnest($3::uuid[]) AS chosen(id)
    `, [eventId, registrationId, shiftIds]);
    await client.query('SELECT fill_shift_vacancies(id) FROM unnest($1::uuid[]) AS shifts(id)', [shiftIds]);
    const { rows: slots } = await client.query(`
      SELECT a.shift_id, a.sector_id IS NULL AS waiting,
        left(p.starts_at::text, 5) AS start_time, left(p.ends_at::text, 5) AS end_time
      FROM assignments a LEFT JOIN work_periods p ON p.id = a.work_period_id
      WHERE a.registration_id = $1
    `, [registrationId]);
    return { status: 'saved', slots };
  });
}

export function addVolunteer(eventId, shiftId, volunteer, destination) {
  return transaction(async (client) => {
    if (!(await lockRoster(client, eventId))) return 'unavailable';
    const shift = await client.query('SELECT id FROM shifts WHERE event_id = $1 AND id = $2 AND active', [eventId, shiftId]);
    if (!shift.rowCount) return 'unavailable';

    const { rows: [existing] } = await client.query(`
      SELECT r.id, r.sex, EXISTS (
        SELECT 1 FROM assignments a WHERE a.registration_id = r.id AND a.shift_id = $4
      ) AS assigned
      FROM registrations r WHERE r.event_id = $1 AND r.phone = $2 AND lower(r.name) = lower($3)
    `, [eventId, volunteer.phone, volunteer.name, shiftId]);
    if (existing?.assigned) return 'duplicate';
    if (existing?.sex && existing.sex !== volunteer.sex) return 'sex-mismatch';

    if (destination) {
      const available = await client.query(`
        SELECT 1 FROM available_work_slots($1)
        WHERE sector_id = $2 AND work_period_id IS NOT DISTINCT FROM $3::uuid
          AND (required_sex IS NULL OR required_sex = $4)
      `, [shiftId, destination.sectorId, destination.workPeriodId, volunteer.sex]);
      if (!available.rowCount) return 'no-vacancy';
    }

    const registrationId = existing?.id ?? await insertRegistration(client, eventId, volunteer);
    if (existing && !existing.sex) {
      await client.query('UPDATE registrations SET sex = $2 WHERE id = $1', [registrationId, volunteer.sex]);
    }
    await client.query(`
      INSERT INTO assignments (event_id, registration_id, shift_id, sector_id, work_period_id)
      VALUES ($1, $2, $3, $4, $5)
    `, [eventId, registrationId, shiftId, destination?.sectorId ?? null, destination?.workPeriodId ?? null]);
    if (existing && !existing.sex) {
      await fillWaitingShifts(client, eventId);
    } else if (!destination) {
      await client.query('SELECT fill_shift_vacancies($1)', [shiftId]);
    }
    const { rows: [assignment] } = await client.query(`
      SELECT sector_id FROM assignments WHERE registration_id = $1 AND shift_id = $2
    `, [registrationId, shiftId]);
    return assignment.sector_id ? 'assigned' : 'waiting';
  });
}

export function removeVolunteer(eventId, registrationId, shiftId, fromEvent) {
  return transaction(async (client) => {
    if (!(await lockRoster(client, eventId))) return false;
    const { rows: removed } = await client.query(`
      DELETE FROM assignments WHERE event_id = $1 AND registration_id = $2
        AND ($4::boolean OR shift_id = $3)
      RETURNING shift_id, sector_id
    `, [eventId, registrationId, shiftId, fromEvent]);
    if (!removed.length) return false;
    await client.query(`
      DELETE FROM registrations r WHERE r.event_id = $1 AND r.id = $2
        AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.registration_id = r.id)
    `, [eventId, registrationId]);
    const freed = removed.filter(({ sector_id }) => sector_id).map(({ shift_id }) => shift_id);
    if (freed.length) {
      await client.query('SELECT fill_shift_vacancies(id) FROM unnest($1::uuid[]) AS shifts(id)', [freed]);
    }
    return true;
  });
}

export function moveAssignment(eventId, registrationId, shiftId, sectorId, workPeriodId = null) {
  return transaction(async (client) => {
    if (!(await lockRoster(client, eventId))) return false;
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
