-- Migração legada da v1 para a v2 (mantenha apenas para bancos criados antes da v2).
-- Execute uma única vez; para bancos novos use schema.sql.
ALTER TABLE lancamentos ADD COLUMN produto TEXT;
ALTER TABLE lancamentos ADD COLUMN pct_cdi REAL;
CREATE TABLE IF NOT EXISTS cartoes (
  nome TEXT PRIMARY KEY COLLATE NOCASE,
  dia INTEGER NOT NULL,
  antecedencia INTEGER NOT NULL DEFAULT 3
);
