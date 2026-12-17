package com.dayt.domain.pet.cache;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;

import lombok.RequiredArgsConstructor;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/**
 * Ephemeral Redis store for 1-minute couple proximity verification.
 * Coordinates expire in 90 seconds and are never persisted to PostgreSQL.
 */
@Component
@RequiredArgsConstructor
public class MeetProximityRedisStore {

	public static final double MAX_ALLOWED_METERS = 300.0;
	public static final int REQUIRED_SECONDS = 0;
	private static final Duration PING_TTL = Duration.ofSeconds(90);
	private static final Duration STREAK_TTL = Duration.ofHours(24);
	private static final long MAX_PING_GAP_SECONDS = 120L;
	private static final String PING_KEY_PATTERN = "dayt:meet:ping:%d:%d";
	private static final String STREAK_KEY_PATTERN = "dayt:meet:streak:%d:%s";

	private final StringRedisTemplate redisTemplate;

	public ProximityEvaluation recordPing(
			Long coupleId,
			Long callerId,
			Long partnerId,
			double latitude,
			double longitude,
			LocalDate todaySeoul,
			Instant now
	) {
		String callerPayload = serializePing(latitude, longitude, now);
		redisTemplate.opsForValue().set(pingKey(coupleId, callerId), callerPayload, PING_TTL);

		PingSample callerPing = new PingSample(latitude, longitude, now);
		PingSample partnerPing = readPing(coupleId, partnerId);
		StreakRecord existingStreak = readStreak(coupleId, todaySeoul);

		Double distanceMeters = null;
		boolean withinRange = false;

		if (partnerPing != null) {
			distanceMeters = Math.round(haversineMeters(
					callerPing.latitude(),
					callerPing.longitude(),
					partnerPing.latitude(),
					partnerPing.longitude()
			) * 10.0) / 10.0;
			withinRange = distanceMeters <= MAX_ALLOWED_METERS;
		}

		StreakRecord nextStreak = updateStreak(coupleId, todaySeoul, existingStreak, withinRange, now);
		return new ProximityEvaluation(
				true,
				partnerPing != null,
				distanceMeters,
				withinRange,
				nextStreak.verifiedSeconds(),
				nextStreak.verified(),
				now
		);
	}

	public ProximityEvaluation readStatus(
			Long coupleId,
			Long callerId,
			Long partnerId,
			LocalDate todaySeoul
	) {
		PingSample callerPing = readPing(coupleId, callerId);
		PingSample partnerPing = readPing(coupleId, partnerId);
		StreakRecord streak = readStreak(coupleId, todaySeoul);

		Double distanceMeters = null;
		boolean withinRange = false;
		Instant lastPingAt = callerPing != null ? callerPing.pingedAt() : null;
		if (callerPing != null && partnerPing != null) {
			distanceMeters = Math.round(haversineMeters(
					callerPing.latitude(),
					callerPing.longitude(),
					partnerPing.latitude(),
					partnerPing.longitude()
			) * 10.0) / 10.0;
			withinRange = distanceMeters <= MAX_ALLOWED_METERS;
		}

		int elapsedSeconds = streak != null ? streak.verifiedSeconds() : 0;
		boolean verified = streak != null && streak.verified();
		return new ProximityEvaluation(
				callerPing != null,
				partnerPing != null,
				distanceMeters,
				withinRange,
				elapsedSeconds,
				verified,
				lastPingAt
		);
	}

	public int readTodayVerifiedSeconds(Long coupleId, LocalDate todaySeoul) {
		StreakRecord streak = readStreak(coupleId, todaySeoul);
		return streak != null ? streak.verifiedSeconds() : 0;
	}

	public boolean isTodayProximityVerified(Long coupleId, LocalDate todaySeoul) {
		StreakRecord streak = readStreak(coupleId, todaySeoul);
		return streak != null && streak.verified();
	}

	public void clearCoupleProximityData(Long coupleId, Long userAId, Long userBId, LocalDate todaySeoul) {
		if (userAId != null) {
			redisTemplate.delete(pingKey(coupleId, userAId));
		}
		if (userBId != null) {
			redisTemplate.delete(pingKey(coupleId, userBId));
		}
		redisTemplate.delete(streakKey(coupleId, todaySeoul));
	}

