package com.dayt.domain.pet.dto;

import java.time.Instant;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.ALWAYS)
public record MeetProximityStatusResponse(
		Boolean coupleConnected,
		Boolean callerPingActive,
		Boolean partnerPingActive,
		String partnerNickname,
		Double distanceMeters,
		Boolean withinRange,
		Integer maxAllowedMeters,
		Integer elapsedSeconds,
		Integer requiredSeconds,
		Boolean isProximityVerified,
		Boolean alreadyCheckedInToday,
		Instant lastPingAt,
		String statusMessage
) {
}

