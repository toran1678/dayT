-- =====================================================================
-- DayT Instant Proximity Mission Copy Update (V13)
-- =====================================================================

UPDATE daily_missions
SET title = '연인과 가까운 거리에서 만남 확인하기',
    description = '두 사람이 함께 ''함께 있어요''를 켜고 가까이 있음이 확인되면 바로 달성할 수 있어요.'
WHERE mission_code = 'PROXIMITY_MEET_1MIN';

