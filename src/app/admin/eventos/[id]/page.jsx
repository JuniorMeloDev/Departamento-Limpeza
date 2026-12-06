import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CalendarDays, ExternalLink, Users } from 'lucide-react';
import { addSupervisor, addVolunteerManually, changeAssignment, changeEventStatus, deleteSupervisor, deleteVolunteer } from '@/app/actions';
import { CopyLink, DeleteVolunteerForm, ManualVolunteerForm, MoveVolunteerForm, SectorSupervisorsDialog, SubmitButton } from '@/components/forms';
import { requireAdmin } from '@/lib/auth';
import { getAssignments, getEvent, getSectors, getSectorSupervisors } from '@/lib/events';
import { canWorkInSector, dayLabel, formatPhone, isUuid, periodLabel, scheduleWorkPeriods, sectorRestrictions } from '@/lib/schedule';

export const metadata = { title: 'Escala do evento' };

function PersonContact({ person }) {
  return (
    <div className="person-contact">
      <strong>{person.name}</strong>
      <span className="muted">{person.congregation} · <a href={`tel:+55${person.phone}`}>{formatPhone(person.phone)}</a></span>
    </div>
  );
}

function DeletePerson({ eventId, shiftId, person }) {
  return <DeleteVolunteerForm name={person.name} multipleShifts={person.multipleShifts}
    action={deleteVolunteer.bind(null, eventId, person.registration_id, shiftId)} />;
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
                      <div className="person-actions">
                        {destinations.length > 0 && (
                          <MoveVolunteerForm name={person.name} available={destinations}
                            action={changeAssignment.bind(null, eventId, person.registration_id, shiftId)} />
                        )}
                        <DeletePerson eventId={eventId} shiftId={shiftId} person={person} />
                      </div>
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
    <div className={shiftId ? 'actions shift-exports' : 'actions'}>
      <a className="button pdf" href={`${path}/pdf${query}`} target="_blank" rel="noreferrer">PDF {label}</a>
      <a className="button excel" href={`${path}/xlsx${query}`}>Excel {label}</a>
    </div>
  );
}

function ShiftSupervisors({ eventId, shift, sectors, supervisors }) {
  return (
    <SectorSupervisorsDialog
      sectors={sectors}
      supervisors={supervisors}
      shiftLabel={`${dayLabel(shift.day)} · ${periodLabel(shift.period)}`}
      addAction={addSupervisor.bind(null, eventId, shift.id)}
      deleteAction={deleteSupervisor.bind(null, eventId, shift.id)}
    />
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
          <div className="shift-management">
            {shift.active && (
              <ManualVolunteerForm action={addVolunteerManually.bind(null, eventId, shift.id)} available={available} sectors={sectors}
                shiftLabel={`${dayLabel(shift.day)} · ${periodLabel(shift.period)}`} />
            )}
            <ShiftSupervisors eventId={eventId} shift={shift} supervisors={supervisors}
              sectors={sectors.filter((sector) => sector.active
                || supervisors.some(({ sector_id }) => sector_id === sector.id)
                || assignments.some(({ sector_id }) => sector_id === sector.id))} />
          </div>
          <ExportButtons eventId={eventId} shiftId={shift.id} />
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
              {reserve.map((person) => (
                <li key={person.registration_id}>
                  <div className="reserve-person">
                    <PersonContact person={person} />
                    <DeletePerson eventId={eventId} shiftId={shift.id} person={person} />
                  </div>
                </li>
              ))}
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
  const byVolunteer = Object.groupBy(assignments, ({ registration_id }) => registration_id);
  const byShift = Object.groupBy(assignments.map((person) => ({
    ...person, multipleShifts: byVolunteer[person.registration_id].length > 1,
  })), ({ shift_id }) => shift_id);
  const supervisorsByShift = Object.groupBy(supervisors, ({ shift_id }) => shift_id);
  const visibleShifts = event.shifts.filter((shift) => shift.active || byShift[shift.id] || supervisorsByShift[shift.id]);
  const volunteers = Object.keys(byVolunteer).length;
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
