-- =====================================================================
-- DayT V11 Migration: Couple Disconnect 30-Day Purge & Diary Visibility Split
-- =====================================================================

ALTER TABLE couples
    ADD COLUMN IF NOT EXISTS member_a_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS member_b_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS disconnected_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS purge_scheduled_at TIMESTAMPTZ NULL;

-- Backfill member_a_id / member_b_id for existing connected/pending couples
WITH ranked_members AS (
    SELECT
        couple_id,
        MIN(id) AS first_user_id,
        CASE WHEN COUNT(*) > 1 THEN MAX(id) ELSE NULL END AS second_user_id
    FROM users
    WHERE couple_id IS NOT NULL
    GROUP BY couple_id
)
UPDATE couples c
SET member_a_id = rm.first_user_id,
    member_b_id = rm.second_user_id
FROM ranked_members rm
WHERE c.id = rm.couple_id
  AND c.member_a_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_couples_purge_scheduled
    ON couples (status, purge_scheduled_at);

ALTER TABLE diaries
    ADD COLUMN IF NOT EXISTS visibility VARCHAR(20) NOT NULL DEFAULT 'PERSONAL';

UPDATE diaries
SET visibility = 'SHARED'
WHERE couple_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_diaries_visibility_author
    ON diaries (visibility, author_id);

CREATE INDEX IF NOT EXISTS idx_diaries_couple_visibility
    ON diaries (couple_id, visibility);

