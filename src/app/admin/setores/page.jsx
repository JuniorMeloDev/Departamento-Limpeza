import { changeSectorStatus, updateSector } from '@/app/actions';
import { ActionForm, SubmitButton } from '@/components/forms';
import { requireAdmin } from '@/lib/auth';
import { getSectors } from '@/lib/events';
import { sectorRestrictions } from '@/lib/schedule';

export const metadata = { title: 'Setores' };

function SectorCapacity({ capacity = 1 }) {
  return (
    <label className="sector-capacity">Vagas por horário
      <input name="capacity" type="number" min={0} step={1} max={2147483647} required defaultValue={capacity} />
    </label>
  );
}

function SectorRestriction({ requiredSex }) {
  return (
    <label className="sector-restriction">Restrição
      <select name="requiredSex" defaultValue={requiredSex ?? ''}>
        <option value="">Sem restrição</option>
        {Object.entries(sectorRestrictions).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
      </select>
    </label>
  );
}

function SectorManualOnly({ manualOnly = false }) {
  return (
    <label className="check">
      <input type="checkbox" name="manualOnly" defaultChecked={manualOnly} />
      Adicionar voluntário
    </label>
  );
}

export default async function SectorsPage() {
  await requireAdmin();
  const sectors = process.env.DATABASE_URL ? await getSectors() : null;

  return (
    <div className="editor">
      <header className="page-head">
        <div><h1>Setores</h1><p className="muted">Gerencie os setores disponíveis para alocação automática.</p></div>
      </header>
      {sectors ? (
        <div className="stack">
          <section className="panel">
            <h2>Adicionar setor</h2>
            <ActionForm action={updateSector.bind(null, null)} className="stack sector-create">
              <label>Nome do setor<input name="name" maxLength={100} required placeholder="Ex. Entrada principal" /></label>
              <div className="sector-options">
                <SectorCapacity />
                <SectorRestriction />
                <SectorManualOnly />
              </div>
              <SubmitButton>Adicionar setor</SubmitButton>
            </ActionForm>
          </section>
          <section className="panel">
            <h2>Setores cadastrados</h2>
            <p className="muted">A capacidade vale para cada horário de trabalho. Se o turno estiver sem horários, vale para o turno inteiro. Use 0 para bloquear novas alocações.</p>
            <p className="muted">Ao desativar um setor, as alocações existentes continuam na escala.</p>
            <p className="muted">Banheiros masculinos e femininos recebem a restrição correspondente pelo nome.</p>
            <p className="muted">Setores com "Adicionar voluntário" marcado não entram no sorteio do link e recebem apenas alocações manuais.</p>
            <ul className="sector-list">
              {sectors.map((sector) => (
                <li key={sector.id} className="sector-row">
                  <ActionForm action={updateSector.bind(null, sector.id)} className="sector-edit">
                    <input name="name" aria-label={`Nome de ${sector.name}`} defaultValue={sector.name}
                      key={sector.name} maxLength={100} required />
                    <div className="sector-options">
                      <SectorCapacity capacity={sector.capacity} key={sector.capacity} />
                      <SectorRestriction requiredSex={sector.required_sex} key={sector.required_sex ?? 'unrestricted'} />
                      <SectorManualOnly manualOnly={sector.manual_only} key={String(sector.manual_only)} />
                      {!sector.active && <span className="pill">Inativo</span>}
                    </div>
                    <SubmitButton className="button">Salvar</SubmitButton>
                  </ActionForm>
                  <form className="sector-status" action={changeSectorStatus.bind(null, sector.id, !sector.active)}>
                    <SubmitButton className={sector.active ? 'button danger-soft' : 'button tint'}>{sector.active ? 'Desativar' : 'Reativar'}</SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : <section className="panel"><p>Configure o banco de dados para gerenciar os setores.</p></section>}
    </div>
  );
}
