ALTER TABLE places
    ADD COLUMN IF NOT EXISTS naver_recent_ratio DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS naver_comment_top BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_places_naver_comment_top
    ON places (naver_comment_top)
    WHERE naver_comment_top = TRUE;

