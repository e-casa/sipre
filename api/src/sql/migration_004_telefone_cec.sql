-- Migration 004: telefone_responsavel + sala_recursos + CEC + diretor presente

-- ===== telefone_responsavel em sipre_estudantes_base =====
SET @sql := (SELECT IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sipre_estudantes_base'
      AND COLUMN_NAME = 'telefone_responsavel') = 0,
  'ALTER TABLE sipre_estudantes_base
     ADD COLUMN telefone_responsavel VARCHAR(50) NULL',
  'SELECT "Coluna telefone_responsavel já existe" AS info'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ===== sala_recursos em sipre_registros_censo =====
SET @sql := (SELECT IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sipre_registros_censo'
      AND COLUMN_NAME = 'sala_recursos') = 0,
  "ALTER TABLE sipre_registros_censo
     ADD COLUMN sala_recursos ENUM('sim','nao','nao_informado') NOT NULL DEFAULT 'nao_informado'",
  'SELECT "Coluna sala_recursos já existe" AS info'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ===== nome_representante_cec + diretor_presente_censo em sipre_fechamento_escola =====
SET @sql := (SELECT IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sipre_fechamento_escola'
      AND COLUMN_NAME = 'nome_representante_cec') = 0,
  'ALTER TABLE sipre_fechamento_escola
     ADD COLUMN nome_representante_cec VARCHAR(200) NULL,
     ADD COLUMN diretor_presente_censo BOOLEAN NOT NULL DEFAULT TRUE',
  'SELECT "Colunas CEC/diretor já existem" AS info'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'Migration 004 OK ✅' AS status;
