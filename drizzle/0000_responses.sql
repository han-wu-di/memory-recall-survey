CREATE TABLE responses (
  token TEXT PRIMARY KEY NOT NULL,
  cohort TEXT NOT NULL CHECK(cohort IN ('formal','pilot')),
  arm TEXT NOT NULL CHECK(arm IN ('A','B')),
  started INTEGER NOT NULL,
  submitted INTEGER,
  payload TEXT,
  CHECK((submitted IS NULL) = (payload IS NULL))
);
--> statement-breakpoint
CREATE INDEX responses_by_cohort ON responses(cohort,submitted);
--> statement-breakpoint
CREATE TABLE settings (
  cohort TEXT PRIMARY KEY NOT NULL CHECK(cohort IN ('formal','pilot')),
  paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1)),
  quota INTEGER NOT NULL DEFAULT 60 CHECK(quota BETWEEN 1 AND 2000)
);