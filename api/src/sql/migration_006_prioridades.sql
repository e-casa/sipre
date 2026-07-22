-- Migration 006: melhorias prioritárias do ciclo 2026
-- Cadastro simplificado, múltiplas deficiências, frequência, movimentações e pendências.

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

SET @sql := (SELECT IF(
  (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'sipre_registros_censo'
      AND COLUMN_NAME = 'cadastro_status') = 0,
  'ALTER TABLE sipre_registros_censo
     ADD COLUMN cadastro_status ENUM("completo","incompleto") NOT NULL DEFAULT "completo",
     ADD COLUMN novo_matricula VARCHAR(50) NULL,
     ADD COLUMN cpf_tipo ENUM("estudante","responsavel","nao_informado") NOT NULL DEFAULT "nao_informado",
     ADD COLUMN periodo_ausencia VARCHAR(100) NULL,
     ADD COLUMN documento_comprobatorio ENUM("sim","nao","nao_informado") NOT NULL DEFAULT "nao_informado",
     ADD COLUMN necessita_conferencia_escola BOOLEAN NOT NULL DEFAULT FALSE,
     ADD COLUMN validado_direcao BOOLEAN NOT NULL DEFAULT FALSE,
     ADD COLUMN atendimento_domiciliar_inicio DATE NULL,
     ADD COLUMN atendimento_domiciliar_motivo VARCHAR(255) NULL,
     ADD COLUMN atendimento_domiciliar_responsavel VARCHAR(255) NULL,
     ADD COLUMN condicao_investigacao BOOLEAN NOT NULL DEFAULT FALSE,
     ADD COLUMN observacao_educacao_especial TEXT NULL,
     ADD COLUMN frequenta_aee ENUM("sim","nao","nao_informado") NOT NULL DEFAULT "nao_informado",
     ADD COLUMN possui_profissional_apoio ENUM("sim","nao","nao_informado") NOT NULL DEFAULT "nao_informado",
     ADD COLUMN chave_cliente CHAR(36) NULL,
     ADD UNIQUE KEY uk_rc_chave_cliente (chave_cliente)',
  'SELECT "Colunas prioritárias já existem" AS info'
));
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS sipre_registro_deficiencia (
  id_registro     INT NOT NULL,
  id_tipo         TINYINT NOT NULL,
  criado_em       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_registro, id_tipo),
  CONSTRAINT fk_rd_registro FOREIGN KEY (id_registro)
    REFERENCES sipre_registros_censo(id_registro) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sipre_movimentacoes_estudante (
  id_movimentacao       BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_estudante          INT NOT NULL,
  tipo                  ENUM('remanejamento','transferencia_rede','transferencia_externa','transferencia_pendente') NOT NULL,
  id_escola_origem      INT NOT NULL,
  turma_origem          VARCHAR(50) NULL,
  turno_origem          VARCHAR(50) NULL,
  id_escola_destino     INT NULL,
  turma_destino         VARCHAR(50) NULL,
  turno_destino         VARCHAR(50) NULL,
  data_movimentacao     DATE NOT NULL,
  motivo                TEXT NOT NULL,
  status_recebimento    ENUM('nao_se_aplica','pendente','confirmado','recusado') NOT NULL DEFAULT 'nao_se_aplica',
  confirmado_por        INT NULL,
  confirmado_em         DATETIME NULL,
  id_usuario_registro   INT NOT NULL,
  criado_em             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_mov_estudante (id_estudante),
  INDEX idx_mov_destino (id_escola_destino, status_recebimento),
  CONSTRAINT fk_mov_estudante FOREIGN KEY (id_estudante)
    REFERENCES sipre_estudantes_base(id_estudante) ON DELETE RESTRICT,
  CONSTRAINT fk_mov_escola_origem FOREIGN KEY (id_escola_origem)
    REFERENCES sipre_escolas(id_escola) ON DELETE RESTRICT,
  CONSTRAINT fk_mov_escola_destino FOREIGN KEY (id_escola_destino)
    REFERENCES sipre_escolas(id_escola) ON DELETE RESTRICT,
  CONSTRAINT fk_mov_usuario FOREIGN KEY (id_usuario_registro)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE RESTRICT,
  CONSTRAINT fk_mov_confirmou FOREIGN KEY (confirmado_por)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sipre_pendencias (
  id_pendencia           BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_escola              INT NOT NULL,
  id_estudante           INT NULL,
  id_registro            INT NULL,
  categoria              VARCHAR(60) NOT NULL,
  titulo                 VARCHAR(200) NOT NULL,
  descricao              TEXT NULL,
  status                 ENUM('aberta','em_analise','devolvida_escola','resolvida','cancelada') NOT NULL DEFAULT 'aberta',
  prioridade             ENUM('baixa','normal','alta','critica') NOT NULL DEFAULT 'normal',
  id_responsavel         INT NULL,
  prazo                  DATE NULL,
  encaminhamento         TEXT NULL,
  resolucao              TEXT NULL,
  criado_por             INT NOT NULL,
  criado_em              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  resolvido_em           DATETIME NULL,
  INDEX idx_pend_escola_status (id_escola, status),
  INDEX idx_pend_responsavel (id_responsavel, status),
  INDEX idx_pend_categoria (categoria),
  CONSTRAINT fk_pend_escola FOREIGN KEY (id_escola)
    REFERENCES sipre_escolas(id_escola) ON DELETE RESTRICT,
  CONSTRAINT fk_pend_estudante FOREIGN KEY (id_estudante)
    REFERENCES sipre_estudantes_base(id_estudante) ON DELETE SET NULL,
  CONSTRAINT fk_pend_registro FOREIGN KEY (id_registro)
    REFERENCES sipre_registros_censo(id_registro) ON DELETE SET NULL,
  CONSTRAINT fk_pend_responsavel FOREIGN KEY (id_responsavel)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL,
  CONSTRAINT fk_pend_criador FOREIGN KEY (criado_por)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS sipre_pendencia_historico (
  id_historico    BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_pendencia    BIGINT NOT NULL,
  id_usuario      INT NOT NULL,
  status_anterior VARCHAR(30) NULL,
  status_novo     VARCHAR(30) NOT NULL,
  observacao      TEXT NULL,
  criado_em       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_ph_pendencia (id_pendencia, criado_em),
  CONSTRAINT fk_ph_pendencia FOREIGN KEY (id_pendencia)
    REFERENCES sipre_pendencias(id_pendencia) ON DELETE CASCADE,
  CONSTRAINT fk_ph_usuario FOREIGN KEY (id_usuario)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SELECT 'Migration 006 OK' AS status;
