// src/pages/Importar.tsx
import { useState } from 'react';
import { uploadArquivo } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { Upload, AlertTriangle } from 'lucide-react';

export default function Importar() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [modo, setModo] = useState<'acumular' | 'substituir'>('acumular');
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<any>(null);

  async function enviar() {
    if (!arquivo) return;
    if (modo === 'substituir' && !confirm(
      'Atenção: o modo "substituir" apaga TODOS os estudantes da base e seus registros do censo. Tem certeza?'
    )) return;

    setEnviando(true);
    setResultado(null);
    try {
      const r = await uploadArquivo<any>('/api/importar/base', arquivo, { modo });
      setResultado(r);
      toast.success('Importação concluída');
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="p-6 space-y-4 max-w-2xl">
      <h1 className="text-2xl font-bold">Importar CSV</h1>

      <Card>
        <CardHeader>
          <CardTitle>Base de estudantes</CardTitle>
          <CardDescription>
            Arquivo CSV separado por <strong>;</strong> (ponto e vírgula), codificação UTF-8.
            Colunas esperadas: UNIDADE, TURMA, NOME COMPLETO, DATA DE NASC, COR/RAÇA,
            SEXO, PCD?, Situação 1º TRI, %PRESENÇA_FEV, %PRESENÇA_MAR, FREQUÊNCIA 1º TRI.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label>Arquivo</Label>
            <Input type="file" accept=".csv,text/csv"
              onChange={(e) => setArquivo(e.target.files?.[0] || null)} />
          </div>
          <div className="space-y-1">
            <Label>Modo</Label>
            <Select value={modo} onValueChange={(v: any) => setModo(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="acumular">Acumular (mantém os atuais e adiciona)</SelectItem>
                <SelectItem value="substituir">Substituir (apaga tudo e reimporta)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {modo === 'substituir' && (
            <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-3 flex gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <div>
                <strong>Atenção:</strong> isto apaga toda a base de estudantes
                e os registros do censo associados. As escolas, usuários e logs são preservados.
              </div>
            </div>
          )}

          <Button onClick={enviar} disabled={!arquivo || enviando}>
            <Upload className="w-4 h-4 mr-2" />
            {enviando ? 'Enviando…' : 'Importar'}
          </Button>

          {resultado && (
            <div className="border rounded p-3 text-sm bg-emerald-50 border-emerald-200">
              <div><strong>{resultado.inseridos}</strong> registros inseridos</div>
              <div><strong>{resultado.escolas_novas}</strong> escolas criadas automaticamente</div>
              {resultado.total_erros > 0 && (
                <div className="text-rose-700 mt-1">
                  <strong>{resultado.total_erros}</strong> linhas com erro (mostrando até 20):
                  <ul className="mt-1 ml-4 list-disc text-xs">
                    {resultado.erros.map((e: any, i: number) => (
                      <li key={i}>linha {e.linha}: {e.motivo}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
