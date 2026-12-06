-- One row per day, page and source: how many times that page was shown. Nothing about the visitor.
-- src: direct | app | site | the referring host (google.com) | other   (worker/hit.js)
CREATE TABLE hits (
  day TEXT NOT NULL,
  path TEXT NOT NULL,
  src TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, path, src)
) WITHOUT ROWID;
