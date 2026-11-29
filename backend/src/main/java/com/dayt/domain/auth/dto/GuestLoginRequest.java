package com.dayt.domain.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record GuestLoginRequest(
		@NotBlank(message = "사용하실 닉네임을 입력해 주세요.")
		@Size(min = 1, max = 50, message = "닉네임은 50자 이하로 입력해 주세요.")
		String nickname
) {
}

