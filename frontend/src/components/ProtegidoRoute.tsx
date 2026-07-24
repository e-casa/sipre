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
  const { usuario, carregando } = useAuth();
  if (carregando) {
    return <div className="p-6 text-slate-500">Carregando…</div>;
  }
  if (!usuario) return <div className="p-6 text-slate-500">Voltando ao DDE…</div>;
  if (adminOnly && usuario.perfil !== 'admin') {
    return <Navigate to="/escolas" replace />;
  }
  return <>{children}</>;
}
