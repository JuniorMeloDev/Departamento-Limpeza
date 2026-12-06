import { notFound } from 'next/navigation';
import { requireAdmin } from '@/lib/auth';
import { getAssignments, getEvent, getSectors, getSectorSupervisors } from '@/lib/events';
import { isUuid } from '@/lib/schedule';
import { buildScheduleReport } from '@/lib/schedule-report';
import { schedulePdf } from '@/lib/schedule-pdf';
import { scheduleXlsx } from '@/lib/schedule-xlsx';

export const runtime = 'nodejs';

export async function GET(request, { params }) {
  await requireAdmin();
  const { id, format } = await params;
  const shiftId = new URL(request.url).searchParams.get('turno');
  if (!isUuid(id) || (shiftId !== null && !isUuid(shiftId)) || !['pdf', 'xlsx'].includes(format)) notFound();

  const event = await getEvent(id);
  if (!event) notFound();
  const [sectors, assignments, supervisors] = await Promise.all([
    getSectors(), getAssignments(id), getSectorSupervisors(id),
  ]);
  const report = buildScheduleReport(event, sectors, assignments, supervisors, shiftId);
  if (!report.length) notFound();

  const pdf = format === 'pdf';
  const body = pdf ? await schedulePdf(report) : await scheduleXlsx(report);
  const name = `escala-${event.public_slug ?? event.id}${shiftId ? `-${report[0].sheetName.toLowerCase().replace('ã', 'a').replace(' ', '-')}` : ''}.${format}`;
  return new Response(body, {
    headers: {
      'Content-Type': pdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `${pdf ? 'inline' : 'attachment'}; filename="${name}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
