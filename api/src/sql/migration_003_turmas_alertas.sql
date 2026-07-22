-- Migration 003: turmas como entidade + finalização por turma
--                 motivo da falta + alerta de baixa frequência prévia

-- ===== Tabela de fechamento por turma =====
CREATE TABLE IF NOT EXISTS sipre_fechamento_turma (
  id_fechamento_turma     INT AUTO_INCREMENT PRIMARY KEY,
  id_escola               INT NOT NULL,
  turma                   VARCHAR(50) NOT NULL,
  status                  ENUM('aberto','finalizado','reaberto') NOT NULL DEFAULT 'aberto',
  finalizado_por          INT NULL,
  finalizado_em           DATETIME NULL,
  nome_diretor            VARCHAR(200) NULL,
  matricula_diretor       VARCHAR(50) NULL,
  nome_professor          VARCHAR(200) NULL,
  matricula_professor     VARCHAR(50) NULL,
  reaberto_por            INT NULL,
  reaberto_em             DATETIME NULL,
  justificativa_reabertura TEXT NULL,
  UNIQUE KEY uk_escola_turma (id_escola, turma),
  INDEX idx_ft_status (status),
  CONSTRAINT fk_ft_escola FOREIGN KEY (id_escola)
    REFERENCES sipre_escolas(id_escola) ON DELETE CASCADE,
  CONSTRAINT fk_ft_finaliza FOREIGN KEY (finalizado_por)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL,
  CONSTRAINT fk_ft_reabre FOREIGN KEY (reaberto_por)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ===== Colunas de responsável SIPRE em fechamento_escola =====
SET @sql := (SELECT IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sipre_fechamento_escola'
      AND COLUMN_NAME = 'nome_responsavel_sipre') = 0,
  'ALTER TABLE sipre_fechamento_escola
     ADD COLUMN nome_responsavel_sipre VARCHAR(200) NULL,
     ADD COLUMN matricula_responsavel_sipre VARCHAR(50) NULL',
  'SELECT "Colunas responsavel_sipre já existem" AS info'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ===== motivo da falta_muito (acompanhamento preenche) =====
SET @sql := (SELECT IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sipre_registros_censo'
      AND COLUMN_NAME = 'motivo_falta') = 0,
  'ALTER TABLE sipre_registros_censo
     ADD COLUMN motivo_falta TEXT NULL COMMENT "Justificativa preenchida pelo acompanhamento para falta_muito",
     ADD COLUMN baixa_frequencia_justificativa TEXT NULL COMMENT "Justificativa pro caso de baixa frequência prévia (média fev+mar < 75%)",
     ADD COLUMN baixa_frequencia_verificada BOOLEAN NOT NULL DEFAULT FALSE',
  'SELECT "Colunas motivo/baixa_frequencia já existem" AS info'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ===== Coluna calculada de baixa frequência prévia em estudantes_base =====
-- Calculada a partir das colunas presenca_fev e presenca_mar (que vieram do CSV)
SET @sql := (SELECT IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sipre_estudantes_base'
      AND COLUMN_NAME = 'media_freq_calculada') = 0,
  'ALTER TABLE sipre_estudantes_base
     ADD COLUMN media_freq_calculada DECIMAL(5,2) NULL COMMENT "Média de presenca_fev e presenca_mar (calculada na importação ou manualmente)",
     ADD INDEX idx_media_freq (media_freq_calculada)',
  'SELECT "Coluna media_freq_calculada já existe" AS info'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ===== Recalcular a média_freq pra todos os estudantes existentes =====
-- Função PHP-like em SQL pra extrair o número de strings tipo "83,33%" ou "0,00%"
UPDATE sipre_estudantes_base
SET media_freq_calculada = (
  CASE
    WHEN presenca_fev IS NOT NULL AND presenca_fev != '' AND
         presenca_mar IS NOT NULL AND presenca_mar != ''
    THEN (
      CAST(REPLACE(REPLACE(REPLACE(presenca_fev, '%', ''), ',', '.'), ' ', '') AS DECIMAL(5,2)) +
      CAST(REPLACE(REPLACE(REPLACE(presenca_mar, '%', ''), ',', '.'), ' ', '') AS DECIMAL(5,2))
    ) / 2
    WHEN presenca_fev IS NOT NULL AND presenca_fev != ''
    THEN CAST(REPLACE(REPLACE(REPLACE(presenca_fev, '%', ''), ',', '.'), ' ', '') AS DECIMAL(5,2))
    WHEN presenca_mar IS NOT NULL AND presenca_mar != ''
    THEN CAST(REPLACE(REPLACE(REPLACE(presenca_mar, '%', ''), ',', '.'), ' ', '') AS DECIMAL(5,2))
    ELSE NULL
  END
)
WHERE media_freq_calculada IS NULL;
