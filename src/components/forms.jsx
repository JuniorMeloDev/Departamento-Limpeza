'use client';

import { useActionState, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { CheckCircle2, Copy, Plus, X } from 'lucide-react';
import { dayLabel, groupDays, maskPhone, periodLabel, periods, sexOptions, workPeriodLabel } from '@/lib/schedule';

export function Feedback({ state }) {
  return state?.error
    ? <p className="feedback error" role="alert">{state.error}</p>
    : state?.success && <p className="feedback success" role="status">{state.success}</p>;
}

export function SubmitButton({ children, className = 'button' }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending}>{pending ? 'Aguarde…' : children}</button>;
}

export function ActionForm({ action, children, className }) {
  const [state, submit] = useActionState(action, null);
  return (
    <form action={submit} className={className}>
      {children}
      <Feedback state={state} />
    </form>
  );
}

export function CopyLink({ path }) {
  const [status, setStatus] = useState('');
  return (
    <div className="copy-wrap">
      <button type="button" className="button" onClick={async () => {
        const url = new URL(path, window.location.origin).href;
        try {
          await navigator.clipboard.writeText(url);
          setStatus('Link copiado');
        } catch {
          setStatus(url);
        }
      }}>
        <Copy size={16} aria-hidden="true" /> Copiar link
      </button>
      {status && <small role="status">{status}</small>}
    </div>
  );
}

function emptyDay(key) {
  return { key, day: '', manha: true, tarde: true };
}

