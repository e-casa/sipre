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
  const [obs, setObs] = useState('');
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (open) {
      api<Turma[]>(`/api/escolas/${idEscola}/turmas`).then(setTurmas);
      setTurmaNova(''); setTurmaCustom(''); setUsaCustom(false); setObs('');
    }
  }, [open, idEscola]);

  async function salvar() {
    const turma = usaCustom ? turmaCustom.trim() : turmaNova;
    if (!turma) { toast.error('Informe a nova turma'); return; }
    if (turma === turmaAtual) {
      toast.error('A nova turma deve ser diferente da atual');
      return;
    }
    setSalvando(true);
    try {
      await api('/api/censo', {
        method: 'POST',
        body: {
          id_estudante: idEstudante,
          situacao_censo: 'remanejado_turma',
          turma_informada_censo: turma,
          observacoes: obs || null,
        },
      });
      toast.success('Remanejamento registrado');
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
          <DialogTitle>Remanejamento de turma</DialogTitle>
          <DialogDescription>
            <strong>{nomeEstudante}</strong> — turma original: {turmaAtual}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {!usaCustom ? (
            <div className="space-y-1">
              <Label>Nova turma na mesma escola</Label>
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
          )}

          <div className="space-y-1">
            <Label htmlFor="obs">Observações</Label>
            <Textarea id="obs" rows={2} value={obs}
              onChange={(e) => setObs(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Confirmar remanejamento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
