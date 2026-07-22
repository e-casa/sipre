// src/components/modais/ModalAlunoNovo.tsx
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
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

export default function ModalAlunoNovo({
  open, onOpenChange, idEscola, turmaSugerida, onSalvo,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  idEscola: number;
  turmaSugerida?: string;
  onSalvo: () => void;
}) {
  const [nome, setNome] = useState('');
  const [dataNasc, setDataNasc] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [cpf, setCpf] = useState('');
  const [turma, setTurma] = useState('');
  const [confirmadoPresencial, setConfirmadoPresencial] = useState(true);
  const [situacao, setSituacao] = useState<'presente' | 'ausente'>('presente');
  const [pcd, setPcd] = useState<'sim' | 'nao' | 'nao_informado'>('nao_informado');
  const [obs, setObs] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (open) {
      setNome(''); setDataNasc(''); setResponsavel(''); setCpf('');
      setTurma(turmaSugerida || ''); setConfirmadoPresencial(true);
      setSituacao('presente'); setPcd('nao_informado'); setObs('');
    }
  }, [open, turmaSugerida]);

  async function salvar() {
    if (!nome.trim()) { toast.error('Nome é obrigatório'); return; }
    if (!turma.trim()) { toast.error('Turma é obrigatória'); return; }
    setSalvando(true);
    try {
      await api('/api/censo/novo', {
        method: 'POST',
        body: {
          id_escola: idEscola,
          turma_original: turma,
          novo_nome_completo: nome,
          novo_data_nascimento: dataNasc || null,
          novo_nome_responsavel: responsavel || null,
          novo_cpf: cpf || null,
          confirmado_presencialmente: confirmadoPresencial,
          situacao_censo: situacao,
          pcd_censo: pcd,
          observacoes: obs || null,
        },
      });
      toast.success(
        confirmadoPresencial
          ? 'Aluno novo adicionado'
          : 'Aluno novo adicionado (não confirmado — entra em conferência)'
      );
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
          <DialogTitle>Adicionar estudante novo</DialogTitle>
          <DialogDescription>
            Use quando o estudante não estava na base oficial mas foi identificado na escola.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="nome">Nome completo *</Label>
            <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="dn">Data de nascimento</Label>
              <Input id="dn" type="date" value={dataNasc}
                onChange={(e) => setDataNasc(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="turma">Turma *</Label>
              <Input id="turma" value={turma} onChange={(e) => setTurma(e.target.value)}
                placeholder="Ex: 5A, GREI 3B" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="resp">Responsável</Label>
              <Input id="resp" value={responsavel}
                onChange={(e) => setResponsavel(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cpf">CPF</Label>
              <Input id="cpf" value={cpf} onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00" />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Situação no censo</Label>
            <Select value={situacao} onValueChange={(v: any) => setSituacao(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="presente">Presente</SelectItem>
                <SelectItem value="ausente">Ausente</SelectItem>
              </SelectContent>
            </Select>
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
            <div className="space-y-1">
              <Label>&nbsp;</Label>
              <label className="flex items-center gap-2 mt-2 text-sm">
                <Checkbox
                  checked={confirmadoPresencial}
                  onCheckedChange={(v) => setConfirmadoPresencial(!!v)}
                />
                Confirmado presencialmente
              </label>
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="obs">Observações</Label>
            <Textarea id="obs" rows={2} value={obs}
              onChange={(e) => setObs(e.target.value)} />
          </div>

          {!confirmadoPresencial && (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
              ⚠️ Sem confirmação presencial, este registro vai pra <strong>conferência</strong>.
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? 'Salvando…' : 'Adicionar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
