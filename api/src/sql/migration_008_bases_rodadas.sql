-- Migration 008: base de estudantes versionada por rodada.
-- Mantém um cadastro mestre, marca qual conjunto está ativo e preserva uma
-- fotografia auditável de cada arquivo importado para comparações futuras.

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sipre_estudantes_base'
      AND column_name = 'id_inep') = 0,
  'ALTER TABLE sipre_estudantes_base ADD COLUMN id_inep VARCHAR(20) NULL AFTER cpf, ADD UNIQUE KEY uk_eb_inep (id_inep)',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sipre_estudantes_base'
      AND column_name = 'tipo_deficiencia_base') = 0,
  'ALTER TABLE sipre_estudantes_base ADD COLUMN tipo_deficiencia_base VARCHAR(255) NULL AFTER pcd_base',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sipre_estudantes_base'
      AND column_name = 'possui_laudo_base') = 0,
  "ALTER TABLE sipre_estudantes_base ADD COLUMN possui_laudo_base ENUM('sim','nao','nao_informado') NOT NULL DEFAULT 'nao_informado' AFTER tipo_deficiencia_base",
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sipre_estudantes_base'
      AND column_name = 'ativo_base') = 0,
  'ALTER TABLE sipre_estudantes_base ADD COLUMN ativo_base BOOLEAN NOT NULL DEFAULT TRUE AFTER origem_base, ADD INDEX idx_eb_ativo (ativo_base)',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sipre_estudantes_base'
      AND column_name = 'id_rodada_base') = 0,
  'ALTER TABLE sipre_estudantes_base ADD COLUMN id_rodada_base INT NULL AFTER ativo_base, ADD INDEX idx_eb_rodada_base (id_rodada_base)',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sipre_rodadas'
      AND column_name = 'total_base') = 0,
  'ALTER TABLE sipre_rodadas ADD COLUMN total_base INT NOT NULL DEFAULT 0 AFTER total_registros',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(
  (SELECT COUNT(*) FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = 'sipre_rodadas'
      AND column_name = 'arquivo_base') = 0,
  'ALTER TABLE sipre_rodadas ADD COLUMN arquivo_base VARCHAR(255) NULL AFTER total_base, ADD COLUMN base_importada_em DATETIME NULL AFTER arquivo_base',
  'SELECT 1'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS sipre_rodada_estudantes (
  id_item                  BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_rodada                INT NOT NULL,
  linha_origem             INT NOT NULL,
  id_estudante             INT NULL,
  id_escola                INT NULL,
  codigo_escola            VARCHAR(30) NULL,
  nome_escola              VARCHAR(255) NOT NULL,
  id_inep                  VARCHAR(20) NULL,
  cpf                      VARCHAR(20) NULL,
  nome_completo            VARCHAR(255) NOT NULL,
  data_nascimento          DATE NULL,
  ano_escolaridade         VARCHAR(50) NULL,
  turma_original           VARCHAR(80) NULL,
  cor_raca                 VARCHAR(50) NULL,
  sexo                     VARCHAR(20) NULL,
  pcd_base                 VARCHAR(20) NULL,
  tipo_deficiencia         VARCHAR(255) NULL,
  nome_responsavel         VARCHAR(255) NULL,
  possui_laudo             VARCHAR(20) NULL,
  status_importacao        ENUM('historico','importado','duplicidade','erro') NOT NULL,
  motivo_status            VARCHAR(500) NULL,
  dados_json               JSON NOT NULL,
  criado_em                DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_rodada_linha (id_rodada, linha_origem),
  INDEX idx_re_rodada_estudante (id_rodada, id_estudante),
  INDEX idx_re_rodada_inep (id_rodada, id_inep),
  INDEX idx_re_rodada_cpf (id_rodada, cpf),
  INDEX idx_re_rodada_nome (id_rodada, nome_completo),
  INDEX idx_re_rodada_escola (id_rodada, id_escola),
  CONSTRAINT fk_re_rodada FOREIGN KEY (id_rodada)
    REFERENCES sipre_rodadas(id_rodada) ON DELETE CASCADE,
  CONSTRAINT fk_re_estudante FOREIGN KEY (id_estudante)
    REFERENCES sipre_estudantes_base(id_estudante) ON DELETE SET NULL,
  CONSTRAINT fk_re_escola FOREIGN KEY (id_escola)
    REFERENCES sipre_escolas(id_escola) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- A primeira rodada foi preservada antes desta tabela existir. Reconstituímos
-- sua base comparativa a partir do snapshot já arquivado, sem alterar o censo.
INSERT IGNORE INTO sipre_rodada_estudantes
  (id_rodada, linha_origem, id_estudante, id_escola, nome_escola, cpf,
   nome_completo, data_nascimento, ano_escolaridade, turma_original,
   pcd_base, possui_laudo, status_importacao, motivo_status, dados_json)
SELECT rr.id_rodada, rr.id_snapshot, rr.id_estudante, rr.id_escola,
       rr.nome_escola, rr.cpf, rr.nome_completo, rr.data_nascimento,
       rr.ano_escolaridade,
       COALESCE(rr.turma_informada_censo, rr.turma_original),
       rr.pcd_censo, rr.possui_laudo, 'historico',
       'Base reconstruída do snapshot da primeira rodada', rr.dados_json
  FROM sipre_rodada_registros rr;

UPDATE sipre_rodadas r
   SET r.total_base = (
     SELECT COUNT(*) FROM sipre_rodada_estudantes re
      WHERE re.id_rodada = r.id_rodada
        AND re.status_importacao IN ('historico','importado')
   )
 WHERE r.total_base = 0;

SELECT 'Migration 008 OK' AS status;