	private StreakRecord updateStreak(
			Long coupleId,
			LocalDate todaySeoul,
			StreakRecord existing,
			boolean withinRange,
			Instant now
	) {
		if (withinRange) {
			Instant firstMatchedAt;
			int nextSeconds;
			if (existing != null
					&& existing.lastMatchedAt() != null
					&& Duration.between(existing.lastMatchedAt(), now).getSeconds() <= MAX_PING_GAP_SECONDS) {
				firstMatchedAt = existing.firstMatchedAt() != null ? existing.firstMatchedAt() : now;
				long diff = Math.max(0L, Duration.between(firstMatchedAt, now).getSeconds());
				nextSeconds = (int) Math.max(existing.verifiedSeconds(), diff);
			} else if (existing != null && existing.verified()) {
				firstMatchedAt = now;
				nextSeconds = existing.verifiedSeconds();
			} else {
				firstMatchedAt = now;
				nextSeconds = 0;
			}
			boolean verified = (existing != null && existing.verified()) || nextSeconds >= REQUIRED_SECONDS;
			StreakRecord updated = new StreakRecord(firstMatchedAt, now, nextSeconds, verified);
			redisTemplate.opsForValue().set(streakKey(coupleId, todaySeoul), serializeStreak(updated), STREAK_TTL);
			return updated;
		}

		if (existing != null && existing.verified()) {
			return existing;
		}

		redisTemplate.delete(streakKey(coupleId, todaySeoul));
		return new StreakRecord(null, null, 0, false);
	}

	private PingSample readPing(Long coupleId, Long userId) {
		if (coupleId == null || userId == null) {
			return null;
		}
		String raw = redisTemplate.opsForValue().get(pingKey(coupleId, userId));
		if (raw == null || raw.isBlank()) {
			return null;
		}
		String[] parts = raw.split("\\|");
		if (parts.length != 3) {
			return null;
		}
		try {
			return new PingSample(
					Double.parseDouble(parts[0]),
					Double.parseDouble(parts[1]),
					Instant.parse(parts[2])
			);
		} catch (RuntimeException ex) {
			return null;
		}
	}

	private StreakRecord readStreak(Long coupleId, LocalDate todaySeoul) {
		if (coupleId == null || todaySeoul == null) {
			return null;
		}
		String raw = redisTemplate.opsForValue().get(streakKey(coupleId, todaySeoul));
		if (raw == null || raw.isBlank()) {
			return null;
		}
		String[] parts = raw.split("\\|");
		if (parts.length != 4) {
			return null;
		}
		try {
			return new StreakRecord(
					Instant.parse(parts[0]),
					Instant.parse(parts[1]),
					Integer.parseInt(parts[2]),
					Boolean.parseBoolean(parts[3])
			);
		} catch (RuntimeException ex) {
			return null;
		}
	}

	private static String serializePing(double lat, double lng, Instant pingedAt) {
		return lat + "|" + lng + "|" + pingedAt;
	}

	private static String serializeStreak(StreakRecord record) {
		return record.firstMatchedAt() + "|" + record.lastMatchedAt() + "|"
				+ record.verifiedSeconds() + "|" + record.verified();
	}

	private static String pingKey(Long coupleId, Long userId) {
		return PING_KEY_PATTERN.formatted(coupleId, userId);
	}

	private static String streakKey(Long coupleId, LocalDate todaySeoul) {
		return STREAK_KEY_PATTERN.formatted(coupleId, todaySeoul);
	}

	private static double haversineMeters(double lat1, double lon1, double lat2, double lon2) {
		double earthRadius = 6_371_000.0;
		double dLat = Math.toRadians(lat2 - lat1);
		double dLon = Math.toRadians(lon2 - lon1);
		double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
				+ Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
				* Math.sin(dLon / 2) * Math.sin(dLon / 2);
		double c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
		return earthRadius * c;
	}

	private record PingSample(double latitude, double longitude, Instant pingedAt) {
	}

	private record StreakRecord(
			Instant firstMatchedAt,
			Instant lastMatchedAt,
			int verifiedSeconds,
			boolean verified
	) {
	}

	public record ProximityEvaluation(
			boolean callerPingActive,
			boolean partnerPingActive,
			Double distanceMeters,
			boolean withinRange,
			int elapsedSeconds,
			boolean verified,
			Instant lastPingAt
	) {
	}
}

