import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

type Situacao = 'baixa_frequencia' | 'faltas_consecutivas' | 'nunca_frequentou' |
  'atendimento_domiciliar' | 'desistente' | 'abandono';

const DEFINICOES: Record<Situacao, { titulo: string; ajuda: string }> = {
  baixa_frequencia: {
    titulo: 'Baixa frequência',
    ajuda: 'Use quando há frequência abaixo do esperado, sem concluir automaticamente abandono ou desistência.',
  },
  faltas_consecutivas: {
    titulo: 'Faltas consecutivas',
    ajuda: 'Registre a sequência de ausências e a providência adotada. Faltas consecutivas, isoladamente, não são abandono.',
  },
  nunca_frequentou: {
    titulo: 'Nunca frequentou',
    ajuda: 'Use quando a unidade confirma que o estudante matriculado ainda não iniciou a frequência.',
  },
  atendimento_domiciliar: {
    titulo: 'Atendimento domiciliar',
    ajuda: 'Situação própria para estudante acompanhado fora da unidade, sem exigir informação médica detalhada.',
  },
  desistente: {
    titulo: 'Desistência',
    ajuda: 'Registre somente conforme o procedimento institucional e encaminhe para conferência quando houver dúvida.',
  },
  abandono: {
    titulo: 'Abandono',
    ajuda: 'Use somente após confirmação da direção ou do setor responsável e com as providências documentadas.',
  },
};

