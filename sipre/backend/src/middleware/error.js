export function errorHandler(err, req, res, next) {
  console.error('[erro]', err);
  if (res.headersSent) return next(err);

  // Erros de validação Zod
  if (err.name === 'ZodError') {
    return res.status(400).json({
      error: 'Dados inválidos',
      detalhes: err.errors,
    });
  }

  // Erros do MySQL conhecidos
  if (err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'Registro duplicado', details: err.message });
  }

  res.status(err.status || 500).json({
    error: err.message || 'Erro interno do servidor',
  });
}
