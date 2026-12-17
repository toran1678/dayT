package com.dayt.domain.pet.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

public record MeetPingRequest(
		@NotNull(message = "위도(latitude)가 필요합니다.")
		@DecimalMin(value = "-90.0", message = "유효하지 않은 위도 범위입니다.")
		@DecimalMax(value = "90.0", message = "유효하지 않은 위도 범위입니다.")
		Double latitude,

		@NotNull(message = "경도(longitude)가 필요합니다.")
		@DecimalMin(value = "-180.0", message = "유효하지 않은 경도 범위입니다.")
		@DecimalMax(value = "180.0", message = "유효하지 않은 경도 범위입니다.")
		Double longitude
) {
}

