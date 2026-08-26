import { useState } from 'react';
import { uploadArquivo } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Upload, AlertTriangle, CheckCircle2, FileSearch } from 'lucide-react';

type Preview = {
  rodada: { id_rodada: number; nome: string; data_referencia: string };
  total_linhas: number;
  importados: number;
  duplicidades: number;
  erros: number;
  correspondencias: { inep: number; cpf: number; nome_data: number; novo: number };
  registros_atuais_fora_do_arquivo: number;
  base_ja_importada: number;
  ocorrencias: Array<{ linha: number; status: string; motivo: string }>;
};

export default function Importar() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmado, setConfirmado] = useState(false);
  const [analisando, setAnalisando] = useState(false);
  const [aplicando, setAplicando] = useState(false);
  const [resultado, setResultado] = useState<any>(null);

  async function analisar() {
    if (!arquivo) return;
    setAnalisando(true);
    setPreview(null);
    setResultado(null);
    setConfirmado(false);
    try {
      const dados = await uploadArquivo<Preview>('/api/importar/rodada/preview', arquivo);
      setPreview(dados);
      toast.success('Arquivo analisado sem alterar a base');
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setAnalisando(false);
    }
  }

  async function aplicar() {
    if (!arquivo || !preview || !confirmado) return;
    setAplicando(true);
    try {
      const dados = await uploadArquivo<any>('/api/importar/rodada/aplicar', arquivo, {
        confirmar: true,
        substituir: preview.base_ja_importada > 0,
      });
      setResultado(dados);
      toast.success('Base da rodada importada e preservada no histórico');
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setAplicando(false);
    }
  }

  return (
    <div className="p-6 space-y-5 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold">Importar base da rodada</h1>
        <p className="text-sm text-slate-500 mt-1">Analise um Excel ou CSV antes de trocar a lista ativa. As rodadas anteriores não são apagadas.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Arquivo do censo presencial</CardTitle>
          <CardDescription>Formatos aceitos: XLSX e CSV. O cruzamento utiliza ID INEP, CPF e nome com data de nascimento.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="arquivo-rodada">Arquivo</Label>
            <Input id="arquivo-rodada" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(event) => {
                setArquivo(event.target.files?.[0] || null);
                setPreview(null);
                setResultado(null);
              }} />
          </div>
          <Button onClick={analisar} disabled={!arquivo || analisando} variant="outline">
            <FileSearch className="h-4 w-4 mr-2" /> {analisando ? 'Analisando…' : 'Analisar sem alterar'}
          </Button>
        </CardContent>
      </Card>

      {preview && (
        <Card className={preview.erros ? 'border-rose-300' : 'border-blue-200'}>
          <CardHeader>
            <div className="flex justify-between gap-3 flex-wrap">
              <div><CardTitle>{preview.rodada.nome}</CardTitle><CardDescription>Resultado da análise do arquivo</CardDescription></div>
              <Badge variant={preview.erros ? 'destructive' : 'secondary'}>{preview.total_linhas.toLocaleString('pt-BR')} linhas</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Metric value={preview.importados} label="válidos para importar" />
              <Metric value={preview.correspondencias.novo} label="novos cadastros" tone="green" />
              <Metric value={preview.duplicidades} label="duplicidades na fonte" tone="amber" />
              <Metric value={preview.erros} label="erros bloqueantes" tone="red" />
            </div>

            <div className="rounded-lg bg-slate-50 p-4 text-sm space-y-1">
              <div className="font-medium">Cruzamento com o cadastro mestre</div>
              <div>ID INEP: {preview.correspondencias.inep.toLocaleString('pt-BR')} · CPF: {preview.correspondencias.cpf.toLocaleString('pt-BR')} · Nome + nascimento: {preview.correspondencias.nome_data.toLocaleString('pt-BR')}</div>
              {preview.registros_atuais_fora_do_arquivo > 0 && <div className="text-amber-700">{preview.registros_atuais_fora_do_arquivo} registro(s) já lançado(s) serão preservados mesmo sem aparecer no arquivo.</div>}
            </div>

            {preview.ocorrencias.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
                <div className="font-medium flex gap-2 items-center"><AlertTriangle className="h-4 w-4" /> Ocorrências encontradas</div>
                <ul className="mt-2 space-y-1 text-xs">{preview.ocorrencias.map((item, index) => <li key={`${item.linha}-${index}`}>Linha {item.linha}: {item.motivo}</li>)}</ul>
              </div>
            )}

            {!preview.erros && (
              <>
                <label className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm">
                  <Checkbox checked={confirmado} onCheckedChange={(value) => setConfirmado(Boolean(value))} />
                  <span>Confirmo a importação para <strong>{preview.rodada.nome}</strong>. A base ativa será atualizada e a fotografia desta rodada será preservada para comparação.{preview.base_ja_importada > 0 && ' A importação anterior desta mesma rodada será substituída.'}</span>
                </label>
                <Button onClick={aplicar} disabled={!confirmado || aplicando}><Upload className="h-4 w-4 mr-2" /> {aplicando ? 'Importando…' : 'Importar base da rodada'}</Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {resultado && (
        <Card className="border-emerald-300 bg-emerald-50"><CardContent className="pt-5 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-700 mt-0.5" />
          <div><div className="font-semibold">Importação concluída</div><div className="text-sm text-emerald-900">{Number(resultado.total_base).toLocaleString('pt-BR')} estudantes na base ativa; {resultado.duplicidades} duplicidade(s) preservada(s) para conferência.</div></div>
        </CardContent></Card>
      )}
    </div>
  );
}

function Metric({ value, label, tone = 'slate' }: { value: number; label: string; tone?: 'slate' | 'green' | 'amber' | 'red' }) {
  const color = { slate: 'text-slate-900', green: 'text-emerald-700', amber: 'text-amber-700', red: 'text-rose-700' }[tone];
  return <div className="rounded-lg border bg-white p-3"><div className={`text-2xl font-bold ${color}`}>{Number(value).toLocaleString('pt-BR')}</div><div className="text-xs text-slate-500">{label}</div></div>;
}
