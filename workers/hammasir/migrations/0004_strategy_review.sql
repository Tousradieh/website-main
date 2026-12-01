-- Existing personnel receive no draft access. Grants are managed in the personnel editor.
ALTER TABLE employees ADD COLUMN strategy_reviewer INTEGER NOT NULL DEFAULT 0 CHECK (strategy_reviewer IN (0, 1));
