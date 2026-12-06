import 'server-only';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

const cookieName = 'limpeza_session';
const sessionSeconds = 60 * 60 * 12;

export function authConfigured() {
  return process.env.ADMIN_PASSWORD?.length >= 16 && process.env.SESSION_SECRET?.length >= 32;
}

function digest(value) {
  return createHash('sha256').update(value).digest();
}

function signature(value) {
  return createHmac('sha256', process.env.SESSION_SECRET)
    .update(digest(process.env.ADMIN_PASSWORD))
    .update(value)
    .digest();
}

export async function signIn(password) {
  if (!authConfigured() || typeof password !== 'string') return false;
  if (!timingSafeEqual(digest(password), digest(process.env.ADMIN_PASSWORD))) return false;
  const payload = `${Math.floor(Date.now() / 1000) + sessionSeconds}.${randomBytes(16).toString('hex')}`;
  (await cookies()).set(cookieName, `${payload}.${signature(payload).toString('hex')}`, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: sessionSeconds,
  });
  return true;
}

export async function signOut() {
  (await cookies()).delete(cookieName);
}

export async function isAdmin() {
  if (!authConfigured()) return false;
  const token = (await cookies()).get(cookieName)?.value ?? '';
  const match = /^(\d{10,12})\.([a-f0-9]{32})\.([a-f0-9]{64})$/.exec(token);
  return Boolean(match && Number(match[1]) > Date.now() / 1000
    && timingSafeEqual(signature(`${match[1]}.${match[2]}`), Buffer.from(match[3], 'hex')));
}

export async function requireAdmin() {
  if (!(await isAdmin())) redirect('/entrar');
}