function WorkPeriodsEditor({ name, label, ranges, onChange, nextKey }) {
  function updateRange(key, fields) {
    onChange(ranges.map((range) => range.key === key ? { ...range, ...fields } : range));
  }

  return (
    <fieldset className="work-period-editor">
      <legend>Horários da {label.toLowerCase()}</legend>
      <input type="hidden" name={name} value={JSON.stringify(ranges)} />
      {ranges.map((range, index) => (
        <div className="work-period-inputs" key={range.key}>
          <label>Início<span className="sr-only"> do horário {index + 1}</span>
            <input type="time" required value={range.start}
              onChange={(e) => updateRange(range.key, { start: e.target.value })} />
          </label>
          <label>Fim<span className="sr-only"> do horário {index + 1}</span>
            <input type="time" required value={range.end}
              onChange={(e) => updateRange(range.key, { end: e.target.value })} />
          </label>
          <button type="button" className="icon-button" aria-label={`Remover horário ${index + 1}`}
            onClick={() => onChange(ranges.filter(({ key }) => key !== range.key))}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button className="button secondary" type="button"
        onClick={() => onChange([...ranges, { key: nextKey(), start: ranges.at(-1)?.end ?? '', end: '' }])}>
        <Plus size={16} aria-hidden="true" /> Adicionar horário
      </button>
    </fieldset>
  );
}

export function EventForm({ action, event }) {
  const [state, submit] = useActionState(action, null);
  const [name, setName] = useState(event?.name ?? '');
  const keyCounter = useRef(0);
  const nextKey = () => `novo-${++keyCounter.current}`;
  const [days, setDays] = useState(() => event
    ? groupDays(event.shifts.filter((shift) => shift.active)).map(([day, shifts]) => ({
      key: day, day, ...Object.fromEntries(shifts.map(({ period }) => [period, true])),
      workPeriods: Object.fromEntries(shifts.map(({ period, workPeriods }) => [
        period, workPeriods.filter(({ active }) => active).map((range) => ({ ...range, key: range.id })),
      ])),
    }))
    : [emptyDay('initial')]);

  function updateDay(key, values) {
    setDays((current) => current.map((row) => row.key === key ? { ...row, ...values } : row));
  }

  return (
    <form action={submit} className="panel stack">
      <label>Nome do evento
        <input name="name" required maxLength={120} placeholder="Ex. Congresso regional" value={name}
          onChange={(e) => setName(e.target.value)} />
      </label>
      <div>
        <h2>Datas e turnos</h2>
        <p className="muted">Marque os turnos de cada data e adicione os horários de trabalho. Sem horários definidos, a vaga vale para o turno inteiro.</p>
      </div>
      {days.map((row, index) => (
        <fieldset className="day-editor" key={row.key}>
          <legend>Data {index + 1}</legend>
          <label><span className="sr-only">Data {index + 1}</span>
            <input name="day" type="date" required value={row.day}
              onChange={(e) => updateDay(row.key, { day: e.target.value })} />
          </label>
          <div className="inline-options">
            {periods.map(({ value, label }) => (
              <label className="check" key={value}>
                <input type="checkbox" name={`shift-${index}-${value}`} checked={Boolean(row[value])}
                  onChange={(e) => updateDay(row.key, { [value]: e.target.checked })} /> {label}
              </label>
            ))}
          </div>
          {days.length > 1 && (
            <button className="icon-button" type="button" aria-label={`Remover data ${index + 1}`}
              onClick={() => setDays((current) => current.filter(({ key }) => key !== row.key))}>
              <X size={18} />
            </button>
          )}
          <div className="work-period-editors">
            {periods.filter(({ value }) => row[value]).map(({ value, label }) => (
              <WorkPeriodsEditor key={value} name={`work-${index}-${value}`} label={label}
                ranges={row.workPeriods?.[value] ?? []} nextKey={nextKey}
                onChange={(ranges) => updateDay(row.key, { workPeriods: { ...row.workPeriods, [value]: ranges } })} />
            ))}
          </div>
        </fieldset>
      ))}
      <div className="actions">
        <button className="button secondary" type="button" disabled={days.length >= 12}
          onClick={() => {
            const day = emptyDay(nextKey());
            setDays((current) => [...current, day]);
          }}>
          <Plus size={16} aria-hidden="true" /> Adicionar data
        </button>
        <SubmitButton>{event ? 'Salvar evento' : 'Criar evento'}</SubmitButton>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export function RegistrationForm({ action, shifts }) {
  const [state, submit] = useActionState(action, null);
  const [values, setValues] = useState({ name: '', phone: '', congregation: '', sex: '' });
  const [selected, setSelected] = useState([]);
  const days = groupDays(shifts);
  const fields = [
    { name: 'name', label: 'Nome completo', autoComplete: 'name', placeholder: 'Seu nome e sobrenome', maxLength: 120 },
    { name: 'phone', label: 'Telefone com DDD', autoComplete: 'tel-national', placeholder: '(00) 00000-0000', maxLength: 24 },
    { name: 'congregation', label: 'Congregação', autoComplete: 'off', placeholder: 'Nome da sua congregação', maxLength: 120 },
  ];

  if (state?.success) {
    const statuses = new Map(state.slots?.map((slot) => [slot.shift_id, slot]));
    return (
      <section className="panel confirmation" role="status">
        <CheckCircle2 size={34} aria-hidden="true" />
        <h2>{state.success}</h2>
        {statuses.size > 0 && (
          <ul className="confirmation-slots">
            {shifts.filter(({ id }) => statuses.has(id)).map(({ id, day, period }) => {
              const slot = statuses.get(id);
              return (
                <li key={id}>
                  <span className="date-label">{dayLabel(day)} · {periodLabel(period)}
                    {slot.start_time && ` · ${workPeriodLabel(slot.start_time, slot.end_time)}`}
                  </span>
                  <strong>{slot.waiting ? 'Na reserva' : 'Vaga confirmada'}</strong>
                </li>
              );
            })}
          </ul>
        )}
        {state.slots?.some(({ waiting }) => waiting) && (
          <p className="muted">Se surgir uma vaga compatível, sua inscrição poderá passar para a escala.</p>
        )}
        <p className="muted">Para alterar sua disponibilidade, fale com a organização do evento.</p>
      </section>
    );
  }

  return (
    <form action={submit} className="panel stack">
      <div className="stack form-fields">
        {fields.map(({ name, label, ...props }) => (
          <label key={name}>{label}
            <input {...props} name={name} required value={values[name]} type={name === 'phone' ? 'tel' : 'text'}
              onChange={(e) => {
                const value = e.target.value;
                setValues({ ...values, [name]: name === 'phone' ? maskPhone(value) : value });
              }} />
          </label>
        ))}
        <div className="select-field">
          <label htmlFor="registration-sex">Sexo</label>
          <select id="registration-sex" name="sex" required value={values.sex}
            onChange={(e) => setValues({ ...values, sex: e.target.value })}>
            <option value="" disabled>Selecione</option>
            {sexOptions.map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
          </select>
        </div>
      </div>
      <div>
        <h2>Disponibilidade</h2>
        <p className="muted">Marque todos os turnos em que você pode trabalhar.</p>
      </div>
      {days.map(([day, options]) => (
        <fieldset className="availability" key={day}>
          <legend>{days.length > 1 ? dayLabel(day) : 'Turnos disponíveis'}</legend>
          <div className="turn-options">
            {options.map(({ id, period }) => (
              <label className="check turn" key={id}>
                <input type="checkbox" name="shift" value={id} checked={selected.includes(id)}
                  onChange={(e) => setSelected((current) => e.target.checked
                    ? [...current, id] : current.filter((value) => value !== id))} />
                {periodLabel(period)}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <SubmitButton>Enviar inscrição</SubmitButton>
      <Feedback state={state} />
    </form>
  );
}
