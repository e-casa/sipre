// src/components/modais/ModalAlunoNovo.tsx
import { useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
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
  const [matricula, setMatricula] = useState('');
  const [cpfTipo, setCpfTipo] = useState<'estudante' | 'responsavel' | 'nao_informado'>('nao_informado');
  const [turma, setTurma] = useState('');
  const [confirmadoPresencial, setConfirmadoPresencial] = useState(true);
  const [situacao, setSituacao] = useState<'presente' | 'ausente'>('presente');
  const [pcd, setPcd] = useState<'sim' | 'nao' | 'nao_informado'>('nao_informado');
  const [obs, setObs] = useState('');
  const [cadastroIncompleto, setCadastroIncompleto] = useState(false);
  const [chaveCliente, setChaveCliente] = useState('');
  const [duplicidades, setDuplicidades] = useState<Array<{
    nome_completo: string; nome_escola: string; turma_original: string; motivos: string[];
  }>>([]);
  const [salvando, setSalvando] = useState(false);

  const draftKey = `sipre_novo_${idEscola}_${turmaSugerida || 'geral'}`;

  useEffect(() => {
    if (open) {
      const salvo = localStorage.getItem(draftKey);
      if (salvo) {
        try {
          const d = JSON.parse(salvo);
          setNome(d.nome || ''); setDataNasc(d.dataNasc || '');
          setResponsavel(d.responsavel || ''); setCpf(d.cpf || '');
          setMatricula(d.matricula || ''); setCpfTipo(d.cpfTipo || 'nao_informado');
          setTurma(d.turma || turmaSugerida || '');
          setConfirmadoPresencial(d.confirmadoPresencial ?? true);
          setSituacao(d.situacao || 'presente'); setPcd(d.pcd || 'nao_informado');
          setObs(d.obs || ''); setCadastroIncompleto(d.cadastroIncompleto ?? false);
          setChaveCliente(d.chaveCliente || crypto.randomUUID());
        } catch { localStorage.removeItem(draftKey); }
      } else {
        setNome(''); setDataNasc(''); setResponsavel(''); setCpf(''); setMatricula('');
        setCpfTipo('nao_informado'); setTurma(turmaSugerida || '');
        setConfirmadoPresencial(true); setSituacao('presente');
        setPcd('nao_informado'); setObs(''); setCadastroIncompleto(false);
        setChaveCliente(crypto.randomUUID());
      }
      setDuplicidades([]);
    }
  }, [open, turmaSugerida, draftKey]);

  useEffect(() => {
    if (!open || !chaveCliente) return;
    localStorage.setItem(draftKey, JSON.stringify({
      nome, dataNasc, responsavel, cpf, matricula, cpfTipo, turma,
      confirmadoPresencial, situacao, pcd, obs, cadastroIncompleto, chaveCliente,
    }));
  }, [
    open, draftKey, nome, dataNasc, responsavel, cpf, matricula, cpfTipo, turma,
    confirmadoPresencial, situacao, pcd, obs, cadastroIncompleto, chaveCliente,
  ]);

  async function salvar(confirmarPossivelDuplicidade = false) {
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
          novo_matricula: matricula || null,
          cpf_tipo: cpfTipo,
          cadastro_status: cadastroIncompleto ? 'incompleto' : 'completo',
          confirmar_possivel_duplicidade: confirmarPossivelDuplicidade,
          chave_cliente: chaveCliente || null,
          confirmado_presencialmente: confirmadoPresencial,
          situacao_censo: situacao,
          pcd_censo: pcd,
          observacoes: obs || null,
        },
      });
      toast.success(
        confirmadoPresencial
          ? `Estudante incluído na turma ${turma}`
          : 'Aluno novo adicionado (não confirmado — entra em conferência)'
      );
      localStorage.removeItem(draftKey);
      setDuplicidades([]);
      onOpenChange(false);
      onSalvo();
    } catch (e: any) {
      if (e instanceof ApiError && e.code === 'POSSIVEL_DUPLICIDADE') {
        setDuplicidades((e.details as any[]) || []);
        toast.warning(e.message);
      } else if (!navigator.onLine || e instanceof TypeError) {
        toast.error('Sem conexão. Os dados foram preservados; tente novamente quando a internet voltar.');
      } else {
        toast.error(e.message);
      }
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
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
              <Label htmlFor="matricula">Matrícula, quando houver</Label>
              <Input id="matricula" value={matricula} onChange={(e) => setMatricula(e.target.value)} />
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
              <Label htmlFor="cpf">CPF informado</Label>
              <Input id="cpf" value={cpf} onChange={(e) => setCpf(e.target.value)}
                placeholder="000.000.000-00" />
            </div>
          </div>

          <div className="space-y-1">
            <Label>O CPF pertence a quem?</Label>
            <Select value={cpfTipo} onValueChange={(v: any) => setCpfTipo(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="nao_informado">Não informado</SelectItem>
                <SelectItem value="estudante">Ao estudante</SelectItem>
                <SelectItem value="responsavel">Ao responsável</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-slate-500">Priorize o CPF do estudante. Use o do responsável apenas conforme a orientação institucional.</p>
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

          <label className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 p-3 text-sm">
            <Checkbox checked={cadastroIncompleto} onCheckedChange={(v) => setCadastroIncompleto(!!v)} />
            <span>
              <strong>Salvar como cadastro incompleto</strong>
              <span className="block text-xs text-amber-800">O estudante entra na turma, mas uma pendência será aberta para completar os dados.</span>
            </span>
          </label>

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

          {duplicidades.length > 0 && (
            <div className="rounded border border-rose-300 bg-rose-50 p-3 space-y-2">
              <div className="font-semibold text-sm text-rose-900">Possível duplicidade encontrada</div>
              {duplicidades.map((item, index) => (
                <div key={`${item.nome_completo}-${index}`} className="text-xs text-rose-900 border-t border-rose-200 pt-2">
                  <strong>{item.nome_completo}</strong> · {item.nome_escola} · turma {item.turma_original}
                  <div>{item.motivos.join(', ')}</div>
                </div>
              ))}
              <p className="text-xs text-rose-800">Confira se é possível vincular o cadastro existente. Se for realmente outra pessoa, prossiga e o caso ficará pendente para conferência.</p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          {duplicidades.length > 0 && (
            <Button variant="destructive" onClick={() => salvar(true)} disabled={salvando}>
              Criar mesmo assim e enviar para conferência
            </Button>
          )}
          <Button onClick={() => salvar(false)} disabled={salvando}>
            {salvando ? 'Salvando…' : navigator.onLine ? 'Adicionar estudante nesta turma' : 'Tentar novamente'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
