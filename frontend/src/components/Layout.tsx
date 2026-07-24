// src/components/Layout.tsx
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import {
  LayoutDashboard, School, AlertTriangle, Users, ScrollText,
  ArrowLeft, LogOut, FileSpreadsheet, ClipboardList, CalendarDays,
} from 'lucide-react';
import ConnectionBanner from '@/components/ConnectionBanner';

export default function Layout() {
  const { usuario, logout } = useAuth();

  const menu = [
    { to: '/', label: 'Painel', Icon: LayoutDashboard, admin: true },
    { to: '/escolas', label: 'Escolas', Icon: School },
    { to: '/conferencia', label: 'Conferência', Icon: AlertTriangle, admin: true },
    { to: '/pendencias', label: 'Pendências', Icon: ClipboardList },
    { to: '/rodadas', label: 'Rodadas', Icon: CalendarDays, admin: true },
    { to: '/usuarios', label: 'Usuários', Icon: Users, admin: true },
    { to: '/logs', label: 'Logs', Icon: ScrollText, admin: true },
    { to: '/importar', label: 'Importar CSV', Icon: FileSpreadsheet, admin: true },
  ];

  return (
    <div className="min-h-screen flex">
      <aside className="w-60 bg-slate-900 text-white p-4 flex flex-col">
        <Link to="/" className="block mb-6">
          <div className="text-xl font-bold">SIPRE</div>
          <div className="text-xs text-slate-400">Niterói</div>
        </Link>

        <nav className="flex-1 space-y-1">
          {menu.map((m) => {
            if (m.admin && usuario?.perfil !== 'admin') return null;
            return (
              <NavLink
                key={m.to}
                to={m.to}
                end={m.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors ${
                    isActive
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <m.Icon className="w-4 h-4" />
                {m.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-slate-700 pt-3 mt-3 space-y-2">
          <div className="text-xs text-slate-400 px-3">
            <div className="truncate">{usuario?.nome}</div>
            <div className="text-slate-500">{usuario?.perfil}</div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={() => window.location.assign('/')}
          >
            <ArrowLeft className="w-4 h-4 mr-2" /> Voltar ao DDE
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-slate-300 hover:text-white hover:bg-slate-800"
            onClick={logout}
          >
            <LogOut className="w-4 h-4 mr-2" /> Sair de tudo
          </Button>
        </div>
      </aside>

      <main className="flex-1 bg-slate-50 overflow-auto">
        <ConnectionBanner />
        <Outlet />
      </main>
    </div>
  );
}
