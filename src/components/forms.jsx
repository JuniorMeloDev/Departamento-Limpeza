'use client';

import { useActionState, useId, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { CheckCircle2, Copy, Plus, X } from 'lucide-react';
import { canWorkInSector, dayLabel, formatPhone, groupDays, maskPhone, periodLabel, periods, sectorRestrictions, sexOptions, workPeriodLabel } from '@/lib/schedule';

export function Feedback({ state }) {
  return state?.error
    ? <p className="feedback error" role="alert">{state.error}</p>
    : state?.success && <p className="feedback success" role="status">{state.success}</p>;
}

export function SubmitButton({ children, className = 'button', name, value }) {
  const { pending } = useFormStatus();
  return <button className={className} name={name} value={value} disabled={pending}>{pending ? 'Aguarde…' : children}</button>;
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

const emptyVolunteer = { name: '', phone: '', congregation: '', sex: '' };
const volunteerFields = [
  { name: 'name', label: 'Nome completo', autoComplete: 'name', placeholder: 'Seu nome e sobrenome', maxLength: 120 },
  { name: 'phone', label: 'Telefone com DDD', autoComplete: 'tel-national', placeholder: '(00) 00000-0000', maxLength: 24 },
  { name: 'congregation', label: 'Congregação', autoComplete: 'off', placeholder: 'Nome da sua congregação', maxLength: 120 },
];

function ChoiceButtons({ name, legend, options, value, onChange }) {
  return (
    <fieldset className="button-choices">
      <legend>{legend}</legend>
      <div className="choice-options">
        {options.map((option) => (
          <label className="choice-option" key={option.value}>
            <input type="radio" className="sr-only" name={name} value={option.value}
              checked={option.value === value} disabled={option.disabled} required onChange={(e) => onChange(e.target.value)} />
            <span className="choice-label">
              {option.label}
              {option.hint && <small>{option.hint}</small>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function VolunteerFields({ values, onChange, sexButtons = false }) {
  const sexId = useId();
  return (
    <div className="stack form-fields">
      {volunteerFields.map(({ name, label, ...props }) => (
        <label key={name}>{label}
          <input {...props} name={name} required value={values[name]} type={name === 'phone' ? 'tel' : 'text'}
            onChange={(e) => onChange(name, name === 'phone' ? maskPhone(e.target.value) : e.target.value)} />
        </label>
      ))}
      {sexButtons ? (
        <ChoiceButtons name="sex" legend="Sexo" options={sexOptions} value={values.sex}
          onChange={(value) => onChange('sex', value)} />
      ) : <div className="select-field">
        <label htmlFor={sexId}>Sexo</label>
        <select id={sexId} name="sex" required value={values.sex} onChange={(e) => onChange('sex', e.target.value)}>
          <option value="" disabled>Selecione</option>
          {sexOptions.map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
        </select>
      </div>}
    </div>
  );
}

export function RosterDialog({
  title, trigger, triggerClass = 'button secondary', triggerLabel, onOpen, compact, dialogRef, pending, feedback, children,
}) {
  const localRef = useRef(null);
  const dialog = dialogRef ?? localRef;
  const titleId = useId();
  const close = () => dialog.current.close();

  return (
    <div className="dialog-trigger">
      <button type="button" className={triggerClass} aria-haspopup="dialog" aria-label={triggerLabel}
        onClick={() => {
          onOpen?.();
          dialog.current.showModal();
        }}>{trigger}</button>
      {feedback?.success && <Feedback state={feedback} />}
      <dialog ref={dialog} className={`roster-dialog${compact ? ' compact' : ''}`} aria-labelledby={titleId}
        onCancel={(e) => { if (pending) e.preventDefault(); }}>
        <div className="stack">
          <div className="dialog-heading">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="icon-button" aria-label="Fechar" disabled={pending} onClick={close}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      </dialog>
    </div>
  );
}

function ActionDialog({ action, onOpen, children, ...dialogProps }) {
  const dialog = useRef(null);
  const [dismissed, setDismissed] = useState(null);
  const [state, submit, pending] = useActionState(async (previous, form) => {
    const result = await action(previous, form);
    if (result.success) dialog.current?.close();
    return result;
  }, null);
  const feedback = state === dismissed ? null : state;

  return (
    <RosterDialog {...dialogProps} dialogRef={dialog} pending={pending} feedback={feedback} onOpen={() => {
      setDismissed(state);
      onOpen?.();
    }}>
      <form action={submit} className="stack">
        {children({ close: () => dialog.current.close(), pending })}
        <Feedback state={feedback?.error ? feedback : null} />
      </form>
    </RosterDialog>
  );
}

function CancelDialog({ close, pending }) {
  return <button type="button" className="button secondary" disabled={pending} onClick={close}>Cancelar</button>;
}

function destinationOptions(available) {
  return available.map(({ sector, period, value }) => ({
    value, label: period.label ? `${sector.name} · ${period.label}` : sector.name,
  }));
}

export function ManualVolunteerForm({ action, available, sectors, shiftLabel }) {
  const [values, setValues] = useState(emptyVolunteer);
  const [sectorId, setSectorId] = useState('');
  const [slotValue, setSlotValue] = useState('');
  const slotsBySector = Object.groupBy(available, ({ sector }) => sector.id);
  const sectorOptions = sectors.filter(({ active }) => active).map((sector) => {
    const restriction = sectorRestrictions[sector.required_sex];
    const hasVacancy = Boolean(slotsBySector[sector.id]?.length);
    return {
      value: sector.id, label: sector.name,
      hint: hasVacancy ? restriction : 'Sem vagas',
      disabled: !hasVacancy || (Boolean(values.sex) && !canWorkInSector(values.sex, sector)),
    };
  });
  const automatic = sectorId === 'auto';
  const selectedSector = sectorOptions.find((option) => option.value === sectorId && !option.disabled);
  const slots = selectedSector ? slotsBySector[selectedSector.value] : [];
  const chosenSlot = slots.length === 1 ? slots[0].value : slots.find(({ value }) => value === slotValue)?.value;

  return (
    <ActionDialog action={action} title="Adicionar voluntário" trigger="Adicionar voluntário" triggerClass="button" onOpen={() => {
      setValues(emptyVolunteer);
      setSectorId('');
      setSlotValue('');
    }}>
      {({ close, pending }) => (
        <>
          <p className="muted">{shiftLabel}</p>
          <VolunteerFields values={values} sexButtons onChange={(name, value) => {
            setValues((current) => ({ ...current, [name]: value }));
            if (name === 'sex') {
              const sector = sectors.find(({ id }) => id === sectorId);
              if (sector && !canWorkInSector(value, sector)) {
                setSectorId('');
                setSlotValue('');
              }
            }
          }} />
          <label>
            Setor
            <select
              value={automatic ? 'auto' : selectedSector?.value ?? ''}
              required
              onChange={(e) => {
                setSectorId(e.target.value);
                setSlotValue('');
              }}
            >
              <option value="" disabled>Selecione um setor…</option>
              {sectorOptions.map((option) => (
                <option key={option.value} value={option.value} disabled={option.disabled}>
                  {option.label}{option.hint ? ` (${option.hint})` : ''}
                </option>
              ))}
              <option value="auto">Alocação automática ou reserva</option>
            </select>
          </label>
          {slots.length > 1 && (
            <ChoiceButtons name="workPeriodChoice" legend="Horário" value={chosenSlot} onChange={setSlotValue}
              options={slots.map(({ value, period }) => ({ value, label: period.label }))} />
          )}
          {slots.length === 1 && slots[0].period.label && <p className="muted">Horário disponível · {slots[0].period.label}</p>}
          <input type="hidden" name="destination" value={automatic ? 'auto' : chosenSlot ?? ''} />
          <div className="actions dialog-actions">
            <CancelDialog close={close} pending={pending} />
            <SubmitButton>Salvar voluntário</SubmitButton>
          </div>
        </>
      )}
    </ActionDialog>
  );
}

export function MoveVolunteerForm({ action, name, available }) {
  const [destination, setDestination] = useState('');
  return (
    <ActionDialog action={action} title="Mover voluntário" trigger="Mover" triggerLabel={`Mover ${name}`}
      onOpen={() => setDestination('')}>
      {({ close, pending }) => (
        <>
          <p className="muted">{name}</p>
          <ChoiceButtons name="destination" legend="Destino na escala" options={destinationOptions(available)}
            value={destination} onChange={setDestination} />
          <div className="actions dialog-actions">
            <CancelDialog close={close} pending={pending} />
            <SubmitButton>Confirmar mudança</SubmitButton>
          </div>
        </>
      )}
    </ActionDialog>
  );
}

export function DeleteVolunteerForm({ action, name, multipleShifts }) {
  return (
    <ActionDialog action={action} title="Excluir voluntário" trigger="Excluir" triggerClass="button danger-quiet"
      triggerLabel={`Excluir ${name}`} compact>
      {({ close, pending }) => (
        <>
          <p>Excluir <strong>{name}</strong> da escala?</p>
          <div className="actions dialog-actions">
            <CancelDialog close={close} pending={pending} />
            <SubmitButton className="button danger" name="scope" value="shift">Excluir deste turno</SubmitButton>
            {multipleShifts && <SubmitButton className="button danger" name="scope" value="event">Excluir do evento</SubmitButton>}
          </div>
        </>
      )}
    </ActionDialog>
  );
}

export function SectorSupervisorsDialog({ sectors, supervisors, shiftLabel, addAction, deleteAction }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [sectorId, setSectorId] = useState('');
  const [dismissed, setDismissed] = useState(null);
  const [state, submit, pending] = useActionState(async (previous, form) => {
    const result = await addAction(previous, form);
    if (result.success) {
      setName('');
      setPhone('');
      setSectorId('');
    }
    return result;
  }, null);
  const feedback = state === dismissed ? null : state;
  const sectorNames = new Map(sectors.map(({ id, name: sectorName }) => [id, sectorName]));

  return (
    <RosterDialog
      title="Responsáveis por setor"
      trigger="Responsáveis por setor"
      triggerClass="button tint"
      pending={pending}
      onOpen={() => {
        setDismissed(state);
        setName('');
        setPhone('');
        setSectorId('');
      }}
    >
      <p className="muted">{shiftLabel} · Os responsáveis valem para todos os horários deste turno.</p>
      <form action={submit} className="stack">
        <div className="stack form-fields">
          <label>
            Nome
            <input name="name" value={name} onChange={(e) => setName(e.target.value)}
              placeholder="Nome do responsável" maxLength={120} required />
          </label>
          <label>
            Telefone com DDD
            <input name="phone" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))}
              placeholder="(00) 00000-0000" maxLength={24} required />
          </label>
          <label className="full-field">
            Setor
            <select name="sectorId" value={sectorId} onChange={(e) => setSectorId(e.target.value)} required>
              <option value="" disabled>Selecione um setor…</option>
              {sectors.filter(({ active }) => active).map((sector) => (
                <option key={sector.id} value={sector.id}>{sector.name}</option>
              ))}
            </select>
          </label>
        </div>
        <Feedback state={feedback} />
        <div className="actions dialog-actions">
          <SubmitButton>Adicionar responsável</SubmitButton>
        </div>
      </form>
      {supervisors.length > 0 && (
        <section className="supervisor-list">
          <h3>Responsáveis cadastrados</h3>
          <ul>
            {supervisors.map((supervisor) => (
              <li key={supervisor.id} className="person">
                <div className="person-contact">
                  <strong>{supervisor.name}</strong>
                  <span className="muted">
                    {sectorNames.get(supervisor.sector_id) ?? 'Setor'}
                    {supervisor.phone ? <> · <a href={`tel:+55${supervisor.phone}`}>{formatPhone(supervisor.phone)}</a></> : ''}
                  </span>
                </div>
                <ActionForm action={deleteAction}>
                  <input type="hidden" name="supervisorId" value={supervisor.id} />
                  <SubmitButton className="button danger-quiet">Remover</SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        </section>
      )}
    </RosterDialog>
  );
}

export function RegistrationForm({ action, shifts }) {
  const [state, submit] = useActionState(action, null);
  const [values, setValues] = useState(emptyVolunteer);
  const [selected, setSelected] = useState([]);
  const days = groupDays(shifts);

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
      <VolunteerFields values={values} onChange={(name, value) => setValues((current) => ({ ...current, [name]: value }))} />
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
