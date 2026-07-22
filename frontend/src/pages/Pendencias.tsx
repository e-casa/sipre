import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CheckCircle2, ClipboardList, Clock3 } from 'lucide-react';
import { toast } from 'sonner';

type Pendencia = {
  id_pendencia: number;
  id_escola: number;
  nome_escola: string;
  nome_estudante: string | null;
  categoria: string;
  titulo: string;
  descricao: string | null;
  status: 'aberta' | 'em_analise' | 'devolvida_escola' | 'resolvida' | 'cancelada';
  prioridade: 'baixa' | 'normal' | 'alta' | 'critica';
  nome_responsavel: string | null;
  prazo: string | null;
  atualizado_em: string;
};

const CATEGORIAS: Record<string, string> = {
  cadastro_incompleto: 'Cadastro incompleto',
  possivel_duplicidade: 'Possível duplicidade',
  estudante_nao_localizado: 'Estudante não localizado',
  turma_nao_localizada: 'Turma não localizada',
  remanejamento_pendente: 'Remanejamento pendente',
  transferencia_pendente: 'Transferência pendente',
  educacao_especial_conferencia: 'Educação Especial',
  frequencia_divergente: 'Frequência divergente',
  documentacao_pendente: 'Documentação pendente',
  erro_tecnico: 'Erro técnico',
  baixa_frequencia: 'Baixa frequência',
  faltas_consecutivas: 'Faltas consecutivas',
  nunca_frequentou: 'Nunca frequentou',
  atendimento_domiciliar: 'Atendimento domiciliar',
  desistencia: 'Desistência',
  abandono: 'Abandono',
  transferencia: 'Transferência',
};

const STATUS_LABEL: Record<string, string> = {
  aberta: 'Aberta',
  em_analise: 'Em análise',
  devolvida_escola: 'Devolvida à escola',
  resolvida: 'Resolvida',
  cancelada: 'Cancelada',
};

export default function Pendencias() {
  const [itens, setItens] = useState<Pendencia[]>([]);
  const [status, setStatus] = useState('ativas');
  const [busca, setBusca] = useState('');
  const [resolucoes, setResolucoes] = useState<Record<number, string>>({});
  const [salvando, setSalvando] = useState<number | null>(null);

  async function carregar() {
    const queryStatus = status === 'todas' || status === 'ativas' ? undefined : status;
    const dados = await api<Pendencia[]>('/api/pendencias', { query: { status: queryStatus } });
    setItens(status === 'ativas' ? dados.filter((p) => !['resolvida', 'cancelada'].includes(p.status)) : dados);
  }

  useEffect(() => { carregar().catch((e) => toast.error(e.message)); }, [status]);

  const filtradas = useMemo(() => {
    const termo = busca.trim().toLocaleLowerCase('pt-BR');
    if (!termo) return itens;
    return itens.filter((p) =>
      [p.titulo, p.nome_escola, p.nome_estudante, CATEGORIAS[p.categoria]]
        .some((valor) => String(valor || '').toLocaleLowerCase('pt-BR').includes(termo))
    );
  }, [itens, busca]);

  async function atualizar(item: Pendencia, novoStatus: Pendencia['status']) {
    const resolucao = resolucoes[item.id_pendencia]?.trim();
    if (novoStatus === 'resolvida' && !resolucao) {
      toast.error('Descreva a resolução antes de concluir');
      return;
    }
    setSalvando(item.id_pendencia);
    try {
      await api(`/api/pendencias/${item.id_pendencia}`, {
        method: 'PUT',
        body: { status: novoStatus, resolucao: resolucao || null, observacao: resolucao || null },
      });
      toast.success(novoStatus === 'resolvida' ? 'Pendência resolvida' : 'Pendência atualizada');
      await carregar();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setSalvando(null);
    }
  }

  return (
    <div className="p-6 space-y-5">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ClipboardList className="h-6 w-6 text-blue-700" /> Pendências
        </h1>
        <p className="text-sm text-slate-500">Casos que precisam de análise, devolução ou encaminhamento.</p>
      </div>

      <Card>
        <CardContent className="pt-6 grid gap-3 md:grid-cols-2">
          <Input placeholder="Buscar por estudante, escola ou assunto…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ativas">Todas as ativas</SelectItem>
              <SelectItem value="aberta">Abertas</SelectItem>
              <SelectItem value="em_analise">Em análise</SelectItem>
              <SelectItem value="devolvida_escola">Devolvidas à escola</SelectItem>
              <SelectItem value="resolvida">Resolvidas</SelectItem>
              <SelectItem value="cancelada">Canceladas</SelectItem>
              <SelectItem value="todas">Todas</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{filtradas.length} pendência(s)</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {filtradas.map((item) => (
            <div key={item.id_pendencia} className="rounded-lg border bg-white p-4 space-y-3">
              <div className="flex gap-3 justify-between flex-wrap">
                <div className="min-w-0">
                  <div className="font-semibold">{item.titulo}</div>
                  <div className="text-sm text-slate-600">
                    {item.nome_escola}{item.nome_estudante && ` · ${item.nome_estudante}`}
                  </div>
                </div>
                <div className="flex gap-2 items-start">
                  <Badge variant={item.prioridade === 'critica' || item.prioridade === 'alta' ? 'destructive' : 'secondary'}>
                    {item.prioridade}
                  </Badge>
                  <Badge variant="outline">{STATUS_LABEL[item.status]}</Badge>
                </div>
              </div>
              <div className="text-sm">
                <strong>{CATEGORIAS[item.categoria] || item.categoria}</strong>
                {item.descricao && <p className="text-slate-600 mt-1 whitespace-pre-wrap">{item.descricao}</p>}
              </div>
              {(item.prazo || item.nome_responsavel) && (
                <div className="text-xs text-slate-500 flex gap-4 flex-wrap">
                  {item.prazo && <span className="flex items-center gap-1"><Clock3 className="h-3 w-3" /> Prazo: {String(item.prazo).slice(0, 10)}</span>}
                  {item.nome_responsavel && <span>Responsável: {item.nome_responsavel}</span>}
                </div>
              )}
              {!['resolvida', 'cancelada'].includes(item.status) && (
                <div className="grid gap-2 md:grid-cols-[1fr_auto_auto] items-end">
                  <Textarea
                    rows={2}
                    placeholder="Encaminhamento ou resolução…"
                    value={resolucoes[item.id_pendencia] || ''}
                    onChange={(e) => setResolucoes((r) => ({ ...r, [item.id_pendencia]: e.target.value }))}
                  />
                  <Button variant="outline" disabled={salvando === item.id_pendencia}
                    onClick={() => atualizar(item, 'em_analise')}>Em análise</Button>
                  <Button disabled={salvando === item.id_pendencia}
                    onClick={() => atualizar(item, 'resolvida')}>
                    <CheckCircle2 className="h-4 w-4 mr-2" /> Resolver
                  </Button>
                </div>
              )}
            </div>
          ))}
          {!filtradas.length && <p className="py-10 text-center text-sm text-slate-500">Nenhuma pendência encontrada.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
