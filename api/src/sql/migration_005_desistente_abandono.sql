-- Migration 005: adicionar 'desistente' e 'abandono' ao ENUM situacao_censo

ALTER TABLE sipre_registros_censo
  MODIFY COLUMN situacao_censo ENUM(
    'presente',
    'ausente',
    'baixa_frequencia',
    'faltas_consecutivas',
    'falta_muito',
    'nunca_frequentou',
    'atendimento_domiciliar',
    'desistente',
    'abandono',
    'remanejado_turma',
    'transferido_escola',
    'transferido_rede',
    'transferencia_pendente'
  ) NOT NULL;

SELECT 'Migration 005 OK ✅' AS status;
