-- =====================================================================
-- DayT V9: Persist Google Places price lookup timestamp on places
-- Ensures a place is queried at most once even if Google returns no price
-- or Redis cache expires/resets.
-- =====================================================================

ALTER TABLE places
    ADD COLUMN IF NOT EXISTS google_price_checked_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_places_google_price_checked_at
    ON places (google_price_checked_at)
    WHERE google_price_checked_at IS NULL;

