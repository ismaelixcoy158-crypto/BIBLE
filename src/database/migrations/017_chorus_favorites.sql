-- BIBLE: 017_chorus_favorites.sql
-- Añade la columna is_favorite e índice para consultar y buscar rápidamente coros favoritos

ALTER TABLE choruses ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_choruses_favorite ON choruses(is_favorite, title);

