import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ArrowRight, CalendarDays, FileSpreadsheet, GitCompareArrows, Plus } from 'lucide-react';
import { toast } from 'sonner';

type Rodada = {
  id_rodada: number;
  nome: string;
  data_referencia: string;
  status: 'ativa' | 'encerrada';
  observacoes: string | null;
  total: number;
  total_base: number;
  arquivo_base: string | null;
  base_importada_em: string | null;
  total_duplicidades: number;
  total_erros_base: number;
};

type RegistroComparado = {
  nome_completo: string;
  nome_escola: string;
  turma_original: string | null;
  turma_informada_censo: string | null;
  situacao_censo: string | null;
  ano_escolaridade: string | null;
  pcd_censo: string | null;
  id_inep: string | null;
};

type Comparacao = {
  resumo: {
    total_anterior: number;
    total_atual: number;
    alterados: number;
    novos: number;
    nao_localizados: number;
    sem_alteracao: number;
    mudaram_escola: number;
    mudaram_turma: number;
    mudaram_ano: number;
    mudaram_pcd: number;
  };
  qualidade: Record<string, Record<string, number>>;
  por_escola: Array<{ nome_escola: string; total_anterior: number; total_atual: number; novos: number; nao_localizados: number; saldo: number }>;
  itens: Array<{
    tipo: 'alterados' | 'novos' | 'nao_localizados' | 'sem_alteracao';
    alteracoes: string[];
    anterior: RegistroComparado | null;
    atual: RegistroComparado | null;
  }>;
};

function dataBR(data: string) {
  const [ano, mes, dia] = String(data).slice(0, 10).split('-');
  return `${dia}/${mes}/${ano}`;
}

function turma(registro: RegistroComparado | null) {
  return registro?.turma_informada_censo || registro?.turma_original || 'Sem turma';
}

