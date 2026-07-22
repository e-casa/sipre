// src/pages/Escolas.tsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Input } from '@/components/ui/input';
import { Search } from 'lucide-react';

type Escola = {
  id_escola: number;
  nome_escola: string;
  codigo_escola: string | null;
  status_fechamento: 'aberto' | 'finalizado' | 'reaberto';
  total_base: number;
  total_censo: number;
};

export default function Escolas() {
  const [escolas, setEscolas] = useState<Escola[]>([]);
  const [busca, setBusca] = useState('');

  useEffect(() => {
    api<Escola[]>('/api/escolas').then(setEscolas);
  }, []);

  const filtradas = escolas.filter(e =>
    e.nome_escola.toLowerCase().includes(busca.toLowerCase())
  );

  return (
    <div className="p-6 space-y-4">
      <h1 className="text-2xl font-bold">Escolas</h1>

      <Card>
        <CardContent className="pt-6">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Buscar escola…"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>{filtradas.length} escolas</CardTitle></CardHeader>
        <CardContent>
          <div className="space-y-2">
            {filtradas.map(e => {
              const perc = e.total_base > 0
                ? Math.round((e.total_censo / e.total_base) * 100)
                : 0;
              return (
                <Link
                  key={e.id_escola}
                  to={`/escolas/${e.id_escola}`}
                  className="flex items-center gap-4 p-3 rounded-md hover:bg-slate-50 border"
                >
                  <div className="flex-1 min-w-0">
                    <div className="font-medium truncate">{e.nome_escola}</div>
                    <div className="text-xs text-slate-500">
                      {e.codigo_escola && `${e.codigo_escola} · `}
                      {e.total_censo}/{e.total_base} registrados
                    </div>
                  </div>
                  <div className="w-32">
                    <Progress value={perc} className="h-2" />
                    <div className="text-xs text-right mt-1">{perc}%</div>
                  </div>
                  <Badge variant={
                    e.status_fechamento === 'finalizado' ? 'default' :
                    e.status_fechamento === 'reaberto' ? 'destructive' : 'secondary'
                  }>
                    {e.status_fechamento}
                  </Badge>
                </Link>
              );
            })}
            {filtradas.length === 0 && (
              <p className="text-sm text-slate-500 py-8 text-center">
                Nenhuma escola encontrada
              </p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
