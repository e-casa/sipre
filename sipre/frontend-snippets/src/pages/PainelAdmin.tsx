// src/pages/PainelAdmin.tsx
import { useEffect, useState } from 'react';
import { api, downloadArquivo } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Link } from 'react-router-dom';
import { FileSpreadsheet } from 'lucide-react';

type PainelGeral = {
  total_base: number;
  total_registrado: number;
  percentual_geral: number;
  presentes: number;
  ausentes: number;
  falta_muito: number;
  nunca_frequentou: number;
  remanejados: number;
  transferidos: number;
  total_novos: number;
  total_conferencia: number;
  total_pcd: number;
  total_pcd_laudo: number;
  escolas_total: number;
  escolas_finalizadas: number;
  escolas_pendentes: number;
};

type EscolaResumo = {
  id_escola: number;
  nome_escola: string;
  codigo_escola: string | null;
  status_fechamento: 'aberto' | 'finalizado' | 'reaberto';
  total_base: number;
  total_registrado: number;
  total_conferencia: number;
  total_novos: number;
  percentual: number;
};

export default function PainelAdmin() {
  const [geral, setGeral] = useState<PainelGeral | null>(null);
  const [escolas, setEscolas] = useState<EscolaResumo[]>([]);

  useEffect(() => {
    api<PainelGeral>('/api/painel/geral').then(setGeral);
    api<EscolaResumo[]>('/api/painel/por-escola').then(setEscolas);
  }, []);

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center flex-wrap gap-3">
        <h1 className="text-2xl font-bold">Painel Administrativo</h1>
        <Button onClick={() => downloadArquivo('/api/relatorios/excel', 'sipre_consolidado.xlsx')}>
          <FileSpreadsheet className="w-4 h-4 mr-2" />
          Exportar Excel Consolidado
        </Button>
      </div>

      {geral && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <Stat label="Estudantes na base" valor={geral.total_base} />
            <Stat label="Registros no censo" valor={geral.total_registrado} />
            <Stat label="Preenchimento" valor={`${geral.percentual_geral}%`} />
            <Stat label="Casos para conferência" valor={geral.total_conferencia} highlight />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <Stat compact label="Presentes" valor={geral.presentes} />
            <Stat compact label="Ausentes" valor={geral.ausentes} />
            <Stat compact label="Falta muito" valor={geral.falta_muito} />
            <Stat compact label="Nunca freq." valor={geral.nunca_frequentou} />
            <Stat compact label="Remanejados" valor={geral.remanejados} />
            <Stat compact label="Transferidos" valor={geral.transferidos} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Stat label="Estudantes novos" valor={geral.total_novos} />
            <Stat label="PcD" valor={`${geral.total_pcd} (${geral.total_pcd_laudo} c/ laudo)`} />
            <Stat
              label="Escolas finalizadas"
              valor={`${geral.escolas_finalizadas} / ${geral.escolas_total}`}
            />
          </div>
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Escolas</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {escolas.map(e => (
              <Link
                key={e.id_escola}
                to={`/escolas/${e.id_escola}`}
                className="flex items-center gap-4 p-3 rounded-md hover:bg-slate-50 border"
              >
                <div className="flex-1 min-w-0">
                  <div className="font-medium truncate">{e.nome_escola}</div>
                  <div className="text-xs text-slate-500">
                    {e.total_registrado}/{e.total_base} registrados
                    {e.total_conferencia > 0 && ` · ${e.total_conferencia} p/ conferência`}
                    {e.total_novos > 0 && ` · ${e.total_novos} novos`}
                  </div>
                </div>
                <div className="w-32">
                  <Progress value={e.percentual} className="h-2" />
                  <div className="text-xs text-right mt-1">{e.percentual}%</div>
                </div>
                <Badge variant={
                  e.status_fechamento === 'finalizado' ? 'default' :
                  e.status_fechamento === 'reaberto' ? 'destructive' : 'secondary'
                }>
                  {e.status_fechamento}
                </Badge>
              </Link>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ label, valor, compact, highlight }: {
  label: string; valor: string | number; compact?: boolean; highlight?: boolean;
}) {
  return (
    <Card className={highlight ? 'border-amber-400 bg-amber-50' : ''}>
      <CardContent className={compact ? 'pt-4 pb-4' : 'pt-6 pb-6'}>
        <div className="text-xs text-slate-500 uppercase tracking-wide">{label}</div>
        <div className={`font-bold ${compact ? 'text-xl' : 'text-3xl'} mt-1`}>{valor}</div>
      </CardContent>
    </Card>
  );
}
