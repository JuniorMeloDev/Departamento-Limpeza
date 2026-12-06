import { dayLabel, formatPhone, periodLabel, scheduleWorkPeriods } from './schedule.js';

const sectorColors = ['8BB76C', '83B5D5', '83B5D5', 'CA9EDD', 'CA9EDD', 'F3DF86'];
const groupsPerBlock = 3;

function sectorBlocks(shift, sector, color, groups, names) {
  const periods = groups.filter(({ period, bySector }) => period.active || bySector[sector.id]);
  const relevant = periods.length ? periods : groups.slice(0, 1);
  const blocks = [];

  for (let index = 0; index < relevant.length; index += groupsPerBlock) {
    const columns = relevant.slice(index, index + groupsPerBlock).map(({ period, bySector }) => ({
      label: (period.label ?? periodLabel(shift.period)) + (period.id && !period.active ? ' (retirado)' : ''),
      people: bySector[sector.id] ?? [],
    }));
    const rows = Array.from({ length: Math.max(1, names.length, ...columns.map(({ people }) => people.length)) },
      (_, row) => [
        ...columns.flatMap(({ people }) => {
          const person = people[row];
          return [person?.name ?? (row === 0 && !people.length ? 'Sem voluntários' : ''), person ? formatPhone(person.phone) : ''];
        }),
        names[row] ?? (row === 0 && !names.length ? 'A definir' : ''),
      ]);
    blocks.push({
      title: sector.name + (sector.active ? '' : ' (inativo)'),
      color,
      headers: [...columns.flatMap(({ label }) => [label, 'Telefone']), 'Responsáveis'],
      rows,
    });
  }
  return blocks;
}

export function buildScheduleReport(event, sectors, assignments, supervisors, shiftId) {
  const byShift = Object.groupBy(assignments, ({ shift_id }) => shift_id);
  const supervisorsByShift = Object.groupBy(supervisors, ({ shift_id }) => shift_id);
  const shifts = event.shifts.filter((shift) => (!shiftId || shift.id === shiftId)
    && (shift.active || byShift[shift.id] || supervisorsByShift[shift.id]));

  return shifts.map((shift) => {
    const people = byShift[shift.id] ?? [];
    const groups = scheduleWorkPeriods(shift, people.filter(({ sector_id }) => sector_id));
    const supervisorsBySector = Object.groupBy(supervisorsByShift[shift.id] ?? [], ({ sector_id }) => sector_id);
    const sections = sectors.flatMap((sector, index) => {
      const sectorSupervisors = (supervisorsBySector[sector.id] ?? []).map(({ name, phone }) =>
        phone ? `${name} (${formatPhone(phone)})` : name);
      return sector.active || sectorSupervisors.length || people.some(({ sector_id }) => sector_id === sector.id)
        ? sectorBlocks(shift, sector, sectorColors[index % sectorColors.length], groups, sectorSupervisors)
        : [];
    });
    const reserve = people.filter(({ sector_id }) => !sector_id);
    if (reserve.length) {
      sections.push({
        title: 'Reserva do turno',
        color: 'DCE6DF',
        headers: ['Voluntário', 'Telefone'],
        rows: reserve.map(({ name, phone }) => [name, formatPhone(phone)]),
      });
    }
    const day = shift.day.split('-').reverse().join('-');
    return {
      name: event.name,
      label: `${dayLabel(shift.day)} - ${periodLabel(shift.period)}${shift.active ? '' : ' (turno retirado)'}`,
      sheetName: `${day} ${periodLabel(shift.period)}`,
      sections,
    };
  });
}
