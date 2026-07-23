import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AlertTriangle, CheckCircle2, ClipboardList, Clock3 } from 'lucide-react';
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

const PRIORIDADE_LABEL: Record<string, string> = {
  baixa: 'Prioridade baixa',
  normal: 'Prioridade normal',
  alta: 'Prioridade alta',
  critica: 'Prioridade crítica',
};

const ORIENTACOES: Record<string, string> = {
  possivel_duplicidade: 'Compare os dados abaixo e registre se os cadastros pertencem à mesma pessoa ou a pessoas diferentes.',
  cadastro_incompleto: 'Complete ou confirme os dados que ficaram faltando no cadastro.',
  baixa_frequencia: 'Confira a situação com a escola e registre a providência adotada.',
  faltas_consecutivas: 'Confira o período de ausência e a providência adotada pela escola.',
  nunca_frequentou: 'Confirme com a escola se o estudante realmente não iniciou a frequência.',
  atendimento_domiciliar: 'Confira o acompanhamento informado pela escola.',
  desistencia: 'Valide a classificação e registre o encaminhamento realizado.',
  abandono: 'Confirme a validação da direção e registre as providências adotadas.',
  transferencia_pendente: 'Confirme o destino e a conclusão da transferência.',
};

type Duplicidade = {
  nome_completo?: string;
  nome_escola?: string;
  turma_original?: string;
  data_nascimento?: string;
  motivos?: string[];
};

function formatarData(data?: string) {
  if (!data) return 'não informada';
  const [ano, mes, dia] = data.slice(0, 10).split('-');
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : data;
}

function detalhesDuplicidade(descricao: string | null): Duplicidade[] {
  if (!descricao) return [];
  try {
    const dados = JSON.parse(descricao);
    return Array.isArray(dados) ? dados : [];
  } catch {
    return [];
  }
}

