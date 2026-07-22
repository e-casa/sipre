// src/components/modais/ModalRemanejamento.tsx
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';

type Turma = { turma: string; total_base: number };
type Escola = { id_escola: number; nome_escola: string };
type TipoMovimentacao = 'remanejamento' | 'transferencia_rede' | 'transferencia_externa' | 'transferencia_pendente';

export default function ModalRemanejamento({
  open, onOpenChange, idEstudante, idEscola, nomeEstudante, turmaAtual, onSalvo,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  idEstudante: number;
  idEscola: number;
  nomeEstudante: string;
  turmaAtual: string;
  onSalvo: () => void;
}) {
  const [turmaNova, setTurmaNova] = useState('');
  const [turmaCustom, setTurmaCustom] = useState('');
  const [usaCustom, setUsaCustom] = useState(false);
  const [tipo, setTipo] = useState<TipoMovimentacao>('remanejamento');
  const [idEscolaDestino, setIdEscolaDestino] = useState('');
  const [turnoOrigem, setTurnoOrigem] = useState('');
  const [turnoDestino, setTurnoDestino] = useState('');
  const [dataMovimentacao, setDataMovimentacao] = useState('');
  const [motivo, setMotivo] = useState('');
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [escolas, setEscolas] = useState<Escola[]>([]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (open) {
      Promise.all([
        api<Turma[]>(`/api/escolas/${idEscola}/turmas`),
        api<Escola[]>('/api/escolas'),
      ]).then(([listaTurmas, listaEscolas]) => {
        setTurmas(listaTurmas);
        setEscolas(listaEscolas);
      });
      setTipo('remanejamento'); setIdEscolaDestino('');
      setTurmaNova(''); setTurmaCustom(''); setUsaCustom(false);
      setTurnoOrigem(''); setTurnoDestino('');
      setDataMovimentacao(new Date().toISOString().slice(0, 10)); setMotivo('');
    }
  }, [open, idEscola]);

  useEffect(() => {
    if (!open) return;
    setTurmaNova('');
    setTurmaCustom('');
    if (tipo === 'remanejamento') {
      setUsaCustom(false);
      api<Turma[]>(`/api/escolas/${idEscola}/turmas`).then(setTurmas).catch(() => setTurmas([]));
      return;
    }
    if (tipo === 'transferencia_rede' && idEscolaDestino) {
      setUsaCustom(false);
      api<Turma[]>(`/api/escolas/${idEscolaDestino}/turmas`).then(setTurmas).catch(() => {
        setTurmas([]);
        setUsaCustom(true);
      });
    }
  }, [open, tipo, idEscolaDestino, idEscola]);

  async function salvar() {
    const turma = usaCustom ? turmaCustom.trim() : turmaNova;
    if (tipo === 'remanejamento' && !turma) { toast.error('Informe a nova turma'); return; }
    if (tipo === 'remanejamento' && turma === turmaAtual) {
      toast.error('A nova turma deve ser diferente da atual');
      return;
    }
    if (tipo === 'transferencia_rede' && !idEscolaDestino) {
      toast.error('Informe a escola de destino'); return;
    }
    if (!motivo.trim()) { toast.error('Informe o motivo da movimentação'); return; }
    setSalvando(true);
    try {
      await api('/api/movimentacoes', {
        method: 'POST',
        body: {
          id_estudante: idEstudante,
          tipo,
          id_escola_destino: tipo === 'transferencia_rede' ? Number(idEscolaDestino) : null,
          turma_destino: turma || null,
          turno_origem: turnoOrigem || null,
          turno_destino: turnoDestino || null,
          data_movimentacao: dataMovimentacao,
          motivo,
        },
      });
      toast.success(tipo === 'remanejamento'
        ? `Estudante movido para a turma ${turma}`
        : 'Transferência registrada e encaminhada como pendência');
      onOpenChange(false);
      onSalvo();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Movimentar estudante</DialogTitle>
          <DialogDescription>
            <strong>{nomeEstudante}</strong> — turma original: {turmaAtual}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Tipo de movimentação</Label>
            <Select value={tipo} onValueChange={(v: TipoMovimentacao) => setTipo(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="remanejamento">Remanejamento na mesma escola</SelectItem>
                <SelectItem value="transferencia_rede">Transferência para outra escola da rede</SelectItem>
                <SelectItem value="transferencia_externa">Transferência para outra rede</SelectItem>
                <SelectItem value="transferencia_pendente">Transferência ainda não concluída</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {tipo === 'transferencia_rede' && (
            <div className="space-y-1">
              <Label>Escola de destino</Label>
              <Select value={idEscolaDestino} onValueChange={setIdEscolaDestino}>
                <SelectTrigger><SelectValue placeholder="Selecione a escola" /></SelectTrigger>
                <SelectContent>
                  {escolas.filter((e) => e.id_escola !== idEscola).map((e) => (
                    <SelectItem key={e.id_escola} value={String(e.id_escola)}>{e.nome_escola}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {(tipo === 'remanejamento' || tipo === 'transferencia_rede') && (!usaCustom ? (
            <div className="space-y-1">
              <Label>Turma de destino {tipo === 'remanejamento' && '*'}</Label>
              <Select value={turmaNova} onValueChange={setTurmaNova}>
                <SelectTrigger><SelectValue placeholder="Selecione uma turma" /></SelectTrigger>
                <SelectContent>
                  {turmas
                    .filter(t => t.turma !== turmaAtual)
                    .map(t => (
                      <SelectItem key={t.turma} value={t.turma}>
                        {t.turma}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <button
                type="button"
                className="text-xs text-blue-600 hover:underline"
                onClick={() => setUsaCustom(true)}
              >
                Não está na lista? Digite manualmente
              </button>
            </div>
          ) : (
            <div className="space-y-1">
              <Label htmlFor="custom">Nova turma (digite)</Label>
              <Input id="custom" value={turmaCustom}
                onChange={(e) => setTurmaCustom(e.target.value)} />
              <button
                type="button"
                className="text-xs text-blue-600 hover:underline"
                onClick={() => setUsaCustom(false)}
              >
                Voltar para a lista
              </button>
            </div>
          ))}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label htmlFor="data-mov">Data *</Label>
              <Input id="data-mov" type="date" value={dataMovimentacao} onChange={(e) => setDataMovimentacao(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="turno-origem">Turno de origem</Label>
              <Input id="turno-origem" value={turnoOrigem} onChange={(e) => setTurnoOrigem(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="turno-destino">Turno de destino</Label>
              <Input id="turno-destino" value={turnoDestino} onChange={(e) => setTurnoDestino(e.target.value)} />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="motivo-mov">Motivo *</Label>
            <Textarea id="motivo-mov" rows={3} value={motivo}
              onChange={(e) => setMotivo(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Confirmar movimentação'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
