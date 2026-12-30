-- Rows that workspaces wrote to their own databases today. The free plan allows
-- 100,000 a day for all visitors together, so each visitor gets a share.
CREATE TABLE write_usage (
  day   TEXT NOT NULL,
  scope TEXT NOT NULL,              -- 'global', a workspace id hash or a daily network hash
  rows  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, scope)
) WITHOUT ROWID;

-- Answers about documents that visitors upload are deleted after 30 days. Those
-- about the synthetic history have no date and stay.
ALTER TABLE inference_cache ADD COLUMN expires_at TEXT;
CREATE INDEX inference_cache_expiry ON inference_cache (expires_at) WHERE expires_at IS NOT NULL;
