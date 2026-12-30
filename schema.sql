CREATE TABLE IF NOT EXISTS lancamentos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL,
  centavos INTEGER NOT NULL,
  categoria TEXT NOT NULL,
  descricao TEXT,
  data TEXT NOT NULL,
  original TEXT,
  msg_id TEXT
);
CREATE TABLE IF NOT EXISTS processadas (id TEXT PRIMARY KEY);
