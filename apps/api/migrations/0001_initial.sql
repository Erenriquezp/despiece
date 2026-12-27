-- Finished Reto runs. `id` is made up by the browser for each run and says nothing about the visitor.
CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  mission TEXT NOT NULL,
  hints INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  time_ms INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID;
-- In the order runs are ranked: fewer hints, then fewer attempts, then less time.
CREATE INDEX runs_ranking ON runs (mission, hints, attempts, time_ms);

-- Cameras behind a short link. `id` comes from the view, so the same view is always the same link.
CREATE TABLE shares (
  id TEXT PRIMARY KEY,
  view TEXT NOT NULL,
  used_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX shares_used ON shares (used_at);

-- How often each thing happened on each step, per day. Nothing ties two rows to one visitor.
CREATE TABLE step_counts (
  day TEXT NOT NULL,
  mission TEXT NOT NULL,
  mode TEXT NOT NULL,
  move TEXT NOT NULL,
  outcome TEXT NOT NULL,
  count INTEGER NOT NULL,
  PRIMARY KEY (day, mission, mode, move, outcome)
) WITHOUT ROWID;
