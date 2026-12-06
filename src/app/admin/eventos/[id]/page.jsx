import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CalendarDays, ExternalLink, Users } from 'lucide-react';
import { changeAssignment, changeEventStatus, updateSectorSupervisors } from '@/app/actions';
import { ActionForm, CopyLink, SubmitButton } from '@/components/forms';
import { requireAdmin } from '@/lib/auth';
import { getAssignments, getEvent, getSectors, getSectorSupervisors } from '@/lib/events';
import { canWorkInSector, dayLabel, formatPhone, isUuid, periodLabel, scheduleWorkPeriods, sectorRestrictions } from '@/lib/schedule';

export const metadata = { title: 'Escala do evento' };

function PersonContact({ person }) {
  return (
    <div>
      <strong>{person.name}</strong>
      <span className="muted">{person.congregation} · <a href={`tel:+55${person.phone}`}>{formatPhone(person.phone)}</a></span>
    </div>
  );
}

function PeriodSchedule({ eventId, shiftId, period, sectors, bySector, available }) {
  return (
    <section className="period-schedule">
      {period.label && (
        <h3 className="period-heading">{period.label}{period.id && !period.active && <small> · Horário retirado</small>}</h3>
      )}
        {sectors.filter((sector) => sector.active || bySector[sector.id]).map((sector) => (
          <section key={sector.id} className="schedule-sector">
            <div className="between">
              <h4>{sector.name}{sector.required_sex && <small> · {sectorRestrictions[sector.required_sex]}</small>}{!sector.active && <small> · Inativo</small>}</h4>
              <span className="pill">{bySector[sector.id]?.length ?? 0} de {sector.capacity} vagas ocupadas</span>
            </div>
            {bySector[sector.id] ? (
              <ul>
                {bySector[sector.id].map((person) => {
                  const destinations = available.filter((target) =>
                    (target.sector.id !== sector.id || target.period.id !== period.id)
                    && canWorkInSector(person.sex, target.sector));
                  return (
                    <li key={person.registration_id} className="person">
                      <PersonContact person={person} />
                      {!canWorkInSector(person.sex, sector) && <span className="error">Revise esta alocação</span>}
                      {destinations.length > 0 && (
                        <ActionForm className="inline-form move"
                          action={changeAssignment.bind(null, eventId, person.registration_id, shiftId)}>
                          <select name="destination" aria-label={`Destino de ${person.name}`} defaultValue="" required>
                            <option value="" disabled>Mover para…</option>
                            {destinations.map(({ sector, period, value }) => (
                              <option key={value} value={value}>{sector.name}{period.label && ` · ${period.label}`}</option>
                            ))}
                          </select>
                          <SubmitButton className="button secondary">Mover</SubmitButton>
                        </ActionForm>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="muted">Sem voluntários neste setor.</p>}
          </section>
        ))}
        {!sectors.some((sector) => sector.active || bySector[sector.id]) && (
          <p className="muted">Ative um setor no painel para receber alocações.</p>
        )}
    </section>
  );
}

function ExportButtons({ eventId, shiftId }) {
  const path = `/api/eventos/${eventId}/escala`;
  const query = shiftId ? `?turno=${shiftId}` : '';
  const label = shiftId ? 'do turno' : 'da escala';
  return (
    <div className="actions">
      <a className="button secondary" href={`${path}/pdf${query}`} target="_blank" rel="noreferrer">PDF {label}</a>
      <a className="button secondary" href={`${path}/xlsx${query}`}>Excel {label}</a>
    </div>
  );
}

function ShiftSupervisors({ eventId, shift, sectors, supervisors }) {
  const bySector = new Map(supervisors.map(({ sector_id, names }) => [sector_id, names]));
  return (
    <details className="shift-supervisors">
      <summary>Responsáveis por setor</summary>
      <p className="muted">Informe um nome por linha. Os responsáveis valem para todos os horários deste turno.</p>
      {sectors.map((sector) => {
        const names = bySector.get(sector.id)?.join('\n') ?? '';
        const fieldId = `supervisors-${shift.id}-${sector.id}`;
        return (
          <ActionForm key={sector.id} className="supervisor-form"
            action={updateSectorSupervisors.bind(null, eventId, shift.id, sector.id)}>
            <div className="select-field">
              <label htmlFor={fieldId}>{sector.name}</label>
              <textarea id={fieldId} name="supervisors" rows={2} maxLength={2000} defaultValue={names} key={names} />
            </div>
            <SubmitButton className="button secondary">Salvar responsáveis</SubmitButton>
          </ActionForm>
        );
      })}
    </details>
  );
}

function ShiftSchedule({ eventId, shift, sectors, assignments, supervisors, expanded }) {
  const reserve = assignments.filter(({ sector_id }) => !sector_id);
  const assigned = assignments.length - reserve.length;
  const groups = scheduleWorkPeriods(shift, assignments.filter(({ sector_id }) => sector_id));
  const available = groups.filter(({ period }) => period.active).flatMap(({ period, bySector }) =>
    sectors.filter((sector) => sector.active && (bySector[sector.id]?.length ?? 0) < sector.capacity)
      .map((sector) => ({ sector, period, value: `${sector.id}:${period.id ?? ''}` })));

  return (
    <details className="panel schedule" open={expanded}>
      <summary>
        <CalendarDays size={20} aria-hidden="true" />
        <span><strong className="date-label">{dayLabel(shift.day)}</strong><small>{periodLabel(shift.period)}{!shift.active && ' · Turno retirado'}</small></span>
        <span className="pill">{assigned} {assigned === 1 ? 'alocação' : 'alocações'}{reserve.length > 0 && ` · ${reserve.length} na reserva`}</span>
      </summary>
      <div className="shift-content">
        <div className="shift-tools">
          <ExportButtons eventId={eventId} shiftId={shift.id} />
          <ShiftSupervisors eventId={eventId} shift={shift} supervisors={supervisors}
            sectors={sectors.filter((sector) => sector.active
              || supervisors.some(({ sector_id }) => sector_id === sector.id)
              || assignments.some(({ sector_id }) => sector_id === sector.id))} />
        </div>
        {groups.map(({ period, bySector }) => (
          <PeriodSchedule key={period.id ?? 'whole-shift'} eventId={eventId} shiftId={shift.id}
            period={period} sectors={period.active ? sectors : sectors.filter(({ id }) => bySector[id])}
            bySector={bySector} available={available} />
        ))}
        <section className="schedule-sector">
          <div className="between"><h3>Reserva do turno</h3><span className="pill">{reserve.length} na reserva</span></div>
          {reserve.length ? (
            <ol className="reserve-list">
              {reserve.map((person) => <li key={person.registration_id}><PersonContact person={person} /></li>)}
            </ol>
          ) : <p className="muted">Sem voluntários na reserva.</p>}
        </section>
      </div>
    </details>
  );
}

export default async function EventPage({ params }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const event = await getEvent(id);
  if (!event) notFound();
  const [sectors, assignments, supervisors] = await Promise.all([getSectors(), getAssignments(id), getSectorSupervisors(id)]);
  const byShift = Object.groupBy(assignments, ({ shift_id }) => shift_id);
  const supervisorsByShift = Object.groupBy(supervisors, ({ shift_id }) => shift_id);
  const visibleShifts = event.shifts.filter((shift) => shift.active || byShift[shift.id] || supervisorsByShift[shift.id]);
  const volunteers = new Set(assignments.map(({ registration_id }) => registration_id)).size;
  const path = `/inscricao/${event.public_slug ?? id}`;

  return (
    <>
      <Link href="/admin" className="back-link">← Eventos</Link>
      <header className="page-head">
        <div><h1>{event.name}</h1><span className={`pill ${event.open ? 'active' : ''}`}>
          {event.open ? 'Inscrições abertas' : 'Inscrições encerradas'}
        </span></div>
        <Link className="button secondary" href={`/admin/eventos/${id}/editar`}>Editar evento</Link>
      </header>
      <section className="panel between share-panel">
        <div><h2>Link de inscrição</h2><p className="muted">Compartilhe o formulário com os voluntários.</p></div>
        <div className="actions">
          <a className="button secondary" href={path} target="_blank" rel="noreferrer">Abrir formulário <ExternalLink size={15} aria-hidden="true" /></a>
          <CopyLink path={path} />
          <form action={changeEventStatus.bind(null, id, !event.open)}>
            <SubmitButton className="button quiet">{event.open ? 'Encerrar inscrições' : 'Reabrir inscrições'}</SubmitButton>
          </form>
        </div>
      </section>
      <section className="roster">
        <header className="between section-head">
          <div className="actions">
            <h2>Escala por turno</h2><span className="pill count"><Users size={16} aria-hidden="true" /> {volunteers} {volunteers === 1 ? 'voluntário' : 'voluntários'}</span>
          </div>
          {visibleShifts.length > 0 && <ExportButtons eventId={id} />}
        </header>
        {visibleShifts.map((shift, index) => (
          <ShiftSchedule key={shift.id} eventId={id} shift={shift} sectors={sectors}
            assignments={byShift[shift.id] ?? []} supervisors={supervisorsByShift[shift.id] ?? []} expanded={index === 0} />
        ))}
      </section>
    </>
  );
}
