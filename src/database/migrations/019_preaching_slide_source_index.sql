-- 019_preaching_slide_source_index.sql
-- Conserva el índice origen en original.untouched.pptx al duplicar o insertar diapositivas

ALTER TABLE preaching_slides ADD COLUMN source_slide_index INTEGER;

UPDATE preaching_slides
SET source_slide_index = slide_index
WHERE source_slide_index IS NULL;