export default function Rodadas() {
  const [rodadas, setRodadas] = useState<Rodada[]>([]);
  const [anterior, setAnterior] = useState('');
  const [atual, setAtual] = useState('');
  const [tipo, setTipo] = useState<'todos' | 'alterados' | 'novos' | 'nao_localizados' | 'sem_alteracao'>('todos');
  const [busca, setBusca] = useState('');
  const [comparacao, setComparacao] = useState<Comparacao | null>(null);
  const [modal, setModal] = useState(false);
  const [nome, setNome] = useState('3ª rodada presencial');
  const [dataReferencia, setDataReferencia] = useState(new Date().toISOString().slice(0, 10));
  const [observacoes, setObservacoes] = useState('');
  const [confirmado, setConfirmado] = useState(false);
  const [salvando, setSalvando] = useState(false);

  async function carregarRodadas() {
    const dados = await api<Rodada[]>('/api/rodadas');
    setRodadas(dados);
    const ativa = dados.find((rodada) => rodada.status === 'ativa');
    const encerrada = dados.find((rodada) => rodada.status === 'encerrada');
    if (ativa) setAtual(String(ativa.id_rodada));
    if (encerrada) setAnterior(String(encerrada.id_rodada));
  }

  useEffect(() => {
    carregarRodadas().catch((error) => toast.error(error.message));
  }, []);

  useEffect(() => {
    if (!anterior || !atual || anterior === atual) {
      setComparacao(null);
      return;
    }
    api<Comparacao>('/api/rodadas/comparar', {
      query: { anterior, atual, tipo, busca: busca || undefined },
    }).then(setComparacao).catch((error) => toast.error(error.message));
  }, [anterior, atual, tipo, busca]);

  const rodadaAtiva = useMemo(() => rodadas.find((rodada) => rodada.status === 'ativa'), [rodadas]);

  function abrirNovaRodada() {
    const numero = rodadas.length + 1;
    setNome(`${numero}ª rodada presencial`);
    setModal(true);
  }

  async function iniciarRodada() {
    if (!confirmado) {
      toast.error('Confirme que a rodada atual pode ser arquivada');
      return;
    }
    setSalvando(true);
    try {
      const resultado = await api<{ registros_arquivados: number }>('/api/rodadas', {
        method: 'POST',
        body: {
          nome,
          data_referencia: dataReferencia,
          observacoes: observacoes || null,
          confirmar_encerramento: true,
        },
      });
      toast.success(`${resultado.registros_arquivados} registros preservados. Nova rodada iniciada.`);
      setModal(false);
      setConfirmado(false);
      await carregarRodadas();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="p-6 space-y-5 max-w-6xl mx-auto">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <CalendarDays className="h-6 w-6 text-blue-700" /> Rodadas do censo
          </h1>
          <p className="text-sm text-slate-500">Preserve cada coleta presencial e compare a evolução entre duas datas.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button asChild variant="outline"><Link to="/importar"><FileSpreadsheet className="h-4 w-4 mr-2" /> Importar base</Link></Button>
          <Button onClick={abrirNovaRodada}><Plus className="h-4 w-4 mr-2" /> Iniciar nova rodada</Button>
        </div>
      </div>

      {rodadaAtiva && (
        <Card className="border-blue-200 bg-blue-50">
          <CardContent className="pt-5 flex items-center justify-between gap-4 flex-wrap">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-blue-700">Rodada em andamento</div>
              <div className="text-lg font-semibold">{rodadaAtiva.nome}</div>
              <div className="text-sm text-slate-600">Referência: {dataBR(rodadaAtiva.data_referencia)} · {Number(rodadaAtiva.total_base || 0).toLocaleString('pt-BR')} estudantes na base · {rodadaAtiva.total} registros realizados</div>
              {rodadaAtiva.arquivo_base && <div className="text-xs text-blue-700 mt-1">Arquivo: {rodadaAtiva.arquivo_base}</div>}
            </div>
            <Badge className="bg-blue-700 text-white">Ativa</Badge>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><GitCompareArrows className="h-5 w-5" /> Comparar duas rodadas</CardTitle></CardHeader>
        <CardContent className="space-y-5">
          {rodadas.length < 2 ? (
            <div className="rounded-lg border border-dashed p-8 text-center text-sm text-slate-500">
              A comparação ficará disponível depois que a próxima rodada for iniciada. A coleta atual será preservada automaticamente.
            </div>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] items-end">
                <div className="space-y-1.5">
                  <Label>Rodada anterior</Label>
                  <Select value={anterior} onValueChange={setAnterior}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>{rodadas.map((r) => <SelectItem key={r.id_rodada} value={String(r.id_rodada)}>{r.nome}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <ArrowRight className="h-5 w-5 text-slate-400 mb-2 hidden md:block" />
                <div className="space-y-1.5">
                  <Label>Rodada atual</Label>
                  <Select value={atual} onValueChange={setAtual}>
                    <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                    <SelectContent>{rodadas.map((r) => <SelectItem key={r.id_rodada} value={String(r.id_rodada)}>{r.nome}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>

              {comparacao && (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <Metric value={comparacao.resumo.total_anterior} label="estudantes na base anterior" />
                    <Metric value={comparacao.resumo.total_atual} label="estudantes na base atual" tone="blue" />
                    <Metric value={comparacao.resumo.novos} label="entraram na base" tone="green" />
                    <Metric value={comparacao.resumo.nao_localizados} label="não estão na nova base" tone="red" />
                    <Metric value={comparacao.resumo.mudaram_escola} label="mudaram de escola" tone="amber" />
                    <Metric value={comparacao.resumo.mudaram_turma} label="mudaram de turma" />
                    <Metric value={comparacao.resumo.mudaram_pcd} label="mudança em PcD" />
                    <Metric value={comparacao.resumo.sem_alteracao} label="sem alteração cadastral" />
                  </div>

                  {(Number(comparacao.qualidade[atual]?.duplicidade || 0) > 0 || Number(comparacao.qualidade[atual]?.erro || 0) > 0) && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      Qualidade da base atual: {Number(comparacao.qualidade[atual]?.duplicidade || 0)} duplicidade(s) e {Number(comparacao.qualidade[atual]?.erro || 0)} erro(s) preservados para conferência.
                    </div>
                  )}

                  <div className="grid gap-3 md:grid-cols-2">
                    <Input placeholder="Buscar estudante" value={busca} onChange={(e) => setBusca(e.target.value)} />
                    <Select value={tipo} onValueChange={(v: typeof tipo) => setTipo(v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="todos">Todos os registros</SelectItem>
                        <SelectItem value="alterados">Somente quem mudou</SelectItem>
                        <SelectItem value="novos">Novos na rodada atual</SelectItem>
                        <SelectItem value="nao_localizados">Não localizados na atual</SelectItem>
                        <SelectItem value="sem_alteracao">Sem alteração</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    {comparacao.itens.map((item, indice) => {
                      const registro = item.atual || item.anterior;
                      return (
                        <div key={`${registro?.nome_completo}-${indice}`} className="rounded-lg border p-4">
                          <div className="flex justify-between gap-3 flex-wrap">
                            <div>
                              <div className="font-semibold">{registro?.nome_completo}</div>
                              <div className="text-sm text-slate-500">{registro?.nome_escola}</div>
                            </div>
                            <div className="flex gap-1 flex-wrap">{item.alteracoes.map((a) => <Badge key={a} variant="secondary">{a}</Badge>)}</div>
                          </div>
                          {item.anterior && item.atual && (
                            <div className="mt-3 grid gap-3 md:grid-cols-[1fr_auto_1fr] text-sm">
                              <BaseResumo titulo="Antes" registro={item.anterior} />
                              <ArrowRight className="h-4 w-4 self-center text-slate-400 hidden md:block" />
                              <BaseResumo titulo="Agora" registro={item.atual} atual />
                            </div>
                          )}
                          {item.anterior && !item.atual && (
                            <div className="mt-3 rounded bg-slate-50 p-3 text-sm">
                              <div className="text-xs font-medium text-slate-500">Dados da rodada anterior</div>
                              <div>{item.anterior.nome_escola}</div>
                              <div>Turma {turma(item.anterior)}</div>
                              <div>{item.anterior.ano_escolaridade || 'Ano não informado'} · PcD: {item.anterior.pcd_censo === 'sim' ? 'Sim' : item.anterior.pcd_censo === 'nao' ? 'Não' : 'Não informado'}</div>
                            </div>
                          )}
                          {!item.anterior && item.atual && (
                            <div className="mt-3 rounded bg-emerald-50 p-3 text-sm">
                              <div className="text-xs font-medium text-emerald-700">Novo na rodada atual</div>
                              <div>{item.atual.nome_escola}</div>
                              <div>Turma {turma(item.atual)}</div>
                              <div>{item.atual.ano_escolaridade || 'Ano não informado'} · PcD: {item.atual.pcd_censo === 'sim' ? 'Sim' : item.atual.pcd_censo === 'nao' ? 'Não' : 'Não informado'}</div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {!comparacao.itens.length && <p className="py-8 text-center text-sm text-slate-500">Nenhum estudante neste filtro.</p>}
                  </div>

                  <div className="rounded-lg border overflow-hidden">
                    <div className="bg-slate-50 px-4 py-3 font-medium">Variação por escola</div>
                    <div className="max-h-80 overflow-auto">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-white"><tr className="border-b"><th className="p-2 text-left">Escola</th><th className="p-2 text-right">Antes</th><th className="p-2 text-right">Agora</th><th className="p-2 text-right">Saldo</th></tr></thead>
                        <tbody>{comparacao.por_escola.map((escola) => (
                          <tr key={escola.nome_escola} className="border-b last:border-0"><td className="p-2">{escola.nome_escola}</td><td className="p-2 text-right">{escola.total_anterior}</td><td className="p-2 text-right">{escola.total_atual}</td><td className={`p-2 text-right font-medium ${escola.saldo > 0 ? 'text-emerald-700' : escola.saldo < 0 ? 'text-rose-700' : ''}`}>{escola.saldo > 0 ? '+' : ''}{escola.saldo}</td></tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={modal} onOpenChange={setModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Iniciar nova rodada</DialogTitle>
            <DialogDescription>
              A coleta atual será arquivada para comparação. As marcações, fechamentos e pendências operacionais serão reiniciados.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label htmlFor="nome-rodada">Nome da rodada</Label><Input id="nome-rodada" value={nome} onChange={(e) => setNome(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="data-rodada">Data de referência</Label><Input id="data-rodada" type="date" value={dataReferencia} onChange={(e) => setDataReferencia(e.target.value)} /></div>
            <div className="space-y-1"><Label htmlFor="obs-rodada">Observações</Label><Textarea id="obs-rodada" rows={3} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} /></div>
            <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm">
              <Checkbox checked={confirmado} onCheckedChange={(v) => setConfirmado(!!v)} />
              Confirmo que a rodada atual pode ser encerrada e preservada como histórico.
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setModal(false)}>Cancelar</Button>
            <Button onClick={iniciarRodada} disabled={salvando}>{salvando ? 'Preparando…' : 'Arquivar e iniciar nova rodada'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Metric({ value, label, tone = 'slate' }: { value: number; label: string; tone?: 'slate' | 'blue' | 'green' | 'amber' | 'red' }) {
  const color = { slate: 'text-slate-900', blue: 'text-blue-700', green: 'text-emerald-700', amber: 'text-amber-700', red: 'text-rose-700' }[tone];
  return <div className="rounded-lg border bg-white p-3"><div className={`text-2xl font-bold ${color}`}>{Number(value).toLocaleString('pt-BR')}</div><div className="text-xs text-slate-500">{label}</div></div>;
}

function BaseResumo({ titulo, registro, atual = false }: { titulo: string; registro: RegistroComparado; atual?: boolean }) {
  const pcd = registro.pcd_censo === 'sim' ? 'Sim' : registro.pcd_censo === 'nao' ? 'Não' : 'Não informado';
  return (
    <div className={`rounded p-3 ${atual ? 'bg-blue-50' : 'bg-slate-50'}`}>
      <div className={`text-xs ${atual ? 'text-blue-700' : 'text-slate-500'}`}>{titulo}</div>
      <div>{registro.nome_escola}</div>
      <div>{registro.ano_escolaridade || 'Ano não informado'} · Turma {turma(registro)}</div>
      <div>PcD: {pcd}</div>
    </div>
  );
}
