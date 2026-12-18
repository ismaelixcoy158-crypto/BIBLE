-- 018_preaching_slide_editor.sql
-- Soporte no destructivo para edición en vivo de diapositivas en Predicación

ALTER TABLE preaching_slides ADD COLUMN base_image_path TEXT;
ALTER TABLE preaching_slides ADD COLUMN overlays_json TEXT;
ALTER TABLE preaching_slides ADD COLUMN ppt_shapes_json TEXT;

-- Respaldar la imagen base original en las diapositivas ya existentes
UPDATE preaching_slides
SET base_image_path = slide_image_path
WHERE base_image_path IS NULL;

