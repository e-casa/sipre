// src/pages/Conferencia.tsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { AlertTriangle, ExternalLink } from 'lucide-react';

type Item = {
  id_estudante: number | null;
  id_registro: number;
  id_escola: number;
  nome_completo: string | null;
  novo_nome_completo: string | null;
  turma_original: string;
  situacao_censo: string;
  estudante_novo: number;
  confirmado_presencialmente: number;
  pcd_censo: string;
  observacoes: string | null;
};

type Escola = { id_escola: number; nome_escola: string };

const SIT_LABEL: Record<string, string> = {
  presente: 'Presente',
  ausente: 'Ausente',
  falta_muito: 'Falta muito',
  nunca_frequentou: 'Nunca freq.',
  remanejado_turma: 'Remanejado',
  transferido_escola: 'Transferido',
};

export default function Conferencia() {
  const [escolas, setEscolas] = useState<Escola[]>([]);
  const [escolaFiltro, setEscolaFiltro] = useState<string>('');
  const [busca, setBusca] = useState('');
  const [itens, setItens] = useState<Item[]>([]);

  useEffect(() => {
    api<Escola[]>('/api/escolas').then(setEscolas);
  }, []);

  useEffect(() => {
    api<{ dados: Item[] }>('/api/estudantes', {
      query: {
        apenas_conferencia: 'true',
        id_escola: escolaFiltro || undefined,
        busca: busca || undefined,
        limite: 500,
      },
    }).then(r => setItens(r.dados));
  }, [escolaFiltro, busca]);

  return (
    <div className="p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <AlertTriangle className="w-6 h-6 text-amber-500" />
          Casos para Conferência
        </h1>
        <p className="text-sm text-slate-500">
          Estudantes marcados como "falta muito", "nunca frequentou" ou alunos novos não confirmados presencialmente.
        </p>
      </div>

      <Card>
        <CardContent className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-3">
          <Select value={escolaFiltro} onValueChange={setEscolaFiltro}>
            <SelectTrigger><SelectValue placeholder="Todas as escolas" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="">Todas as escolas</SelectItem>
              {escolas.map(e => (
                <SelectItem key={e.id_escola} value={String(e.id_escola)}>
                  {e.nome_escola}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            placeholder="Buscar por nome…"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{itens.length} casos</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2">
            {itens.map(i => (
              <div key={i.id_registro}
                className="flex items-center gap-3 p-3 border rounded-md">
                <div className="flex-1 min-w-0">
                  <div className="font-medium">
                    {i.nome_completo || i.novo_nome_completo}
                    {i.estudante_novo === 1 && (
                      <Badge variant="outline" className="ml-2">novo</Badge>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    Turma {i.turma_original}
                    {i.observacoes && ` · ${i.observacoes}`}
                  </div>
                </div>
                <Badge variant="secondary">{SIT_LABEL[i.situacao_censo] || i.situacao_censo}</Badge>
                <Link
                  to={`/escolas/${i.id_escola}`}
                  className="text-blue-600 hover:underline text-sm flex items-center gap-1"
                >
                  Abrir <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            ))}
            {itens.length === 0 && (
              <p className="text-sm text-slate-500 py-8 text-center">
                Nenhum caso para conferência 🎉
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
