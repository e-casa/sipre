import express from 'express';
import cors from 'cors';
import 'dotenv/config';

import authRoutes from './routes/auth.js';
import usuariosRoutes from './routes/usuarios.js';
import escolasRoutes from './routes/escolas.js';
import estudantesRoutes from './routes/estudantes.js';
import censoRoutes from './routes/censo.js';
import fechamentoRoutes from './routes/fechamento.js';
import turmasRoutes from './routes/turmas.js';
import painelRoutes from './routes/painel.js';
import relatoriosRoutes from './routes/relatorios.js';
import logsRoutes from './routes/logs.js';
import importarRoutes from './routes/importar.js';
import pendenciasRoutes from './routes/pendencias.js';
import movimentacoesRoutes from './routes/movimentacoes.js';
import rodadasRoutes from './routes/rodadas.js';
import { errorHandler } from './middleware/error.js';

const app = express();

app.use(cors({
  origin: (process.env.CORS_ORIGIN || 'http://localhost:8080').split(','),
  credentials: true,
}));
app.use(express.json({ limit: '5mb' }));

app.get('/health', (_, res) => res.json({ ok: true, ts: new Date().toISOString() }));

app.use('/api/auth', authRoutes);
app.use('/api/usuarios', usuariosRoutes);
app.use('/api/escolas', escolasRoutes);
app.use('/api/estudantes', estudantesRoutes);
app.use('/api/censo', censoRoutes);
app.use('/api/fechamento', fechamentoRoutes);
app.use('/api/turmas', turmasRoutes);
app.use('/api/painel', painelRoutes);
app.use('/api/relatorios', relatoriosRoutes);
app.use('/api/logs', logsRoutes);
app.use('/api/importar', importarRoutes);
app.use('/api/pendencias', pendenciasRoutes);
app.use('/api/movimentacoes', movimentacoesRoutes);
app.use('/api/rodadas', rodadasRoutes);

app.use(errorHandler);

const PORT = Number(process.env.PORT) || 3001;
app.listen(PORT, () => {
  console.log(`[sipre] backend rodando em http://localhost:${PORT}`);
});
