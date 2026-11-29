package com.dayt.domain.auth.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record LocalSignupRequest(
		@NotBlank(message = "아이디를 입력해 주세요.")
		@Size(min = 4, max = 30, message = "아이디는 4~30자 사이여야 합니다.")
		@Pattern(regexp = "^[a-zA-Z0-9._-]+$", message = "아이디는 영문, 숫자, 점(.), 밑줄(_), 하이픈(-)만 사용할 수 있습니다.")
		String loginId,

		@NotBlank(message = "비밀번호를 입력해 주세요.")
		@Size(min = 8, max = 72, message = "비밀번호는 8~72자 사이여야 합니다.")
		String password,

		@NotBlank(message = "닉네임을 입력해 주세요.")
		@Size(min = 1, max = 50, message = "닉네임은 50자 이하로 입력해 주세요.")
		String nickname
) {
}

