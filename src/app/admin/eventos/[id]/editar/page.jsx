import Link from 'next/link';
import { notFound } from 'next/navigation';
import { updateEvent } from '@/app/actions';
import { EventForm } from '@/components/forms';
import { requireAdmin } from '@/lib/auth';
import { getEvent } from '@/lib/events';
import { isUuid } from '@/lib/schedule';

export const metadata = { title: 'Editar evento' };

export default async function EditEventPage({ params }) {
  await requireAdmin();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const event = await getEvent(id);
  if (!event) notFound();
  return (
    <div className="editor">
      <Link className="back-link" href={`/admin/eventos/${id}`}>← {event.name}</Link>
      <header className="page-head">
        <div><h1>Editar evento</h1><p className="muted">Ao retirar um turno, as alocações existentes continuam disponíveis na escala.</p></div>
      </header>
      <EventForm action={updateEvent.bind(null, id)} event={event} />
    </div>
  );
}
