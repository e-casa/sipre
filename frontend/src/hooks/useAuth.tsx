// src/hooks/useAuth.tsx
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api, ApiError, setToken } from '@/lib/api';

export type Usuario = {
  id: number;
  nome: string;
  email: string;
  perfil: 'admin' | 'acompanhamento';
  escolas?: Array<{ id_escola: number; nome_escola: string; codigo_escola?: string }>;
};

type AuthCtx = {
  usuario: Usuario | null;
  carregando: boolean;
  erroAcesso: string | null;
  login: (email: string, senha: string) => Promise<void>;
  logout: () => void;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroAcesso, setErroAcesso] = useState<string | null>(null);

  useEffect(() => {
    async function restaurarSessao() {
      try {
        setToken(null);
        const sso = await api<{ token: string; usuario: Usuario }>('/api/auth/sso/dde', {
          method: 'POST',
          redirectOnUnauthorized: false,
        });
        setToken(sso.token);
        const me = await api<Usuario>('/api/auth/me');
        setUsuario(me);
      } catch (erro) {
        setToken(null);
        if (erro instanceof ApiError && erro.status === 403) {
          setErroAcesso(erro.message);
          return;
        }
        const retorno = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        window.location.replace(`/?returnTo=${encodeURIComponent(retorno)}`);
      } finally {
        setCarregando(false);
      }
    }
    void restaurarSessao();
  }, []);

  async function login(email: string, senha: string) {
    const r = await api<{ token: string; usuario: Usuario }>('/api/auth/login', {
      method: 'POST',
      body: { email, senha },
    });
    setToken(r.token);
    const me = await api<Usuario>('/api/auth/me');
    setUsuario(me);
  }

  function logout() {
    void fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    }).finally(() => {
      setToken(null);
      setUsuario(null);
      window.location.assign('/');
    });
  }

  return <Ctx.Provider value={{ usuario, carregando, erroAcesso, login, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fora de AuthProvider');
  return v;
}