function DetalhesPendencia({ item }: { item: Pendencia }) {
  if (item.categoria !== 'possivel_duplicidade') {
    return item.descricao
      ? <p className="text-sm text-slate-600 whitespace-pre-wrap">{item.descricao}</p>
      : null;
  }

  const semelhantes = detalhesDuplicidade(item.descricao);
  if (!semelhantes.length) {
    return <p className="text-sm text-slate-600">Confira se já existe um cadastro para este estudante.</p>;
  }

  return (
    <div className="space-y-2">
      <div className="flex items-start gap-2 text-sm text-amber-950">
        <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
        <span>Encontramos {semelhantes.length === 1 ? 'um cadastro semelhante' : `${semelhantes.length} cadastros semelhantes`}.</span>
      </div>
      {semelhantes.map((cadastro, index) => (
        <div key={`${cadastro.nome_completo}-${index}`} className="rounded-md border border-amber-200 bg-white p-3">
          <div className="text-xs font-medium uppercase tracking-wide text-slate-500">Cadastro já existente</div>
          <div className="mt-1 font-semibold text-slate-900">{cadastro.nome_completo || 'Nome não informado'}</div>
          <div className="mt-1 text-sm text-slate-600">
            {cadastro.nome_escola || 'Escola não informada'}
            {cadastro.turma_original && ` · Turma ${cadastro.turma_original}`}
            {` · Nascimento: ${formatarData(cadastro.data_nascimento)}`}
          </div>
          {!!cadastro.motivos?.length && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {cadastro.motivos.map((motivo) => (
                <Badge key={motivo} variant="outline" className="bg-amber-50 text-amber-900 border-amber-200">
                  {motivo}
                </Badge>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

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
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ClipboardList className="h-6 w-6 text-blue-700" /> Pendências
        </h1>
        <p className="text-sm text-slate-500">Veja o que precisa ser conferido e registre a decisão tomada.</p>
      </div>

      <Card>
        <CardContent className="pt-5 grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="buscar-pendencia">Buscar</Label>
            <Input id="buscar-pendencia" placeholder="Nome do estudante, escola ou assunto" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Situação</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ativas">Pendências em aberto</SelectItem>
                <SelectItem value="aberta">Ainda não analisadas</SelectItem>
                <SelectItem value="em_analise">Em análise</SelectItem>
                <SelectItem value="devolvida_escola">Devolvidas à escola</SelectItem>
                <SelectItem value="resolvida">Resolvidas</SelectItem>
                <SelectItem value="cancelada">Canceladas</SelectItem>
                <SelectItem value="todas">Todas</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{filtradas.length} {filtradas.length === 1 ? 'pendência encontrada' : 'pendências encontradas'}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {filtradas.map((item) => (
            <div key={item.id_pendencia} className="rounded-lg border bg-white p-5 space-y-4">
              <div className="flex gap-4 justify-between flex-wrap">
                <div className="min-w-0">
                  <div className="text-xs font-medium uppercase tracking-wide text-blue-700">
                    {CATEGORIAS[item.categoria] || item.categoria}
                  </div>
                  <div className="font-semibold text-lg mt-0.5">
                    {item.categoria === 'possivel_duplicidade'
                      ? 'Verificar possível cadastro duplicado'
                      : item.titulo}
                  </div>
                  <div className="text-sm text-slate-600">
                    {item.nome_escola}{item.nome_estudante && ` · ${item.nome_estudante}`}
                  </div>
                </div>
                <div className="flex gap-2 items-start">
                  <Badge variant={item.prioridade === 'critica' || item.prioridade === 'alta' ? 'destructive' : 'secondary'}>
                    {PRIORIDADE_LABEL[item.prioridade]}
                  </Badge>
                  <Badge variant="outline">{STATUS_LABEL[item.status]}</Badge>
                </div>
              </div>

              <div className="rounded-lg bg-amber-50 border border-amber-100 p-4 space-y-3">
                <div>
                  <div className="font-medium text-sm text-slate-900">O que precisa ser feito</div>
                  <p className="text-sm text-slate-700 mt-0.5">
                    {ORIENTACOES[item.categoria] || 'Analise as informações e registre o encaminhamento ou a resolução.'}
                  </p>
                </div>
                <DetalhesPendencia item={item} />
              </div>

              {(item.prazo || item.nome_responsavel) && (
                <div className="text-xs text-slate-500 flex gap-4 flex-wrap">
                  {item.prazo && <span className="flex items-center gap-1"><Clock3 className="h-3 w-3" /> Prazo: {String(item.prazo).slice(0, 10)}</span>}
                  {item.nome_responsavel && <span>Responsável: {item.nome_responsavel}</span>}
                </div>
              )}
              {!['resolvida', 'cancelada'].includes(item.status) && (
                <div className="space-y-2">
                  <Label htmlFor={`resolucao-${item.id_pendencia}`}>
                    {item.status === 'em_analise' ? 'Conclusão da análise' : 'O que você verificou?'}
                  </Label>
                  <Textarea
                    id={`resolucao-${item.id_pendencia}`}
                    rows={3}
                    placeholder={item.categoria === 'possivel_duplicidade'
                      ? 'Ex.: confirmei que é a mesma pessoa e indiquei qual cadastro deve ser mantido.'
                      : 'Descreva a verificação ou o encaminhamento realizado.'}
                    value={resolucoes[item.id_pendencia] || ''}
                    onChange={(e) => setResolucoes((r) => ({ ...r, [item.id_pendencia]: e.target.value }))}
                  />
                  <div className="flex justify-end gap-2 flex-wrap">
                    {item.status !== 'em_analise' && (
                      <Button variant="outline" disabled={salvando === item.id_pendencia}
                        onClick={() => atualizar(item, 'em_analise')}>Iniciar análise</Button>
                    )}
                    <Button disabled={salvando === item.id_pendencia}
                      onClick={() => atualizar(item, 'resolvida')}>
                      <CheckCircle2 className="h-4 w-4 mr-2" /> Marcar como resolvida
                    </Button>
                  </div>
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
