-- =====================================================================
-- DayT V6: Add Naver Blog review volume, sponsored ratio, and quality score
-- Supports objective review-based quality ranking in CourseService & PlaceService
-- =====================================================================

ALTER TABLE places ADD COLUMN IF NOT EXISTS naver_blog_total INTEGER NULL;
ALTER TABLE places ADD COLUMN IF NOT EXISTS naver_sponsored_ratio DOUBLE PRECISION NULL;
ALTER TABLE places ADD COLUMN IF NOT EXISTS naver_quality_score DOUBLE PRECISION NULL;
ALTER TABLE places ADD COLUMN IF NOT EXISTS naver_checked_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_places_naver_quality
    ON places (naver_quality_score DESC NULLS LAST);

