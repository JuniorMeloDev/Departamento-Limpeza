import { redirect } from 'next/navigation';
import { login } from '@/app/actions';
import { ActionForm, SubmitButton } from '@/components/forms';
import { Brand } from '@/components/brand';
import { authConfigured, isAdmin } from '@/lib/auth';

export const metadata = { title: 'Entrar' };
export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  if (await isAdmin()) redirect('/admin');
  const showLocalHint = process.env.NODE_ENV === 'development';
  return (
    <main className="public-shell narrow">
      <Brand />
      <header className="public-title">
        <h1>Acesso ao painel</h1>
        <p className="muted">Entre para administrar eventos, setores e escalas.</p>
      </header>
      {authConfigured() ? (
        <ActionForm action={login} className="panel stack">
          <label>Senha administrativa
            <input type="password" name="password" autoComplete="current-password" required maxLength={1024}
              aria-describedby={showLocalHint ? 'local-password-hint' : undefined} />
          </label>
          {showLocalHint && (
            <small className="muted" id="local-password-hint">
              Use o valor de <code>ADMIN_PASSWORD</code> no arquivo <code>.env.local</code>.
            </small>
          )}
          <SubmitButton>Entrar</SubmitButton>
        </ActionForm>
      ) : (
        <section className="panel">
          <p>Configure <code>ADMIN_PASSWORD</code> e <code>SESSION_SECRET</code> para acessar o painel.</p>
        </section>
      )}
    </main>
  );
}
