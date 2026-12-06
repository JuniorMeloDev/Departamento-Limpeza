'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { authConfigured, requireAdmin, signIn, signOut } from '@/lib/auth';
import { db } from '@/lib/db';
import { addSectorSupervisor, addVolunteer, moveAssignment, register, removeSectorSupervisor, removeVolunteer, saveEvent, saveSector, setSectorActive } from '@/lib/events';
import { cleanText, isEventDay, isUuid, periods, phoneDigits, sexOptions } from '@/lib/schedule';

export async function login(_, form) {
  if (!authConfigured()) return { error: 'Configure a senha e a chave de sessão do painel.' };
  if (!(await signIn(form.get('password')))) return { error: 'Senha incorreta.' };
  redirect('/admin');
}

export async function logout() {
  await signOut();
  redirect('/entrar');
}

function readWorkPeriods(value) {
  const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  let ranges;
  try {
    ranges = JSON.parse(value ?? '[]');
  } catch {
    return null;
  }
  if (!Array.isArray(ranges) || ranges.some((range) => typeof range?.start !== 'string'
    || typeof range.end !== 'string' || !timePattern.test(range.start) || !timePattern.test(range.end)
    || range.start >= range.end || (range.id != null && !isUuid(range.id)))) return null;
  return ranges;
}

export async function updateEvent(eventId, _, form) {
  await requireAdmin();
  const name = cleanText(form.get('name'));
  const days = form.getAll('day');
  if (!name || name.length > 120) return { error: 'Informe um nome de até 120 caracteres.' };
  if (!days.length || days.length > 12 || new Set(days).size !== days.length) {
    return { error: 'Informe de 1 a 12 datas diferentes.' };
  }
  if (days.some((day) => typeof day !== 'string' || !isEventDay(day))) {
    return { error: 'Escolha apenas datas que caiam na sexta-feira, no sábado ou no domingo.' };
  }
  const shifts = days.flatMap((day, index) =>
    periods.filter(({ value }) => form.has(`shift-${index}-${value}`))
      .map(({ value }) => ({
        day, period: value, workPeriods: readWorkPeriods(form.get(`work-${index}-${value}`)),
      })));
  if (new Set(shifts.map(({ day }) => day)).size !== days.length) {
    return { error: 'Escolha pelo menos um turno em cada data.' };
  }
  if (shifts.some(({ workPeriods }) => workPeriods === null)) {
    return { error: 'Preencha o início e o fim de cada horário. O término deve ser posterior ao início.' };
  }
  const periodIds = shifts.flatMap(({ workPeriods }) => workPeriods.map(({ id }) => id).filter(Boolean));
  if (new Set(periodIds).size !== periodIds.length) return { error: 'Há horários duplicados. Recarregue o evento.' };
  for (const day of days) {
    const ranges = shifts.filter((shift) => shift.day === day).flatMap(({ workPeriods }) => workPeriods)
      .sort((a, b) => a.start.localeCompare(b.start));
    if (ranges.some((range, index) => index > 0 && range.start < ranges[index - 1].end)) {
      return { error: 'Os horários de uma mesma data não podem se sobrepor.' };
    }
  }

  let id;
  try {
    id = await saveEvent(eventId, name, shifts);
  } catch (error) {
    console.error('Falha ao salvar evento', error.code);
    return { error: 'Não foi possível salvar o evento. Tente novamente.' };
  }
  if (!id) return { error: 'Evento indisponível.' };
  revalidatePath('/admin');
  redirect(`/admin/eventos/${id}`);
}

export async function changeEventStatus(eventId, open) {
  await requireAdmin();
  await db().query('UPDATE events SET open = $2 WHERE id = $1', [eventId, open]);
  revalidatePath('/admin');
  revalidatePath(`/admin/eventos/${eventId}`);
}

export async function updateSector(id, _, form) {
  await requireAdmin();
  const name = cleanText(form.get('name'));
  if (!name || name.length > 100) return { error: 'Informe um nome de até 100 caracteres.' };
  const capacityField = form.get('capacity');
  const capacity = Number(capacityField);
  if (typeof capacityField !== 'string' || !/^\d+$/.test(capacityField) || capacity > 2147483647) {
    return { error: 'Informe um número inteiro de vagas a partir de zero.' };
  }
  const selection = form.get('requiredSex');
  if (selection !== '' && !sexOptions.some(({ value }) => value === selection)) {
    return { error: 'Escolha uma restrição válida para o setor.' };
  }
  const bathroom = /\bbanheiros?\s+(masculino|feminino)s?\b/i.exec(name);
  const requiredSex = bathroom?.[1].toLowerCase() || selection || null;
  const manualOnly = form.get('manualOnly') === 'on';
  try {
    if (await saveSector(id, name, requiredSex, capacity, manualOnly) === 'incompatible') {
      return { error: 'Mova os voluntários que não atendem à restrição antes de salvar o setor.' };
    }
  } catch (error) {
    if (error.code === '23505') return { error: 'Já existe um setor com esse nome.' };
    console.error('Falha ao salvar setor', error.code);
    return { error: 'Não foi possível salvar o setor. Tente novamente.' };
  }
  revalidatePath('/admin/setores');
  return { success: id ? 'Setor atualizado.' : 'Setor incluído.' };
}

export async function changeSectorStatus(id, active) {
  await requireAdmin();
  await setSectorActive(id, active);
  revalidatePath('/admin/setores');
}

