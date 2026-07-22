import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';

type Opcao = 'sim' | 'nao' | 'nao_informado';
type TipoDeficiencia = { id: number; nome: string };
type DadosEstudante = {
  pcd_censo?: Opcao;
  possui_laudo?: Opcao;
  possui_pei?: Opcao;
  professor_apoio?: string | null;
  sala_recursos?: Opcao;
  condicao_investigacao?: number | boolean;
  observacao_educacao_especial?: string | null;
  frequenta_aee?: Opcao;
  possui_profissional_apoio?: Opcao;
  tipos_deficiencia?: number[];
};

const OPCOES = [
  { value: 'nao_informado', label: 'Não informado' },
  { value: 'sim', label: 'Sim' },
  { value: 'nao', label: 'Não' },
] as const;

function CampoOpcao({ label, value, onChange }: { label: string; value: Opcao; onChange: (value: Opcao) => void }) {
  return (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={value} onValueChange={(v: Opcao) => onChange(v)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>{OPCOES.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );
}

export default function ModalEducacaoEspecial({
  open, onOpenChange, idEstudante, nomeEstudante, onSalvo,
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  idEstudante: number;
  nomeEstudante: string;
  onSalvo: () => void;
}) {
  const [tipos, setTipos] = useState<TipoDeficiencia[]>([]);
  const [selecionados, setSelecionados] = useState<number[]>([]);
  const [pcd, setPcd] = useState<Opcao>('nao_informado');
  const [laudo, setLaudo] = useState<Opcao>('nao_informado');
  const [pei, setPei] = useState<Opcao>('nao_informado');
  const [aee, setAee] = useState<Opcao>('nao_informado');
  const [salaRecursos, setSalaRecursos] = useState<Opcao>('nao_informado');
  const [apoio, setApoio] = useState<Opcao>('nao_informado');
  const [professorApoio, setProfessorApoio] = useState('');
  const [investigacao, setInvestigacao] = useState(false);
  const [observacao, setObservacao] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!open) return;
    Promise.all([
      api<DadosEstudante>(`/api/estudantes/${idEstudante}`),
      api<TipoDeficiencia[]>('/api/censo/tipos-deficiencia'),
    ]).then(([dados, lista]) => {
      setTipos(lista.filter((tipo) => tipo.id >= 1 && tipo.id <= 10));
      setSelecionados(dados.tipos_deficiencia || []);
      setPcd(dados.pcd_censo || 'nao_informado');
      setLaudo(dados.possui_laudo || 'nao_informado');
      setPei(dados.possui_pei || 'nao_informado');
      setAee(dados.frequenta_aee || 'nao_informado');
      setSalaRecursos(dados.sala_recursos || 'nao_informado');
      setApoio(dados.possui_profissional_apoio || 'nao_informado');
      setProfessorApoio(dados.professor_apoio || '');
      setInvestigacao(Boolean(dados.condicao_investigacao));
      setObservacao(dados.observacao_educacao_especial || '');
    }).catch((error) => toast.error(error.message));
  }, [open, idEstudante]);

  function alternarTipo(id: number, marcado: boolean) {
    setSelecionados((atual) => marcado ? [...new Set([...atual, id])] : atual.filter((item) => item !== id));
  }

  async function salvar() {
    if (pcd === 'sim' && !selecionados.length && !investigacao) {
      toast.error('Selecione ao menos uma condição ou marque que está em investigação');
      return;
    }
    setSalvando(true);
    try {
      await api('/api/censo/pcd', {
        method: 'POST',
        body: {
          id_estudante: idEstudante,
          pcd_censo: pcd,
          possui_laudo: laudo,
          tipo_deficiencia: selecionados[0] || null,
          tipos_deficiencia: selecionados,
          possui_pei: pei,
          frequenta_aee: aee,
          sala_recursos: salaRecursos,
          possui_profissional_apoio: apoio,
          professor_apoio: professorApoio || null,
          condicao_investigacao: investigacao,
          observacao_educacao_especial: observacao || null,
          pcd_adicionado_por_usuario: true,
        },
      });
      toast.success('Dados de Educação Especial atualizados');
      onOpenChange(false);
      onSalvo();
    } catch (error: any) {
      toast.error(!navigator.onLine ? 'Sem conexão. Tente novamente quando o sinal voltar.' : error.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Educação Especial</DialogTitle>
          <DialogDescription><strong>{nomeEstudante}</strong> — altere somente as informações confirmadas pela escola.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CampoOpcao label="Público da Educação Especial?" value={pcd} onChange={setPcd} />
            <CampoOpcao label="Possui laudo?" value={laudo} onChange={setLaudo} />
          </div>
          <div className="space-y-2">
            <Label>Condições identificadas (permite múltipla seleção)</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-md border p-3">
              {tipos.map((tipo) => (
                <label key={tipo.id} className="flex items-start gap-2 text-sm">
                  <Checkbox checked={selecionados.includes(tipo.id)} onCheckedChange={(v) => alternarTipo(tipo.id, !!v)} />
                  {tipo.nome}
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={investigacao} onCheckedChange={(v) => setInvestigacao(!!v)} /> Condição em investigação</label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CampoOpcao label="Possui PEI?" value={pei} onChange={setPei} />
            <CampoOpcao label="Frequenta AEE?" value={aee} onChange={setAee} />
            <CampoOpcao label="Frequenta sala de recursos?" value={salaRecursos} onChange={setSalaRecursos} />
            <CampoOpcao label="Possui profissional de apoio?" value={apoio} onChange={setApoio} />
          </div>
          <div className="space-y-1"><Label htmlFor="prof-apoio">Profissional/professor de apoio</Label><Input id="prof-apoio" value={professorApoio} onChange={(e) => setProfessorApoio(e.target.value)} /></div>
          <div className="space-y-1"><Label htmlFor="obs-ee">Observações</Label><Textarea id="obs-ee" rows={3} value={observacao} onChange={(e) => setObservacao(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>{salvando ? 'Salvando…' : 'Salvar Educação Especial'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
