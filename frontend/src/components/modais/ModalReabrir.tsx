import { useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

export default function ModalReabrir({ open, onOpenChange, idEscola, nomeEscola, onReaberto }: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  idEscola: number;
  nomeEscola: string;
  onReaberto: () => void;
}) {
  const [justificativa, setJustificativa] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function reabrir() {
    if (justificativa.trim().length < 10) {
      toast.error('A justificativa deve ter pelo menos 10 caracteres');
      return;
    }
    setSalvando(true);
    try {
      await api(`/api/fechamento/${idEscola}/reabrir`, { method: 'POST', body: { justificativa } });
      toast.success('Escola reaberta com registro de auditoria');
      setJustificativa('');
      onOpenChange(false);
      onReaberto();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reabrir escola</DialogTitle>
          <DialogDescription>Esta ação libera novamente a edição de <strong>{nomeEscola}</strong> e fica registrada na auditoria.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1"><Label htmlFor="just-reabrir">Justificativa obrigatória</Label><Textarea id="just-reabrir" rows={4} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} /></div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={reabrir} disabled={salvando}>{salvando ? 'Reabrindo…' : 'Confirmar reabertura'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
