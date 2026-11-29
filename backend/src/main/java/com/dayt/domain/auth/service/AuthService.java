package com.dayt.domain.auth.service;

import java.util.Locale;
import java.util.UUID;

import com.dayt.domain.auth.dto.AuthTokenResponse;
import com.dayt.domain.auth.dto.GuestLoginRequest;
import com.dayt.domain.auth.dto.LocalLoginRequest;
import com.dayt.domain.auth.dto.LocalSignupRequest;
import com.dayt.domain.auth.dto.OAuthLoginRequest;
import com.dayt.domain.auth.dto.TokenRefreshRequest;
import com.dayt.domain.auth.oauth.OAuthUserInfoClient;
import com.dayt.domain.auth.oauth.OAuthUserProfile;
import com.dayt.domain.auth.token.JwtTokenProvider;
import com.dayt.domain.auth.token.RefreshTokenStore;
import com.dayt.domain.user.dto.UserSummaryResponse;
import com.dayt.domain.user.entity.OAuthProvider;
import com.dayt.domain.user.entity.User;
import com.dayt.domain.user.repository.UserRepository;
import com.dayt.global.error.BusinessException;
import com.dayt.global.error.ErrorCode;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class AuthService {

	private static final int MAX_NICKNAME_LENGTH = 50;

	private final UserRepository userRepository;
	private final OAuthUserInfoClient oauthUserInfoClient;
	private final JwtTokenProvider jwtTokenProvider;
	private final RefreshTokenStore refreshTokenStore;
	private final PasswordEncoder passwordEncoder;

	@Transactional
	public AuthTokenResponse loginWithOAuth(OAuthProvider provider, OAuthLoginRequest request) {
		OAuthUserProfile profile = oauthUserInfoClient.fetchUserProfile(
				provider,
				request.authorizationCode().trim(),
				request.redirectUri()
		);

		User user = userRepository
				.findByOauthProviderAndOauthId(provider, profile.oauthId())
				.orElseGet(() -> registerNewUser(profile));

		return issueAndPersistTokens(user);
	}

	@Transactional
	public AuthTokenResponse signupLocal(LocalSignupRequest request) {
		String normalizedLoginId = request.loginId().trim().toLowerCase(Locale.ROOT);
		if (userRepository.findByOauthProviderAndOauthId(OAuthProvider.LOCAL, normalizedLoginId).isPresent()) {
			throw new BusinessException(ErrorCode.CONFLICT, "이미 사용 중인 아이디입니다.");
		}

		String safeNickname = normalizeNickname(request.nickname());
		String passwordHash = passwordEncoder.encode(request.password());

		User user = User.builder()
				.oauthProvider(OAuthProvider.LOCAL)
				.oauthId(normalizedLoginId)
				.email(null)
				.nickname(safeNickname)
				.passwordHash(passwordHash)
				.build();

		User saved = userRepository.save(user);
		return issueAndPersistTokens(saved);
	}

	@Transactional(readOnly = true)
	public AuthTokenResponse loginLocal(LocalLoginRequest request) {
		String normalizedLoginId = request.loginId().trim().toLowerCase(Locale.ROOT);
		User user = userRepository.findByOauthProviderAndOauthId(OAuthProvider.LOCAL, normalizedLoginId)
				.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "아이디 또는 비밀번호가 올바르지 않습니다."));

		if (user.getPasswordHash() == null || !passwordEncoder.matches(request.password(), user.getPasswordHash())) {
			throw new BusinessException(ErrorCode.UNAUTHORIZED, "아이디 또는 비밀번호가 올바르지 않습니다.");
		}

		return issueAndPersistTokens(user);
	}

	@Transactional
	public AuthTokenResponse loginAsGuest(GuestLoginRequest request) {
		String safeNickname = normalizeNickname(request.nickname());
		String guestId = "guest_" + UUID.randomUUID().toString().replace("-", "");

		User guest = User.builder()
				.oauthProvider(OAuthProvider.GUEST)
				.oauthId(guestId)
				.email(null)
				.nickname(safeNickname)
				.build();

		User saved = userRepository.save(guest);
		return issueAndPersistTokens(saved);
	}

	@Transactional(readOnly = true)
	public AuthTokenResponse refreshTokens(TokenRefreshRequest request) {
		String incomingRefresh = request.refreshToken().trim();
		Long userId = jwtTokenProvider.parseAndValidateRefreshToken(incomingRefresh);

		String storedRefresh = refreshTokenStore.findByUserId(userId)
				.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "만료되었거나 로그아웃된 세션입니다."));

		if (!storedRefresh.equals(incomingRefresh)) {
			refreshTokenStore.deleteByUserId(userId);
			throw new BusinessException(ErrorCode.UNAUTHORIZED, "유효하지 않은 리프레시 토큰입니다.");
		}

		User user = userRepository.findById(userId)
				.orElseThrow(() -> new BusinessException(ErrorCode.UNAUTHORIZED, "사용자 정보를 찾을 수 없습니다."));

		return issueAndPersistTokens(user);
	}

	public void logout(Long userId) {
		refreshTokenStore.deleteByUserId(userId);
	}

	private AuthTokenResponse issueAndPersistTokens(User user) {
		String accessToken = jwtTokenProvider.createAccessToken(user.getId(), user.getOauthProvider());
		String refreshToken = jwtTokenProvider.createRefreshToken(user.getId());
		refreshTokenStore.save(user.getId(), refreshToken, jwtTokenProvider.getRefreshTokenTtl());

		return new AuthTokenResponse(
				accessToken,
				refreshToken,
				UserSummaryResponse.from(user)
		);
	}

	private User registerNewUser(OAuthUserProfile profile) {
		String safeEmail = profile.email();
		if (safeEmail != null && userRepository.existsByEmail(safeEmail)) {
			safeEmail = null;
		}

		String safeNickname = normalizeNickname(profile.nickname());

		User newUser = User.builder()
				.oauthProvider(profile.provider())
				.oauthId(profile.oauthId())
				.email(safeEmail)
				.nickname(safeNickname)
				.profileImageUrl(profile.profileImageUrl())
				.build();

		return userRepository.save(newUser);
	}

	private static String normalizeNickname(String rawNickname) {
		String trimmed = (rawNickname == null || rawNickname.isBlank())
				? "DayT 사용자"
				: rawNickname.trim();
		return trimmed.length() > MAX_NICKNAME_LENGTH
				? trimmed.substring(0, MAX_NICKNAME_LENGTH)
				: trimmed;
	}
}

