-- Migration 005: adicionar 'desistente' e 'abandono' ao ENUM situacao_censo

ALTER TABLE sipre_registros_censo
  MODIFY COLUMN situacao_censo ENUM(
    'presente',
    'ausente',
    'falta_muito',
    'nunca_frequentou',
    'desistente',
    'abandono',
    'remanejado_turma',
    'transferido_escola'
  ) NOT NULL;

SELECT 'Migration 005 OK ✅' AS status;
