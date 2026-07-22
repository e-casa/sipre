-- Migration 002: campos detalhados de PcD
-- Idempotente: pode rodar várias vezes sem quebrar.

-- Tipo de deficiência (Censo MEC) e dados de apoio pedagógico
SET @sql := (SELECT IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sipre_registros_censo'
      AND COLUMN_NAME = 'tipo_deficiencia') = 0,
  'ALTER TABLE sipre_registros_censo
     ADD COLUMN tipo_deficiencia TINYINT NULL COMMENT "0=NI, 1=Baixa visão, 2=Visão monocular, 3=Cegueira, 4=Def. auditiva, 5=Surdez, 6=Surdocegueira, 7=Def. física, 8=Def. intelectual, 9=TEA, 10=Altas habilidades, 11=Não possui",
     ADD COLUMN possui_pei ENUM("sim","nao","nao_informado") NOT NULL DEFAULT "nao_informado",
     ADD COLUMN professor_apoio VARCHAR(200) NULL,
     ADD COLUMN pcd_adicionado_por_usuario BOOLEAN NOT NULL DEFAULT FALSE COMMENT "TRUE quando usuário marcou PcD que não estava na base"',
  'SELECT "Colunas PcD já existem" AS info'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
