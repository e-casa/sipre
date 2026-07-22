// src/components/modais/ModalFinalizarEscola.tsx
import { useState } from 'react';
import { api } from '@/lib/api';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from 'sonner';

export default function ModalFinalizarEscola({
  open, onOpenChange, idEscola, nomeEscola, onFinalizado,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  idEscola: number;
  nomeEscola: string;
  onFinalizado: () => void;
}) {
  const [nomeDiretor, setNomeDiretor] = useState('');
  const [matricula, setMatricula] = useState('');
  const [confirmou, setConfirmou] = useState(false);
  const [salvando, setSalvando] = useState(false);

  async function finalizar() {
    if (!nomeDiretor.trim() || !matricula.trim() || !confirmou) {
      toast.error('Preencha todos os campos e marque a confirmação');
      return;
    }
    setSalvando(true);
    try {
      await api(`/api/fechamento/${idEscola}/finalizar`, {
        method: 'POST',
        body: {
          confirmado_diretor: true,
          nome_diretor: nomeDiretor,
          matricula_diretor: matricula,
        },
      });
      toast.success('Escola finalizada');
      onOpenChange(false);
      onFinalizado();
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
          <DialogTitle>Finalizar censo da escola</DialogTitle>
          <DialogDescription>
            <strong>{nomeEscola}</strong>
            <br />
            Após finalização, os registros serão bloqueados.
            Apenas o administrador pode reabrir.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="nd">Nome do(a) diretor(a) *</Label>
            <Input id="nd" value={nomeDiretor}
              onChange={(e) => setNomeDiretor(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="md">Matrícula *</Label>
            <Input id="md" value={matricula}
              onChange={(e) => setMatricula(e.target.value)} />
          </div>
          <label className="flex items-start gap-2 text-sm pt-2">
            <Checkbox checked={confirmou} onCheckedChange={(v) => setConfirmou(!!v)} />
            <span>
              Confirmo, sob minha responsabilidade, que os dados informados refletem
              a presença real dos estudantes nesta unidade na data do censo.
            </span>
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={finalizar} disabled={salvando || !confirmou}>
            {salvando ? 'Finalizando…' : 'Finalizar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
