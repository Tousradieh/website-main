CREATE TABLE hammasir_features (
  feature TEXT PRIMARY KEY CHECK (feature IN ('campaign', 'strategy')),
  enabled INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1))
);

INSERT INTO hammasir_features (feature) VALUES ('campaign'), ('strategy');
