// src/hooks/useAuth.tsx
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { api, setToken, getToken } from '@/lib/api';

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
  login: (email: string, senha: string) => Promise<void>;
  logout: () => void;
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    async function restaurarSessao() {
      try {
        if (!getToken()) {
          const sso = await api<{ token: string; usuario: Usuario }>('/api/auth/sso/dde', {
            method: 'POST',
          });
          setToken(sso.token);
        }
        const me = await api<Usuario>('/api/auth/me');
        setUsuario(me);
      } catch {
        setToken(null);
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
    setToken(null);
    setUsuario(null);
    window.location.assign(`${import.meta.env.BASE_URL}login`);
  }

  return <Ctx.Provider value={{ usuario, carregando, login, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fora de AuthProvider');
  return v;
}
