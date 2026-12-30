-- Migração da v2 para a v3 (execute apenas se já rodou o schema.sql antigo e o atualizacao.sql).
-- Para instalações novas, execute somente schema.sql.

ALTER TABLE lancamentos ADD COLUMN produto_chave TEXT;
ALTER TABLE cartoes ADD COLUMN nome_chave TEXT;
ALTER TABLE processadas ADD COLUMN criada_em TEXT;

UPDATE processadas SET criada_em = datetime('now') WHERE criada_em IS NULL;

CREATE INDEX IF NOT EXISTS idx_lancamentos_data_tipo ON lancamentos (data, tipo);
CREATE INDEX IF NOT EXISTS idx_lancamentos_tipo_data ON lancamentos (tipo, data);
CREATE INDEX IF NOT EXISTS idx_lancamentos_produto_chave ON lancamentos (produto_chave, id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cartoes_nome_chave ON cartoes (nome_chave);
CREATE INDEX IF NOT EXISTS idx_processadas_criada_em ON processadas (criada_em);
