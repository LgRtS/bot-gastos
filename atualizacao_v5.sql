-- Migração da v4 para a v5: adiciona suporte a orçamentos conjuntos (múltiplas categorias).
-- Execute uma única vez se a tabela orcamentos já existir sem a coluna categorias_json.
-- Para instalações novas, execute somente schema.sql.

ALTER TABLE orcamentos ADD COLUMN categorias_json TEXT;

UPDATE orcamentos
SET categorias_json = json_array(categoria_chave)
WHERE categorias_json IS NULL;
