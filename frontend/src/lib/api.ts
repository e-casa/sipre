// src/lib/api.ts — cliente HTTP do SIPRE
//
// DEV local:    .env.local        VITE_API_URL=http://localhost:3001
// PRODUÇÃO:     .env.production   VITE_API_URL=/sipre
// (em produção o nginx faz proxy de /sipre/api/* para o backend)

const API_BASE = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/sipre' : 'http://localhost:3001');
const TOKEN_KEY = 'sipre_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(t: string | null) {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}

type Opts = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  raw?: boolean;
  redirectOnUnauthorized?: boolean;
};

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function buildUrl(path: string, query?: Opts['query']): string {
  const fullPath = API_BASE + path;
  let url: string;

  if (/^https?:\/\//i.test(fullPath)) {
    const u = new URL(fullPath);
    if (query) {
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
      });
    }
    url = u.toString();
  } else {
    const params = new URLSearchParams();
    if (query) {
      Object.entries(query).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
      });
    }
    const qs = params.toString();
    url = qs ? `${fullPath}?${qs}` : fullPath;
  }
  return url;
}

export async function api<T = unknown>(path: string, opts: Opts = {}): Promise<T> {
  const url = buildUrl(path, opts.query);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const r = await fetch(url, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });

  if (r.status === 401 && opts.redirectOnUnauthorized !== false) {
    setToken(null);
    if (typeof window !== 'undefined') window.location.assign('/');
    throw new Error('Sessão expirada');
  }
  if (opts.raw) return r as unknown as T;
  if (!r.ok) {
    let msg = 'Erro de servidor';
    let code: string | undefined;
    let details: unknown;
    try {
      const j = await r.json();
      msg = j.error || msg;
      code = j.code;
      details = j.duplicidades || j.details;
    } catch {}
    throw new ApiError(msg, r.status, code, details);
  }
  return r.json() as Promise<T>;
}

export async function downloadArquivo(path: string, filename: string, query?: Opts['query']) {
  const url = buildUrl(path, query);
  const r = await fetch(url, { headers: { Authorization: `Bearer ${getToken() || ''}` } });
  if (!r.ok) throw new Error('Falha ao baixar');
  const blob = await r.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
}

export async function uploadArquivo<T>(path: string, file: File, query?: Opts['query']): Promise<T> {
  const url = buildUrl(path, query);
  const fd = new FormData();
  fd.append('arquivo', file);
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${getToken() || ''}` },
    body: fd,
  });
  if (!r.ok) {
    let msg = 'Erro ao enviar';
    try { const j = await r.json(); msg = j.error || msg; } catch {}
    throw new Error(msg);
  }
  return r.json();
}