export async function addSupervisor(eventId, shiftId, _, form) {
  await requireAdmin();
  if (!isUuid(eventId) || !isUuid(shiftId)) return { error: 'Turno indisponível.' };
  const name = cleanText(form.get('name'));
  const phone = phoneDigits(form.get('phone'));
  const sectorId = form.get('sectorId');
  if (!name || name.length > 120) return { error: 'Informe o nome do responsável.' };
  if (!/^\d{10,11}$/.test(phone)) return { error: 'Informe um telefone com DDD.' };
  if (!isUuid(sectorId)) return { error: 'Selecione um setor.' };
  if (!(await addSectorSupervisor(eventId, shiftId, sectorId, name, phone))) {
    return { error: 'O setor ou o turno já não está disponível.' };
  }
  revalidatePath(`/admin/eventos/${eventId}`);
  return { success: 'Responsável adicionado.' };
}

export async function deleteSupervisor(eventId, shiftId, _, form) {
  await requireAdmin();
  const supervisorId = form.get('supervisorId');
  if (!isUuid(eventId) || !isUuid(shiftId) || !isUuid(supervisorId)) return { error: 'Responsável indisponível.' };
  if (!(await removeSectorSupervisor(eventId, shiftId, supervisorId))) {
    return { error: 'Responsável não encontrado.' };
  }
  revalidatePath(`/admin/eventos/${eventId}`);
  return { success: 'Responsável removido.' };
}

function readDestination(value) {
  const [sectorId, workPeriodId, extra] = typeof value === 'string' ? value.split(':') : [];
  if (!isUuid(sectorId) || extra !== undefined || (workPeriodId && !isUuid(workPeriodId))) return null;
  return { sectorId, workPeriodId: workPeriodId || null };
}

export async function changeAssignment(eventId, registrationId, shiftId, _, form) {
  await requireAdmin();
  const destination = readDestination(form.get('destination'));
  if (!destination) return { error: 'Escolha um destino.' };
  if (!(await moveAssignment(eventId, registrationId, shiftId, destination.sectorId, destination.workPeriodId))) {
    return { error: 'A troca não está disponível. Atualize a escala e confira as vagas do setor.' };
  }
  revalidatePath(`/admin/eventos/${eventId}`);
  return { success: 'Alocação atualizada.' };
}

function readVolunteer(form) {
  const name = cleanText(form.get('name'));
  const phone = phoneDigits(form.get('phone'));
  const congregation = cleanText(form.get('congregation'));
  const sex = form.get('sex');
  if (name.length > 120 || name.split(' ').length < 2) return { error: 'Informe seu nome completo.' };
  if (!/^\d{10,11}$/.test(phone)) return { error: 'Informe um telefone com DDD.' };
  if (!congregation || congregation.length > 120) return { error: 'Informe sua congregação.' };
  if (!sexOptions.some(({ value }) => value === sex)) return { error: 'Selecione o sexo.' };
  return { name, phone, congregation, sex };
}

export async function addVolunteerManually(eventId, shiftId, _, form) {
  await requireAdmin();
  if (!isUuid(eventId) || !isUuid(shiftId)) return { error: 'Turno indisponível.' };
  const volunteer = readVolunteer(form);
  if (volunteer.error) return volunteer;
  const selection = form.get('destination');
  const destination = readDestination(selection);
  if (selection !== 'auto' && !destination) return { error: 'Escolha um destino ou a alocação automática.' };
  try {
    const result = await addVolunteer(eventId, shiftId, volunteer, destination);
    if (result === 'duplicate') return { error: 'Esta pessoa já está inscrita neste turno.' };
    if (result === 'sex-mismatch') return { error: 'O sexo informado difere da inscrição já cadastrada para esta pessoa.' };
    if (result === 'no-vacancy') return { error: 'A vaga escolhida não está disponível para esta pessoa.' };
    if (result === 'unavailable') return { error: 'Este turno já não está disponível.' };
    revalidatePath('/admin');
    revalidatePath(`/admin/eventos/${eventId}`);
    return { success: result === 'waiting' ? 'Voluntário adicionado à reserva.' : 'Voluntário adicionado à escala.' };
  } catch (error) {
    console.error('Falha ao cadastrar voluntário', error.code);
    return { error: 'Não foi possível cadastrar o voluntário. Tente novamente.' };
  }
}

export async function deleteVolunteer(eventId, registrationId, shiftId, _, form) {
  await requireAdmin();
  const scope = form.get('scope') ?? 'shift';
  if (![eventId, registrationId, shiftId].every(isUuid) || !['shift', 'event'].includes(scope)) {
    return { error: 'Inscrição indisponível.' };
  }
  try {
    if (!(await removeVolunteer(eventId, registrationId, shiftId, scope === 'event'))) {
      return { error: 'Esta inscrição já foi retirada.' };
    }
    revalidatePath('/admin');
    revalidatePath(`/admin/eventos/${eventId}`);
    return { success: 'Voluntário excluído.' };
  } catch (error) {
    console.error('Falha ao excluir voluntário', error.code);
    return { error: 'Não foi possível excluir o voluntário. Tente novamente.' };
  }
}

export async function submitRegistration(eventId, _, form) {
  if (!isUuid(eventId)) return { error: 'Evento indisponível.' };
  const volunteer = readVolunteer(form);
  if (volunteer.error) return volunteer;
  const shiftIds = [...new Set(form.getAll('shift'))];
  if (!shiftIds.length || shiftIds.length > 24 || shiftIds.some((id) => !isUuid(id))) {
    return { error: 'Selecione ao menos um turno disponível.' };
  }
  try {
    const result = await register(eventId, { ...volunteer, shiftIds });
    if (result.status === 'closed') return { error: 'As inscrições para este evento estão encerradas.' };
    if (result.status === 'unavailable') return { error: 'Os turnos mudaram. Atualize a página e selecione novamente.' };
    return { success: 'Inscrição recebida.', slots: result.slots };
  } catch (error) {
    console.error('Falha ao salvar inscrição', error.code);
    return { error: 'Não foi possível enviar a inscrição. Tente novamente.' };
  }
}
