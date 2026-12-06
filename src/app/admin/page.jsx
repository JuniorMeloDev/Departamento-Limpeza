import Link from 'next/link';
import { ArrowUpRight, CalendarDays, Plus } from 'lucide-react';
import { requireAdmin } from '@/lib/auth';
import { listEvents } from '@/lib/events';
import { dayLabel } from '@/lib/schedule';

export const metadata = { title: 'Eventos' };

export default async function EventsPage() {
  await requireAdmin();
  const configured = Boolean(process.env.DATABASE_URL);
  const events = configured ? await listEvents() : [];

  return (
    <>
      <header className="page-head">
        <div><h1>Eventos</h1><p className="muted">Gerencie as inscrições e acompanhe as escalas de limpeza.</p></div>
        {configured && <Link className="button" href="/admin/eventos/novo"><Plus size={18} aria-hidden="true" /> Novo evento</Link>}
      </header>
      {!configured ? (
        <section className="panel"><h2>Banco de dados pendente</h2><p className="muted">Configure <code>DATABASE_URL</code> e execute a migração inicial.</p></section>
      ) : events.length ? (
        <section className="event-grid" aria-label="Eventos cadastrados">
          {events.map((event) => (
            <Link className="panel event-card" href={`/admin/eventos/${event.id}`} key={event.id}>
              <div className="between"><CalendarDays size={22} aria-hidden="true" /><ArrowUpRight size={17} aria-hidden="true" /></div>
              <div><h2>{event.name}</h2>{event.first_day && <p className="muted date-label">{dayLabel(event.first_day)}</p>}</div>
              <div className="between"><span className={`pill ${event.open ? 'active' : ''}`}>{event.open ? 'Inscrições abertas' : 'Inscrições encerradas'}</span>
                <span className="muted">{event.volunteers} {event.volunteers === 1 ? 'voluntário' : 'voluntários'}</span></div>
            </Link>
          ))}
        </section>
      ) : (
        <section className="panel empty">
          <CalendarDays size={30} aria-hidden="true" />
          <h2>Nenhum evento cadastrado</h2>
          <p className="muted">Crie um evento com as datas e os turnos de trabalho para gerar o link de inscrição.</p>
        </section>
      )}
    </>
  );
}
