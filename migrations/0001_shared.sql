-- Shared by all visitors. What a visitor does is stored in their own Durable
-- Object database, not here.

-- Genuine model responses, found by a hash of the model and its exact input. A
-- response can quote the document it is about, but names no visitor.
CREATE TABLE inference_cache (
  key           TEXT PRIMARY KEY,
  model         TEXT NOT NULL,
  output        TEXT NOT NULL,
  input_tokens  INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  neurons       REAL NOT NULL,
  latency_ms    INTEGER NOT NULL,
  computed_at   TEXT NOT NULL
) WITHOUT ROWID;

-- Daily ledger that keeps the demo inside the free Workers AI allowance.
CREATE TABLE ai_usage (
  day     TEXT NOT NULL,
  scope   TEXT NOT NULL,            -- 'global', a workspace id hash or a daily network hash
  neurons REAL NOT NULL DEFAULT 0,
  calls   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, scope)
) WITHOUT ROWID;
