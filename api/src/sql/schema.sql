-- =====================================================
-- SIPRE - Sistema de Identificação da Presença Escolar
-- Schema MySQL 8+ (utf8mb4)
-- =====================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ---------- 11.1 usuarios ----------
CREATE TABLE IF NOT EXISTS sipre_usuarios (
  id_usuario   INT AUTO_INCREMENT PRIMARY KEY,
  nome         VARCHAR(200) NOT NULL,
  email        VARCHAR(200) NOT NULL UNIQUE,
  senha_hash   VARCHAR(255) NOT NULL,
  perfil       ENUM('admin','acompanhamento') NOT NULL,
  ativo        BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_usuarios_email (email),
  INDEX idx_usuarios_perfil (perfil)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 11.2 escolas ----------
CREATE TABLE IF NOT EXISTS sipre_escolas (
  id_escola             INT AUTO_INCREMENT PRIMARY KEY,
  codigo_escola         VARCHAR(50) NULL,
  nome_escola           VARCHAR(255) NOT NULL UNIQUE,
  email_institucional   VARCHAR(200) NULL,
  ativa                 BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em             DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_escolas_codigo (codigo_escola)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 11.3 usuario_escola ----------
CREATE TABLE IF NOT EXISTS sipre_usuario_escola (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario  INT NOT NULL,
  id_escola   INT NOT NULL,
  criado_em   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_usuario_escola (id_usuario, id_escola),
  CONSTRAINT fk_ue_usuario FOREIGN KEY (id_usuario)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE CASCADE,
  CONSTRAINT fk_ue_escola FOREIGN KEY (id_escola)
    REFERENCES sipre_escolas(id_escola) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 11.4 estudantes_base ----------
-- Inclui campos do doc + campos reais do CSV (cor/raça, sexo,
-- presenças mensais, frequência do trimestre).
CREATE TABLE IF NOT EXISTS sipre_estudantes_base (
  id_estudante         INT AUTO_INCREMENT PRIMARY KEY,
  cpf                  VARCHAR(14) NULL,
  nome_completo        VARCHAR(255) NOT NULL,
  data_nascimento      DATE NULL,
  nome_responsavel     VARCHAR(255) NULL,
  id_escola            INT NOT NULL,
  ano_escolaridade     VARCHAR(50) NULL,
  turma_original       VARCHAR(50) NOT NULL,
  situacao_base        VARCHAR(100) NULL,
  pcd_base             ENUM('sim','nao','nao_informado') NOT NULL DEFAULT 'nao_informado',
  origem_base          VARCHAR(100) NULL,
  -- Campos extras vindos do CSV real
  cor_raca             VARCHAR(50) NULL,
  sexo                 VARCHAR(20) NULL,
  presenca_fev         VARCHAR(20) NULL,
  presenca_mar         VARCHAR(20) NULL,
  frequencia_1tri      VARCHAR(50) NULL,
  criado_em            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_eb_escola (id_escola),
  INDEX idx_eb_turma (id_escola, turma_original),
  INDEX idx_eb_nome (nome_completo),
  INDEX idx_eb_cpf (cpf),
  CONSTRAINT fk_eb_escola FOREIGN KEY (id_escola)
    REFERENCES sipre_escolas(id_escola) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 11.5 registros_censo ----------
-- Um registro por estudante (id_estudante UNIQUE, exceto novos onde é NULL).
-- Para alunos novos, copiamos os campos básicos pra cá.
CREATE TABLE IF NOT EXISTS sipre_registros_censo (
  id_registro                   INT AUTO_INCREMENT PRIMARY KEY,
  id_estudante                  INT NULL,
  id_escola                     INT NOT NULL,
  ano_escolaridade              VARCHAR(50) NULL,
  turma_original                VARCHAR(50) NULL,
  turma_informada_censo         VARCHAR(50) NULL,
  situacao_censo                ENUM(
                                  'presente',
                                  'ausente',
                                  'falta_muito',
                                  'nunca_frequentou',
                                  'remanejado_turma',
                                  'transferido_escola'
                                ) NOT NULL,
  -- Específicos de "falta muito"
  qtd_faltas_periodo            INT NULL,
  faltas_consecutivas           BOOLEAN NULL,
  -- Aluno novo
  estudante_novo                BOOLEAN NOT NULL DEFAULT FALSE,
  confirmado_presencialmente    BOOLEAN NOT NULL DEFAULT TRUE,
  -- Cópia dos dados do estudante novo (id_estudante = NULL)
  novo_nome_completo            VARCHAR(255) NULL,
  novo_data_nascimento          DATE NULL,
  novo_nome_responsavel         VARCHAR(255) NULL,
  novo_cpf                      VARCHAR(14) NULL,
  -- PcD / laudo
  pcd_censo                     ENUM('sim','nao','nao_informado') NOT NULL DEFAULT 'nao_informado',
  possui_laudo                  ENUM('sim','nao','nao_informado') NOT NULL DEFAULT 'nao_informado',
  -- Caso para conferência (calculado, mas materializado)
  caso_conferencia              BOOLEAN NOT NULL DEFAULT FALSE,
  observacoes                   TEXT NULL,
  -- Auditoria
  id_usuario_registro           INT NOT NULL,
  registrado_em                 DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em                 DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                                ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_estudante (id_estudante),
  INDEX idx_rc_escola (id_escola),
  INDEX idx_rc_situacao (situacao_censo),
  INDEX idx_rc_conferencia (caso_conferencia),
  INDEX idx_rc_novo (estudante_novo),
  CONSTRAINT fk_rc_estudante FOREIGN KEY (id_estudante)
    REFERENCES sipre_estudantes_base(id_estudante) ON DELETE CASCADE,
  CONSTRAINT fk_rc_escola FOREIGN KEY (id_escola)
    REFERENCES sipre_escolas(id_escola) ON DELETE RESTRICT,
  CONSTRAINT fk_rc_usuario FOREIGN KEY (id_usuario_registro)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 11.6 recursos_avaliacao ----------
CREATE TABLE IF NOT EXISTS sipre_recursos_avaliacao (
  id_recurso    INT AUTO_INCREMENT PRIMARY KEY,
  nome_recurso  VARCHAR(150) NOT NULL UNIQUE,
  ativo         BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 11.7 estudante_recurso ----------
CREATE TABLE IF NOT EXISTS sipre_estudante_recurso (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  id_registro  INT NOT NULL,
  id_recurso   INT NOT NULL,
  UNIQUE KEY uk_registro_recurso (id_registro, id_recurso),
  CONSTRAINT fk_er_registro FOREIGN KEY (id_registro)
    REFERENCES sipre_registros_censo(id_registro) ON DELETE CASCADE,
  CONSTRAINT fk_er_recurso FOREIGN KEY (id_recurso)
    REFERENCES sipre_recursos_avaliacao(id_recurso) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 11.8 fechamento_escola ----------
CREATE TABLE IF NOT EXISTS sipre_fechamento_escola (
  id_fechamento            INT AUTO_INCREMENT PRIMARY KEY,
  id_escola                INT NOT NULL UNIQUE,
  status                   ENUM('aberto','finalizado','reaberto') NOT NULL DEFAULT 'aberto',
  finalizado_por           INT NULL,
  finalizado_em            DATETIME NULL,
  confirmado_diretor       BOOLEAN NOT NULL DEFAULT FALSE,
  nome_diretor             VARCHAR(200) NULL,
  matricula_diretor        VARCHAR(50) NULL,
  confirmado_em            DATETIME NULL,
  reaberto_por             INT NULL,
  reaberto_em              DATETIME NULL,
  justificativa_reabertura TEXT NULL,
  CONSTRAINT fk_fe_escola FOREIGN KEY (id_escola)
    REFERENCES sipre_escolas(id_escola) ON DELETE CASCADE,
  CONSTRAINT fk_fe_finalizou FOREIGN KEY (finalizado_por)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL,
  CONSTRAINT fk_fe_reabriu FOREIGN KEY (reaberto_por)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------- 11.9 logs_auditoria ----------
CREATE TABLE IF NOT EXISTS sipre_logs_auditoria (
  id_log               BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_usuario           INT NULL,
  tabela_afetada       VARCHAR(100) NOT NULL,
  id_registro_afetado  VARCHAR(50) NULL,
  acao                 ENUM('criacao','edicao','exclusao','reabertura','finalizacao','login') NOT NULL,
  valor_anterior       JSON NULL,
  valor_novo           JSON NULL,
  data_hora            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_log_usuario (id_usuario),
  INDEX idx_log_tabela (tabela_afetada),
  INDEX idx_log_data (data_hora),
  CONSTRAINT fk_log_usuario FOREIGN KEY (id_usuario)
    REFERENCES sipre_usuarios(id_usuario) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;
