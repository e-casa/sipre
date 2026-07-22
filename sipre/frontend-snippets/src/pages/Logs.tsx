// src/pages/Logs.tsx
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

type Log = {
  id_log: number;
  id_usuario: number | null;
  nome_usuario: string | null;
  tabela_afetada: string;
  id_registro_afetado: string | null;
  acao: string;
  data_hora: string;
};

export default function Logs() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [acaoFiltro, setAcaoFiltro] = useState('');
  const [tabelaFiltro, setTabelaFiltro] = useState('');
  const [pagina, setPagina] = useState(1);
  const [total, setTotal] = useState(0);

  async function carregar() {
    const r = await api<{ dados: Log[]; total: number }>('/api/logs', {
      query: {
        acao: acaoFiltro || undefined,
        tabela: tabelaFiltro || undefined,
        pagina,
        limite: 50,
      },
    });
    setLogs(r.dados);
    setTotal(r.total);
  }

  useEffect(() => { carregar(); }, [acaoFiltro, tabelaFiltro, pagina]);

  function corAcao(acao: string) {
    const map: Record<string, string> = {
      criacao: 'bg-emerald-100 text-emerald-800',
      edicao: 'bg-blue-100 text-blue-800',
      exclusao: 'bg-rose-100 text-rose-800',
      finalizacao: 'bg-violet-100 text-violet-800',
      reabertura: 'bg-amber-100 text-amber-800',
      login: 'bg-slate-100 text-slate-700',
    };
    return map[acao] || 'bg-slate-100';
  }

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-2xl font-bold">Logs de Auditoria</h1>

      <Card>
        <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-3">
          <Select value={acaoFiltro} onValueChange={(v) => { setAcaoFiltro(v); setPagina(1); }}>
            <SelectTrigger><SelectValue placeholder="Todas as ações" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Todas as ações</SelectItem>
              <SelectItem value="criacao">Criação</SelectItem>
              <SelectItem value="edicao">Edição</SelectItem>
              <SelectItem value="exclusao">Exclusão</SelectItem>
              <SelectItem value="finalizacao">Finalização</SelectItem>
              <SelectItem value="reabertura">Reabertura</SelectItem>
              <SelectItem value="login">Login</SelectItem>
            </SelectContent>
          </Select>
          <Select value={tabelaFiltro} onValueChange={(v) => { setTabelaFiltro(v); setPagina(1); }}>
            <SelectTrigger><SelectValue placeholder="Todas as tabelas" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Todas as tabelas</SelectItem>
              <SelectItem value="sipre_usuarios">Usuários</SelectItem>
              <SelectItem value="sipre_escolas">Escolas</SelectItem>
              <SelectItem value="sipre_registros_censo">Registros censo</SelectItem>
              <SelectItem value="sipre_fechamento_escola">Fechamento</SelectItem>
              <SelectItem value="sipre_estudantes_base">Estudantes (base)</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{total} registros</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-1">
            {logs.map(l => (
              <div key={l.id_log}
                className="flex items-center gap-3 p-2 border-b text-sm">
                <span className="text-xs text-slate-500 w-36">
                  {new Date(l.data_hora).toLocaleString('pt-BR')}
                </span>
                <span className={`px-2 py-0.5 rounded text-xs ${corAcao(l.acao)}`}>
                  {l.acao}
                </span>
                <span className="text-slate-700 flex-1 min-w-0 truncate">
                  {l.tabela_afetada}
                  {l.id_registro_afetado && ` #${l.id_registro_afetado}`}
                </span>
                <span className="text-xs text-slate-500">
                  {l.nome_usuario || '—'}
                </span>
              </div>
            ))}
            {logs.length === 0 && (
              <p className="text-sm text-slate-500 py-8 text-center">Nenhum log</p>
            )}
          </div>

          <div className="flex justify-between items-center mt-4">
            <Button variant="outline" size="sm"
              disabled={pagina === 1}
              onClick={() => setPagina(p => p - 1)}>
              Anterior
            </Button>
            <span className="text-xs text-slate-500">Página {pagina}</span>
            <Button variant="outline" size="sm"
              disabled={pagina * 50 >= total}
              onClick={() => setPagina(p => p + 1)}>
              Próxima
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
