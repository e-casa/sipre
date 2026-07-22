// Configuração do Vite ajustada para servir em /sipre/ em produção.
// Cole isto no seu vite.config.ts existente — só adicione a linha `base`.

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig(({ mode }) => ({
  // ⬇️ ESTA LINHA É A ÚNICA NOVIDADE: em produção a app fica em /sipre/
  base: mode === 'production' ? '/sipre/' : '/',

  server: {
    host: "::",
    port: 8080,
  },
  plugins: [react()],
  build: {
    // Preserva em `dist/` a cópia exata atualmente publicada no servidor.
    outDir: 'dist-local',
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
