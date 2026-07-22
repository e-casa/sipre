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
  AlertTriangle, UserPlus, FileSpreadsheet, FileText, ArrowLeft, CheckCircle2, Lock,
} from 'lucide-react';
import ModalAlunoNovo from '@/components/modais/ModalAlunoNovo';
import ModalFaltaMuito from '@/components/modais/ModalFaltaMuito';
import ModalRemanejamento from '@/components/modais/ModalRemanejamento';
import ModalFinalizarEscola from '@/components/modais/ModalFinalizarEscola';

type Estudante = {
  id_estudante: number;
  nome_completo: string;
  turma_original: string;
  ano_escolaridade: string | null;
  pcd_base: 'sim' | 'nao' | 'nao_informado';
  id_registro: number | null;
  situacao_censo: string | null;
  caso_conferencia: number | null;
};

type Escola = { id_escola: number; nome_escola: string };
type Fechamento = {
  status: 'aberto' | 'finalizado' | 'reaberto';
  pendentes: number;
  total_base: number;
  pode_finalizar: boolean;
};

const SITUACOES = [
  { v: 'presente', label: 'Presente', color: 'bg-emerald-600 text-white border-emerald-700' },
  { v: 'ausente', label: 'Ausente', color: 'bg-amber-500 text-white border-amber-600' },
  { v: 'falta_muito', label: 'Falta muito', color: 'bg-orange-600 text-white border-orange-700' },
  { v: 'nunca_frequentou', label: 'Nunca freq.', color: 'bg-rose-600 text-white border-rose-700' },
  { v: 'remanejado_turma', label: 'Remanejado', color: 'bg-indigo-600 text-white border-indigo-700' },
  { v: 'transferido_escola', label: 'Transferido', color: 'bg-slate-600 text-white border-slate-700' },
];

export default function RegistroCenso() {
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
  const [modalFalta, setModalFalta] = useState<Estudante | null>(null);
  const [modalRemanej, setModalRemanej] = useState<Estudante | null>(null);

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
    // Situações com modal próprio
    if (sit === 'falta_muito') return setModalFalta(e);
    if (sit === 'remanejado_turma') return setModalRemanej(e);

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
            <Badge variant="default" className="bg-emerald-600 text-white px-3 py-1.5">
              <Lock className="w-3 h-3 mr-1" /> Finalizada
            </Badge>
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
              <div key={e.id_estudante}
                className="flex items-center gap-3 p-3 border rounded-md flex-wrap">
                <div className="flex-1 min-w-[200px]">
                  <div className="font-medium">{e.nome_completo}</div>
                  <div className="text-xs text-slate-500">
                    {e.turma_original}
                    {e.pcd_base === 'sim' && ' · PcD'}
                  </div>
                </div>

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
                </div>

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
      {modalFalta && (
        <ModalFaltaMuito
          open={!!modalFalta}
          onOpenChange={(v) => !v && setModalFalta(null)}
          idEstudante={modalFalta.id_estudante}
          nomeEstudante={modalFalta.nome_completo}
          onSalvo={() => { carregarEstudantes(); recarregarFechamento(); setModalFalta(null); }}
        />
      )}
      {modalRemanej && (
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
    </div>
  );
}
