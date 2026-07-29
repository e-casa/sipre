// src/pages/RegistroCenso.tsx — chamada nominal por escola/turma
import { useEffect, useMemo, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api, downloadArquivo } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import {
  Accessibility, AlertTriangle, ArrowLeft, ArrowRightLeft, CheckCircle2,
  FileSpreadsheet, FileText, Lock, Unlock, UserPlus,
} from 'lucide-react';
import ModalAlunoNovo from '@/components/modais/ModalAlunoNovo';
import ModalEducacaoEspecial from '@/components/modais/ModalEducacaoEspecial';
import ModalRemanejamento from '@/components/modais/ModalRemanejamento';
import ModalFinalizarEscola from '@/components/modais/ModalFinalizarEscola';
import ModalReabrir from '@/components/modais/ModalReabrir';
import ModalSituacaoFrequencia from '@/components/modais/ModalSituacaoFrequencia';
import { useAuth } from '@/hooks/useAuth';

type Estudante = {
  id_estudante: number | null;
  nome_completo: string;
  turma_original: string;
  ano_escolaridade: string | null;
  pcd_base: 'sim' | 'nao' | 'nao_informado';
  id_registro: number | null;
  situacao_censo: string | null;
  caso_conferencia: number | null;
  estudante_novo?: number | boolean;
  cadastro_status?: 'completo' | 'incompleto';
  situacao_anterior?: string | null;
  turma_anterior?: string | null;
  turma_informada_anterior?: string | null;
};

type SituacaoFrequencia = 'baixa_frequencia' | 'faltas_consecutivas' | 'nunca_frequentou' |
  'atendimento_domiciliar' | 'desistente' | 'abandono';

type Escola = { id_escola: number; nome_escola: string };
type Fechamento = {
  status: 'aberto' | 'finalizado' | 'reaberto';
  pendentes: number;
  total_base: number;
  pode_finalizar: boolean;
  pendencias_ativas?: number;
  pendencias_criticas?: number;
  cadastros_incompletos?: number;
};

const SITUACOES = [
  { v: 'presente', label: 'Presente', color: 'bg-emerald-600 text-white border-emerald-700' },
  { v: 'ausente', label: 'Ausente', color: 'bg-amber-500 text-white border-amber-600' },
  { v: 'baixa_frequencia', label: 'Baixa frequência', color: 'bg-orange-500 text-white border-orange-600' },
  { v: 'faltas_consecutivas', label: 'Faltas consecutivas', color: 'bg-orange-700 text-white border-orange-800' },
  { v: 'nunca_frequentou', label: 'Nunca frequentou', color: 'bg-rose-600 text-white border-rose-700' },
  { v: 'atendimento_domiciliar', label: 'Atend. domiciliar', color: 'bg-cyan-700 text-white border-cyan-800' },
  { v: 'desistente', label: 'Desistência', color: 'bg-slate-600 text-white border-slate-700' },
  { v: 'abandono', label: 'Abandono', color: 'bg-rose-800 text-white border-rose-900' },
];

const SITUACOES_COM_DETALHES = new Set<SituacaoFrequencia>([
  'baixa_frequencia', 'faltas_consecutivas', 'nunca_frequentou',
  'atendimento_domiciliar', 'desistente', 'abandono',
]);

const SITUACAO_LABEL: Record<string, string> = {
  presente: 'Presente',
  ausente: 'Ausente',
  baixa_frequencia: 'Baixa frequência',
  faltas_consecutivas: 'Faltas consecutivas',
  falta_muito: 'Frequência irregular',
  nunca_frequentou: 'Nunca frequentou',
  atendimento_domiciliar: 'Atendimento domiciliar',
  desistente: 'Desistência',
  abandono: 'Abandono',
  remanejado_turma: 'Remanejado',
  transferido_escola: 'Transferido',
  transferido_rede: 'Transferido para outra rede',
  transferencia_pendente: 'Transferência pendente',
};

