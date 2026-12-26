CREATE TABLE assignment_blocks (
  cohort TEXT PRIMARY KEY NOT NULL CHECK (cohort IN ('formal','pilot')),
  remaining TEXT NOT NULL CHECK(length(remaining) BETWEEN 1 AND 4)
);
