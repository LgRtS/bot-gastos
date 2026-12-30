-- Migração da v3 para a v4: adiciona orçamentos mensais por categoria.
-- Seguro para executar mais de uma vez (CREATE TABLE IF NOT EXISTS).
-- Para instalações novas, execute somente schema.sql.

CREATE TABLE IF NOT EXISTS orcamentos (
  categoria_chave TEXT PRIMARY KEY,
  categoria TEXT NOT NULL,
  limite_centavos INTEGER NOT NULL CHECK (limite_centavos > 0)
);