export default function RegistroCenso() {
  const { usuario } = useAuth();
  const { id_escola } = useParams<{ id_escola: string }>();
  const idEscolaNum = Number(id_escola);

  const [escola, setEscola] = useState<Escola | null>(null);
  const [fechamento, setFechamento] = useState<Fechamento | null>(null);
  const [turmas, setTurmas] = useState<Array<{ turma: string; total_base: number; total_registrados: number }>>([]);
  const [turmaSel, setTurmaSel] = useState<string>('');
  const [busca, setBusca] = useState('');
  const [estudantes, setEstudantes] = useState<Estudante[]>([]);

  // estados de modais
  const [modalNovo, setModalNovo] = useState(false);
  const [modalFinalizar, setModalFinalizar] = useState(false);
  const [modalReabrir, setModalReabrir] = useState(false);
  const [modalFrequencia, setModalFrequencia] = useState<{ estudante: Estudante; situacao: SituacaoFrequencia } | null>(null);
  const [modalRemanej, setModalRemanej] = useState<Estudante | null>(null);
  const [modalEducacaoEspecial, setModalEducacaoEspecial] = useState<Estudante | null>(null);

  async function carregarTudo() {
    const [esc, fec, ts] = await Promise.all([
      api<Escola[]>('/api/escolas'),
      api<Fechamento>(`/api/fechamento/${id_escola}`),
      api<typeof turmas>(`/api/escolas/${id_escola}/turmas`),
    ]);
    setEscola(esc.find(e => e.id_escola === idEscolaNum) || null);
    setFechamento(fec);
    setTurmas(ts);
  }

  useEffect(() => { carregarTudo(); }, [id_escola]);

  async function carregarEstudantes() {
    if (!turmaSel) { setEstudantes([]); return; }
    const r = await api<{ dados: Estudante[] }>('/api/estudantes', {
      query: { id_escola, turma: turmaSel, busca, limite: 200 },
    });
    setEstudantes(r.dados);
  }
  useEffect(() => { carregarEstudantes(); }, [turmaSel, busca]);

  const finalizada = fechamento?.status === 'finalizado';

  async function clicarSituacao(e: Estudante, sit: string) {
    if (finalizada) {
      toast.error('Escola finalizada — bloqueada para edição');
      return;
    }
    if (!e.id_estudante) {
      toast.info('O aluno novo já foi registrado pelo formulário de inclusão. Ajustes ficam na fila de pendências.');
      return;
    }
    if (SITUACOES_COM_DETALHES.has(sit as SituacaoFrequencia)) {
      return setModalFrequencia({ estudante: e, situacao: sit as SituacaoFrequencia });
    }

    try {
      await api('/api/censo', {
        method: 'POST',
        body: { id_estudante: e.id_estudante, situacao_censo: sit },
      });
      await Promise.all([carregarEstudantes(), recarregarFechamento()]);
    } catch (err: any) {
      toast.error(err.message);
    }
  }

  async function recarregarFechamento() {
    const fec = await api<Fechamento>(`/api/fechamento/${id_escola}`);
    setFechamento(fec);
  }

  const totalRegistrados = useMemo(
    () => estudantes.filter(e => e.situacao_censo).length,
    [estudantes]
  );

  return (
    <div className="p-6 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <Link to="/escolas" className="text-sm text-slate-500 hover:underline flex items-center gap-1">
            <ArrowLeft className="w-3 h-3" /> Voltar
          </Link>
          <h1 className="text-2xl font-bold mt-1">{escola?.nome_escola || '...'}</h1>
          {fechamento && (
            <p className="text-sm text-slate-500">
              {fechamento.total_base - fechamento.pendentes}/{fechamento.total_base} estudantes registrados
              {fechamento.pendentes > 0 && ` · ${fechamento.pendentes} pendentes`}
              {!!fechamento.pendencias_ativas && ` · ${fechamento.pendencias_ativas} acompanhamentos abertos`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() =>
            downloadArquivo('/api/relatorios/excel', `escola_${id_escola}.xlsx`, { id_escola })
          }>
            <FileSpreadsheet className="w-4 h-4 mr-2" /> Excel
          </Button>
          <Button variant="outline" onClick={() =>
            downloadArquivo(`/api/relatorios/pdf/${id_escola}`, `escola_${id_escola}.pdf`, { tipo: 'todos' })
          }>
            <FileText className="w-4 h-4 mr-2" /> PDF
          </Button>
          {!finalizada && (
            <Button onClick={() => setModalNovo(true)}>
              <UserPlus className="w-4 h-4 mr-2" /> Aluno novo
            </Button>
          )}
          {!finalizada && fechamento?.pode_finalizar && (
            <Button variant="default" className="bg-emerald-600 hover:bg-emerald-700"
              onClick={() => setModalFinalizar(true)}>
              <CheckCircle2 className="w-4 h-4 mr-2" /> Finalizar escola
            </Button>
          )}
          {finalizada && (
            <>
              <Badge variant="default" className="bg-emerald-600 text-white px-3 py-1.5">
                <Lock className="w-3 h-3 mr-1" /> Finalizada
              </Badge>
              {usuario?.perfil === 'admin' && (
                <Button variant="outline" onClick={() => setModalReabrir(true)}>
                  <Unlock className="w-4 h-4 mr-2" /> Reabrir
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Filtros */}
      <Card>
        <CardContent className="pt-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Select value={turmaSel} onValueChange={setTurmaSel}>
              <SelectTrigger><SelectValue placeholder="Selecione uma turma" /></SelectTrigger>
              <SelectContent>
                {turmas.map(t => (
                  <SelectItem key={t.turma} value={t.turma}>
                    {t.turma} — {t.total_registrados}/{t.total_base}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              placeholder="Buscar por nome…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <div className="text-sm text-slate-500 flex items-center">
              {turmaSel && `${totalRegistrados}/${estudantes.length} marcados nesta turma`}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Lista */}
      <Card>
        <CardHeader><CardTitle>Estudantes</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2">
            {estudantes.map(e => (
              <div key={e.id_estudante ?? `novo-${e.id_registro}`}
                className="flex items-center gap-3 p-3 border rounded-md flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <div className="font-medium">{e.nome_completo}</div>
                  <div className="text-xs text-slate-500">
                    {e.turma_original}
                    {e.pcd_base === 'sim' && ' · PcD'}
                    {!!e.estudante_novo && ' · aluno incluído durante a coleta'}
                  </div>
                  {e.situacao_anterior && (
                    <div className="mt-1 text-xs text-blue-800 bg-blue-50 border border-blue-100 rounded px-2 py-1 inline-flex">
                      Rodada anterior: {SITUACAO_LABEL[e.situacao_anterior] || e.situacao_anterior}
                      {' · '}turma {e.turma_informada_anterior || e.turma_anterior || e.turma_original}
                    </div>
                  )}
                  {!!e.estudante_novo && <Badge variant="secondary" className="mt-1">Cadastro {e.cadastro_status || 'novo'}</Badge>}
                </div>

                {!e.estudante_novo && (
                  <div className="flex flex-wrap gap-1">
                    {SITUACOES.map(s => (
                      <button
                        key={s.v}
                        disabled={finalizada}
                        onClick={() => clicarSituacao(e, s.v)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-all ${
                          e.situacao_censo === s.v
                            ? s.color
                            : 'bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-50'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                    <Button size="sm" variant="outline" disabled={finalizada} onClick={() => setModalRemanej(e)}>
                      <ArrowRightLeft className="w-3 h-3 mr-1" /> Movimentar
                    </Button>
                    <Button size="sm" variant="outline" disabled={finalizada} onClick={() => {
                      if (!e.id_registro) return toast.info('Defina primeiro a situação do estudante.');
                      setModalEducacaoEspecial(e);
                    }}>
                      <Accessibility className="w-3 h-3 mr-1" /> Educação Especial
                    </Button>
                  </div>
                )}

                {!!e.caso_conferencia && (
                  <Badge variant="destructive" className="gap-1">
                    <AlertTriangle className="w-3 h-3" /> conferência
                  </Badge>
                )}
              </div>
            ))}
            {estudantes.length === 0 && (
              <p className="text-sm text-slate-500 py-8 text-center">
                {turmaSel ? 'Nenhum estudante encontrado' : 'Selecione uma turma para começar'}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Modais */}
      <ModalAlunoNovo
        open={modalNovo}
        onOpenChange={setModalNovo}
        idEscola={idEscolaNum}
        turmaSugerida={turmaSel}
        onSalvo={() => { carregarEstudantes(); recarregarFechamento(); }}
      />
      <ModalFinalizarEscola
        open={modalFinalizar}
        onOpenChange={setModalFinalizar}
        idEscola={idEscolaNum}
        nomeEscola={escola?.nome_escola || ''}
        onFinalizado={() => { carregarTudo(); }}
      />
      {modalFrequencia && modalFrequencia.estudante.id_estudante && (
        <ModalSituacaoFrequencia
          open={!!modalFrequencia}
          onOpenChange={(v) => !v && setModalFrequencia(null)}
          idEstudante={modalFrequencia.estudante.id_estudante}
          nomeEstudante={modalFrequencia.estudante.nome_completo}
          situacao={modalFrequencia.situacao}
          onSalvo={() => { carregarEstudantes(); recarregarFechamento(); setModalFrequencia(null); }}
        />
      )}
      {modalRemanej && modalRemanej.id_estudante && (
        <ModalRemanejamento
          open={!!modalRemanej}
          onOpenChange={(v) => !v && setModalRemanej(null)}
          idEstudante={modalRemanej.id_estudante}
          idEscola={idEscolaNum}
          nomeEstudante={modalRemanej.nome_completo}
          turmaAtual={modalRemanej.turma_original}
          onSalvo={() => { carregarEstudantes(); recarregarFechamento(); setModalRemanej(null); }}
        />
      )}
      {modalEducacaoEspecial && modalEducacaoEspecial.id_estudante && (
        <ModalEducacaoEspecial
          open={!!modalEducacaoEspecial}
          onOpenChange={(v) => !v && setModalEducacaoEspecial(null)}
          idEstudante={modalEducacaoEspecial.id_estudante}
          nomeEstudante={modalEducacaoEspecial.nome_completo}
          onSalvo={() => { carregarEstudantes(); setModalEducacaoEspecial(null); }}
        />
      )}
      <ModalReabrir
        open={modalReabrir}
        onOpenChange={setModalReabrir}
        idEscola={idEscolaNum}
        nomeEscola={escola?.nome_escola || ''}
        onReaberto={carregarTudo}
      />
    </div>
  );
}
