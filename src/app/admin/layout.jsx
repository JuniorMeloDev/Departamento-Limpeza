import Link from 'next/link';
import { LogOut } from 'lucide-react';
import { logout } from '@/app/actions';
import { AdminNavigation } from '@/components/admin-navigation';
import { Brand } from '@/components/brand';
import { requireAdmin } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }) {
  await requireAdmin();
  return (
    <div className="workspace">
      <aside className="sidebar">
        <Link href="/admin"><Brand /></Link>
        <AdminNavigation />
        <form action={logout}>
          <button className="nav-button"><LogOut size={18} aria-hidden="true" /> Sair</button>
        </form>
      </aside>
      <main className="admin-main">{children}</main>
    </div>
  );
}
