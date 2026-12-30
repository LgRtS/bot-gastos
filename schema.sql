-- Schema consolidado (v5) para instalações novas.
-- Se você já usa o banco da v4, execute apenas atualizacao_v5.sql.
-- Se você ainda está na v3, execute atualizacao_v4.sql e depois atualizacao_v5.sql.

CREATE TABLE IF NOT EXISTS lancamentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('gasto', 'receita', 'investimento', 'saldo', 'resgate')),
  centavos INTEGER NOT NULL CHECK (centavos > 0),
  categoria TEXT NOT NULL,
  descricao TEXT,
  data TEXT NOT NULL,
  original TEXT,
  msg_id TEXT,
  produto TEXT,
  produto_chave TEXT,
  pct_cdi REAL CHECK (pct_cdi IS NULL OR pct_cdi > 0)
);

CREATE TABLE IF NOT EXISTS cartoes (
  nome TEXT PRIMARY KEY COLLATE NOCASE,
  nome_chave TEXT UNIQUE,
  dia INTEGER NOT NULL CHECK (dia BETWEEN 1 AND 31),
  antecedencia INTEGER NOT NULL DEFAULT 3 CHECK (antecedencia BETWEEN 0 AND 20)
);

CREATE TABLE IF NOT EXISTS orcamentos (
  categoria_chave TEXT PRIMARY KEY,
  categoria TEXT NOT NULL,
  categorias_json TEXT,
  limite_centavos INTEGER NOT NULL CHECK (limite_centavos > 0)
);

CREATE TABLE IF NOT EXISTS processadas (
  id TEXT PRIMARY KEY,
  criada_em TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_lancamentos_data_tipo ON lancamentos (data, tipo);
CREATE INDEX IF NOT EXISTS idx_lancamentos_tipo_data ON lancamentos (tipo, data);
CREATE INDEX IF NOT EXISTS idx_lancamentos_produto_chave ON lancamentos (produto_chave, id);
CREATE INDEX IF NOT EXISTS idx_processadas_criada_em ON processadas (criada_em);