export default function ModalSituacaoFrequencia({
  open, onOpenChange, idEstudante, nomeEstudante, situacao, onSalvo,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  idEstudante: number;
  nomeEstudante: string;
  situacao: Situacao;
  onSalvo: () => void;
}) {
  const [qtdFaltas, setQtdFaltas] = useState('');
  const [periodo, setPeriodo] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [documento, setDocumento] = useState<'sim' | 'nao' | 'nao_informado'>('nao_informado');
  const [conferencia, setConferencia] = useState(true);
  const [validadoDirecao, setValidadoDirecao] = useState(false);
  const [inicioDomiciliar, setInicioDomiciliar] = useState('');
  const [motivoDomiciliar, setMotivoDomiciliar] = useState('');
  const [responsavelDomiciliar, setResponsavelDomiciliar] = useState('');
  const [salvando, setSalvando] = useState(false);

  const draftKey = `sipre_frequencia_${idEstudante}_${situacao}`;

  useEffect(() => {
    if (!open) return;
    const salvo = localStorage.getItem(draftKey);
    if (salvo) {
      try {
        const d = JSON.parse(salvo);
        setQtdFaltas(d.qtdFaltas || ''); setPeriodo(d.periodo || '');
        setJustificativa(d.justificativa || ''); setDocumento(d.documento || 'nao_informado');
        setConferencia(d.conferencia ?? true); setValidadoDirecao(d.validadoDirecao ?? false);
        setInicioDomiciliar(d.inicioDomiciliar || ''); setMotivoDomiciliar(d.motivoDomiciliar || '');
        setResponsavelDomiciliar(d.responsavelDomiciliar || '');
      } catch { localStorage.removeItem(draftKey); }
    } else {
      setQtdFaltas(''); setPeriodo(''); setJustificativa(''); setDocumento('nao_informado');
      setConferencia(true); setValidadoDirecao(false); setInicioDomiciliar('');
      setMotivoDomiciliar(''); setResponsavelDomiciliar('');
    }
  }, [open, draftKey]);

  useEffect(() => {
    if (!open) return;
    localStorage.setItem(draftKey, JSON.stringify({
      qtdFaltas, periodo, justificativa, documento, conferencia, validadoDirecao,
      inicioDomiciliar, motivoDomiciliar, responsavelDomiciliar,
    }));
  }, [open, draftKey, qtdFaltas, periodo, justificativa, documento, conferencia, validadoDirecao, inicioDomiciliar, motivoDomiciliar, responsavelDomiciliar]);

  async function salvar() {
    if (situacao !== 'atendimento_domiciliar' && !justificativa.trim()) {
      toast.error('Informe a situação encontrada ou a justificativa'); return;
    }
    if (situacao === 'abandono' && !validadoDirecao) {
      toast.error('Abandono exige validação da direção ou do setor responsável'); return;
    }
    if (situacao === 'atendimento_domiciliar' && !inicioDomiciliar) {
      toast.error('Informe a data de início do atendimento domiciliar'); return;
    }
    setSalvando(true);
    try {
      await api('/api/censo', {
        method: 'POST',
        body: {
          id_estudante: idEstudante,
          situacao_censo: situacao,
          qtd_faltas_periodo: qtdFaltas ? Number(qtdFaltas) : null,
          faltas_consecutivas: situacao === 'faltas_consecutivas',
          motivo_falta: justificativa || null,
          periodo_ausencia: periodo || null,
          documento_comprobatorio: documento,
          necessita_conferencia_escola: conferencia,
          validado_direcao: validadoDirecao,
          atendimento_domiciliar_inicio: inicioDomiciliar || null,
          atendimento_domiciliar_motivo: motivoDomiciliar || null,
          atendimento_domiciliar_responsavel: responsavelDomiciliar || null,
        },
      });
      localStorage.removeItem(draftKey);
      toast.success(`${DEFINICOES[situacao].titulo} registrado`);
      onOpenChange(false);
      onSalvo();
    } catch (error: any) {
      toast.error(!navigator.onLine ? 'Sem conexão. Os dados permanecem salvos neste dispositivo.' : error.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{DEFINICOES[situacao].titulo}</DialogTitle>
          <DialogDescription><strong>{nomeEstudante}</strong> — {DEFINICOES[situacao].ajuda}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {situacao !== 'atendimento_domiciliar' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="qtd-faltas">Quantidade aproximada de faltas</Label>
                  <Input id="qtd-faltas" type="number" min="0" value={qtdFaltas} onChange={(e) => setQtdFaltas(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="periodo-ausencia">Período de ausência</Label>
                  <Input id="periodo-ausencia" placeholder="Ex.: março a abril" value={periodo} onChange={(e) => setPeriodo(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="justificativa-freq">Situação encontrada / justificativa *</Label>
                <Textarea id="justificativa-freq" rows={3} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label>Documento comprobatório apresentado?</Label>
                <Select value={documento} onValueChange={(v: any) => setDocumento(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nao_informado">Não informado</SelectItem>
                    <SelectItem value="sim">Sim</SelectItem>
                    <SelectItem value="nao">Não</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          {situacao === 'atendimento_domiciliar' && (
            <div className="space-y-3">
              <div className="space-y-1"><Label htmlFor="inicio-dom">Data de início *</Label><Input id="inicio-dom" type="date" value={inicioDomiciliar} onChange={(e) => setInicioDomiciliar(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="motivo-dom">Motivo geral</Label><Input id="motivo-dom" value={motivoDomiciliar} onChange={(e) => setMotivoDomiciliar(e.target.value)} /></div>
              <div className="space-y-1"><Label htmlFor="resp-dom">Responsável pelo acompanhamento escolar</Label><Input id="resp-dom" value={responsavelDomiciliar} onChange={(e) => setResponsavelDomiciliar(e.target.value)} /></div>
            </div>
          )}

          <label className="flex items-center gap-2 text-sm"><Checkbox checked={conferencia} onCheckedChange={(v) => setConferencia(!!v)} /> Necessita conferência da escola</label>
          {situacao === 'abandono' && (
            <label className="flex items-start gap-2 rounded border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
              <Checkbox checked={validadoDirecao} onCheckedChange={(v) => setValidadoDirecao(!!v)} />
              Confirmo que a direção ou o setor responsável validou esta classificação.
            </label>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : navigator.onLine ? 'Salvar situação' : 'Tentar novamente'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
