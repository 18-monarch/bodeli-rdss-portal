-- Add a per-account portal language preference.
-- Excel exports intentionally remain standardized in English.
ALTER TABLE public.user_access
  ADD COLUMN IF NOT EXISTS preferred_language text NOT NULL DEFAULT 'en'
  CHECK (preferred_language IN ('en', 'hi', 'gu'));
