// src/components/modais/ModalFaltaMuito.tsx
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';

type Recurso = { id_recurso: number; nome_recurso: string };

export default function ModalFaltaMuito({
  open, onOpenChange, idEstudante, nomeEstudante, onSalvo,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  idEstudante: number;
  nomeEstudante: string;
  onSalvo: () => void;
}) {
  const [qtd, setQtd] = useState<number | ''>('');
  const [consec, setConsec] = useState(false);
  const [pcd, setPcd] = useState<'sim' | 'nao' | 'nao_informado'>('nao_informado');
  const [laudo, setLaudo] = useState<'sim' | 'nao' | 'nao_informado'>('nao_informado');
  const [obs, setObs] = useState('');
  const [recursos, setRecursos] = useState<Recurso[]>([]);
  const [recursosSel, setRecursosSel] = useState<number[]>([]);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (open) {
      api<Recurso[]>('/api/censo/recursos').then(setRecursos);
      setQtd(''); setConsec(false); setPcd('nao_informado');
      setLaudo('nao_informado'); setObs(''); setRecursosSel([]);
    }
  }, [open]);

  function toggleRecurso(id: number) {
    setRecursosSel(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  async function salvar() {
    if (qtd === '' || Number(qtd) < 0) {
      toast.error('Informe a quantidade de faltas');
      return;
    }
    setSalvando(true);
    try {
      await api('/api/censo', {
        method: 'POST',
        body: {
          id_estudante: idEstudante,
          situacao_censo: 'falta_muito',
          qtd_faltas_periodo: Number(qtd),
          faltas_consecutivas: consec,
          pcd_censo: pcd,
          possui_laudo: pcd === 'sim' ? laudo : 'nao_informado',
          observacoes: obs || null,
          recursos: pcd === 'sim' ? recursosSel : [],
        },
      });
      toast.success('Registro salvo');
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
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Falta muito — {nomeEstudante}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="qtd">Quantidade de faltas</Label>
              <Input
                id="qtd" type="number" min={0}
                value={qtd}
                onChange={(e) => setQtd(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label>&nbsp;</Label>
              <label className="flex items-center gap-2 mt-2">
                <Checkbox checked={consec} onCheckedChange={(v) => setConsec(!!v)} />
                <span className="text-sm">Faltas consecutivas</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>É PcD?</Label>
              <Select value={pcd} onValueChange={(v: any) => setPcd(v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="nao_informado">Não informado</SelectItem>
                  <SelectItem value="sim">Sim</SelectItem>
                  <SelectItem value="nao">Não</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {pcd === 'sim' && (
              <div className="space-y-1">
                <Label>Possui laudo?</Label>
                <Select value={laudo} onValueChange={(v: any) => setLaudo(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="nao_informado">Não informado</SelectItem>
                    <SelectItem value="sim">Sim</SelectItem>
                    <SelectItem value="nao">Não</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {pcd === 'sim' && (
            <div className="space-y-2">
              <Label>Recursos de avaliação necessários</Label>
              <div className="grid grid-cols-2 gap-2 max-h-40 overflow-auto border rounded-md p-2">
                {recursos.map(r => (
                  <label key={r.id_recurso} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={recursosSel.includes(r.id_recurso)}
                      onCheckedChange={() => toggleRecurso(r.id_recurso)}
                    />
                    {r.nome_recurso}
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="obs">Observações</Label>
            <Textarea
              id="obs" rows={3} value={obs}
              onChange={(e) => setObs(e.target.value)}
              placeholder="Ex.: motivo das faltas, contato com a família…"
            />
          </div>

          <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
            ⚠️ Este registro será marcado automaticamente como <strong>caso para conferência</strong>.
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
