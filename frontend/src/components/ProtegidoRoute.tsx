// src/components/ProtegidoRoute.tsx
import { Navigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { ReactNode } from 'react';

export default function ProtegidoRoute({
  children,
  adminOnly,
}: {
  children: ReactNode;
  adminOnly?: boolean;
}) {
  const { usuario, carregando, erroAcesso } = useAuth();
  if (carregando) {
    return <div className="p-6 text-slate-500">Carregando…</div>;
  }
  if (erroAcesso) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
        <div className="w-full max-w-lg rounded-xl border bg-white p-6 shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">Acesso ao SIPRE não autorizado</h1>
          <p className="mt-2 text-slate-600">{erroAcesso}</p>
          <a className="mt-5 inline-flex rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white" href="/">
            Voltar ao DDE
          </a>
        </div>
      </div>
    );
  }
  if (!usuario) return <div className="p-6 text-slate-500">Voltando ao DDE…</div>;
  if (adminOnly && usuario.perfil !== 'admin') {
    return <Navigate to="/escolas" replace />;
  }
  return <>{children}</>;
}
