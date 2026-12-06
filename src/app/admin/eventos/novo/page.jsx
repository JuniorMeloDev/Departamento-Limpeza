import Link from 'next/link';
import { updateEvent } from '@/app/actions';
import { EventForm } from '@/components/forms';
import { requireAdmin } from '@/lib/auth';

export const metadata = { title: 'Novo evento' };

export default async function NewEventPage() {
  await requireAdmin();
  return (
    <div className="editor">
      <Link className="back-link" href="/admin">← Eventos</Link>
      <header className="page-head"><h1>Novo evento</h1></header>
      <EventForm action={updateEvent.bind(null, null)} />
    </div>
  );
}
