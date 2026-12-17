-- =====================================================================
-- DayT Verifiable Daily Missions Migration (V12)
-- Adds mission_code for server-verified daily missions
-- =====================================================================

ALTER TABLE daily_missions
    ADD COLUMN IF NOT EXISTS mission_code VARCHAR(50);

UPDATE daily_missions
SET is_active = FALSE
WHERE mission_code IS NULL;

DELETE FROM couple_mission_logs
WHERE is_completed = FALSE
  AND mission_id IN (SELECT id FROM daily_missions WHERE mission_code IS NULL);

INSERT INTO daily_missions (mission_code, title, description, reward_exp, is_active)
SELECT v.mission_code, v.title, v.description, v.reward_exp, TRUE
FROM (VALUES
    ('PROXIMITY_MEET_1MIN', '연인과 300m 이내에서 1분 이상 위치 확인하기', '두 사람이 만남 인증을 켜고 300m 이내에서 1분 이상 함께 머무르면 달성할 수 있어요.', 20),
    ('PROXIMITY_WALK_3MIN', '가까이서 3분 이상 함께 데이트 이어가기', '커플 근접 인증 상태를 3분(180초) 이상 유지하면 추가 성장 경험치를 받을 수 있어요.', 25),
    ('SHARED_COURSE_TODAY', '둘이 함께 볼 공유 데이트 코스 만들기', '코스 메이커에서 공유 코스로 새 코스를 저장하면 자동으로 달성 조건이 채워져요.', 20),
    ('SHARED_DIARY_TODAY', '오늘 함께 남긴 공유 데이트 일기 작성하기', '일기장의 공유 일기 영역에 오늘의 데이트 기록을 남기면 달성할 수 있어요.', 20),
    ('SHARED_DIARY_PHOTO_TODAY', '오늘 데이트 사진이 담긴 공유 일기 남기기', '오늘 작성한 공유 일기에 1장 이상의 사진을 첨부해 추억을 남겨보세요.', 25)
) AS v(mission_code, title, description, reward_exp)
WHERE NOT EXISTS (
    SELECT 1 FROM daily_missions dm WHERE dm.mission_code = v.mission_code
);

