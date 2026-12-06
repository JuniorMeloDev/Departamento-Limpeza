import { Brand } from '@/components/brand';

export default function NotFound() {
  return (
    <main className="public-shell">
      <Brand />
      <header className="public-title">
        <h1>Página indisponível</h1>
        <p className="muted">Confira se o endereço está completo.</p>
      </header>
    </main>
  );
}
