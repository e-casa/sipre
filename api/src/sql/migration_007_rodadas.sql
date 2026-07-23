-- Migration 007: rodadas históricas e comparação entre censos presenciais.
-- A tabela operacional continua representando a rodada ativa. Ao iniciar uma
-- nova rodada, a API arquiva uma fotografia completa antes de limpar a coleta.

CREATE TABLE IF NOT EXISTS sipre_rodadas (
  id_rodada          INT AUTO_INCREMENT PRIMARY KEY,
  nome               VARCHAR(150) NOT NULL,
  data_referencia    DATE NOT NULL,
  status             ENUM('ativa','encerrada') NOT NULL DEFAULT 'ativa',
  observacoes        TEXT NULL,
  criado_por         INT NULL,
  criado_em          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  encerrado_por      INT NULL,
  encerrado_em       DATETIME NULL,
  total_registros    INT NOT NULL DEFAULT 0,
  INDEX idx_rodada_status (status),
  CONSTRAINT fk_rodada_criador FOREIGN KEY (criado_por)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL,
  CONSTRAINT fk_rodada_encerrador FOREIGN KEY (encerrado_por)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sipre_rodada_registros (
  id_snapshot              BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_rodada                INT NOT NULL,
  id_registro_origem       INT NOT NULL,
  id_estudante             INT NULL,
  id_escola                INT NOT NULL,
  nome_escola              VARCHAR(255) NULL,
  cpf                      VARCHAR(20) NULL,
  nome_completo            VARCHAR(255) NOT NULL,
  data_nascimento          DATE NULL,
  ano_escolaridade         VARCHAR(50) NULL,
  turma_original           VARCHAR(50) NULL,
  turma_informada_censo    VARCHAR(50) NULL,
  situacao_censo           VARCHAR(60) NOT NULL,
  estudante_novo           BOOLEAN NOT NULL DEFAULT FALSE,
  pcd_censo                VARCHAR(20) NULL,
  possui_laudo             VARCHAR(20) NULL,
  caso_conferencia         BOOLEAN NOT NULL DEFAULT FALSE,
  dados_json               JSON NOT NULL,
  arquivado_em             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_snapshot_registro (id_rodada, id_registro_origem),
  INDEX idx_snapshot_rodada_estudante (id_rodada, id_estudante),
  INDEX idx_snapshot_rodada_nome (id_rodada, nome_completo),
  INDEX idx_snapshot_rodada_escola (id_rodada, id_escola),
  CONSTRAINT fk_snapshot_rodada FOREIGN KEY (id_rodada)
    REFERENCES sipre_rodadas(id_rodada) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO sipre_rodadas (nome, data_referencia, status, observacoes)
SELECT '1ª rodada presencial', CURDATE(), 'ativa',
       'Rodada inicial criada automaticamente ao habilitar o histórico.'
WHERE NOT EXISTS (SELECT 1 FROM sipre_rodadas);

SELECT 'Migration 007 OK' AS status;
