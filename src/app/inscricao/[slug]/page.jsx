import { notFound, redirect } from 'next/navigation';
import { submitRegistration } from '@/app/actions';
import { RegistrationForm } from '@/components/forms';
import { Brand } from '@/components/brand';
import { getEvent } from '@/lib/events';
import { dayLabel, isUuid } from '@/lib/schedule';

export const metadata = { title: 'Inscrição de voluntários' };
export const dynamic = 'force-dynamic';

export default async function RegistrationPage({ params }) {
  const { slug } = await params;
  if (slug.length > 128 || !/^[a-z0-9-]+$/i.test(slug)) notFound();
  const event = isUuid(slug) ? await getEvent(slug) : await getEvent(null, slug);
  if (!event) notFound();
  if (event.public_slug && slug !== event.public_slug) redirect(`/inscricao/${event.public_slug}`);
  const shifts = event.shifts.filter((shift) => shift.active);
  const days = [...new Set(shifts.map(({ day }) => day))];

  return (
    <main className="public-shell">
      <Brand />
      <header className="public-title">
        <p className="eyebrow">Inscrição de voluntários</p>
        <h1>{event.name}</h1>
        {days.length === 1 && <p className="date-label">{dayLabel(days[0])}</p>}
      </header>
      {event.open && shifts.length ? <RegistrationForm action={submitRegistration.bind(null, event.id)} shifts={shifts} />
        : <section className="panel"><h2>Inscrições encerradas</h2><p className="muted">Fale com a organização do evento para mais informações.</p></section>}
    </main>
  );
}
