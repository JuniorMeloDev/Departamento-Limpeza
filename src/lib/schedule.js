export const periods = [
  { value: 'manha', label: 'Manhã' },
  { value: 'tarde', label: 'Tarde' },
];

export const sexOptions = [
  { value: 'masculino', label: 'Masculino' },
  { value: 'feminino', label: 'Feminino' },
];

export const sectorRestrictions = {
  masculino: 'Somente homens',
  feminino: 'Somente mulheres',
};

export function canWorkInSector(sex, sector) {
  return !sector.required_sex || sex === sector.required_sex;
}

export function periodLabel(period) {
  return periods.find(({ value }) => value === period)?.label ?? period;
}

export function workPeriodLabel(start, end) {
  return `${start} às ${end}`;
}

export function scheduleWorkPeriods(shift, assigned) {
  const byPeriod = Object.groupBy(assigned, ({ work_period_id }) => work_period_id);
  const hasWorkPeriods = shift.workPeriods.some(({ active }) => active);
  const workPeriods = shift.workPeriods.filter(({ id, active }) => active || byPeriod[id])
    .map((period) => ({ ...period, label: workPeriodLabel(period.start, period.end) }));
  if (!hasWorkPeriods || byPeriod.null) {
    const label = hasWorkPeriods ? 'Sem horário definido' : workPeriods.length ? 'Turno inteiro' : null;
    workPeriods.push({ id: null, active: !hasWorkPeriods, label });
  }
  return workPeriods.map((period) => ({ period, bySector: Object.groupBy(byPeriod[period.id] ?? [], ({ sector_id }) => sector_id) }));
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long', day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
});

export function dayLabel(day) {
  return dateFormatter.format(new Date(day + 'T00:00:00Z'));
}

export function groupDays(shifts) {
  return Object.entries(Object.groupBy(shifts, ({ day }) => day));
}

export function isUuid(value) {
  return typeof value === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

export function isEventDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(+date)
    && date.toISOString().slice(0, 10) === value
    && [5, 6, 0].includes(date.getUTCDay());
}

export function cleanText(value) {
  return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
}

export function phoneDigits(value) {
  if (typeof value !== 'string') return '';
  const digits = value.replace(/\D/g, '');
  return /^55\d{10,11}$/.test(digits) ? digits.slice(2) : digits;
}

export function formatPhone(phone) {
  return phone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, '($1) $2-$3');
}

export function maskPhone(value) {
  const digits = (value.trimStart().startsWith('(') ? value.replace(/\D/g, '') : phoneDigits(value)).slice(0, 11);
  if (!digits) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length >= 10) return formatPhone(digits);

  const area = digits.slice(0, 2);
  const number = digits.slice(2, 6);
  const suffix = digits.slice(6);
  return `(${area}) ${number}${suffix ? `-${suffix}` : ''}`;
}
