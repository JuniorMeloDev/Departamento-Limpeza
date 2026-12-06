'use client';

import Link from 'next/link';
import { useSelectedLayoutSegment } from 'next/navigation';
import { CalendarDays, Layers3 } from 'lucide-react';

export function AdminNavigation() {
  const segment = useSelectedLayoutSegment();
  return (
    <nav aria-label="Navegação do painel">
      <Link href="/admin" aria-current={segment === null ? 'page' : segment === 'eventos' ? 'location' : undefined}>
        <CalendarDays size={18} aria-hidden="true" /> Eventos
      </Link>
      <Link href="/admin/setores" aria-current={segment === 'setores' ? 'page' : undefined}>
        <Layers3 size={18} aria-hidden="true" /> Setores
      </Link>
    </nav>
  );
}
