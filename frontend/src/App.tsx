// src/App.tsx — substitua o seu App.tsx pelo conteúdo abaixo
//
// Pré-requisitos:
//   - todos os arquivos da pasta frontend-snippets/src/* copiados para o seu src/
//   - shadcn/ui instalado (você já tem)
//   - sonner instalado (você já tem)

import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider } from '@/hooks/useAuth';
import ProtegidoRoute from '@/components/ProtegidoRoute';
import Layout from '@/components/Layout';

import Login from '@/pages/Login';
import PainelAdmin from '@/pages/PainelAdmin';
import Escolas from '@/pages/Escolas';
import RegistroCenso from '@/pages/RegistroCenso';
import Conferencia from '@/pages/Conferencia';
import GestaoUsuarios from '@/pages/GestaoUsuarios';
import Logs from '@/pages/Logs';
import Importar from '@/pages/Importar';
import Pendencias from '@/pages/Pendencias';
import Rodadas from '@/pages/Rodadas';

// Em produção o Vite serve em /sipre/, então o BrowserRouter precisa do basename.
// import.meta.env.BASE_URL é '/' em dev e '/sipre/' em prod (vem do vite.config.ts).
const basename = import.meta.env.BASE_URL.replace(/\/$/, '');

export default function App() {
  return (
    <BrowserRouter basename={basename}>
      <AuthProvider>
        <Toaster position="top-right" richColors />
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route element={<ProtegidoRoute><Layout /></ProtegidoRoute>}>
            <Route index element={
              <ProtegidoRoute adminOnly>
                <PainelAdmin />
              </ProtegidoRoute>
            } />
            <Route path="escolas" element={<Escolas />} />
            <Route path="escolas/:id_escola" element={<RegistroCenso />} />
            <Route path="pendencias" element={<Pendencias />} />
            <Route path="rodadas" element={
              <ProtegidoRoute adminOnly><Rodadas /></ProtegidoRoute>
            } />
            <Route path="conferencia" element={
              <ProtegidoRoute adminOnly><Conferencia /></ProtegidoRoute>
            } />
            <Route path="usuarios" element={
              <ProtegidoRoute adminOnly><GestaoUsuarios /></ProtegidoRoute>
            } />
            <Route path="logs" element={
              <ProtegidoRoute adminOnly><Logs /></ProtegidoRoute>
            } />
            <Route path="importar" element={
              <ProtegidoRoute adminOnly><Importar /></ProtegidoRoute>
            } />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
