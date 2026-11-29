package com.dayt.global.config;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

import com.dayt.global.error.ErrorCode;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

	private static final List<String> INTERNAL_DOC_PREFIXES = List.of(
			"/docs",
			"/swagger-ui",
			"/swagger-ui.html",
			"/v3/api-docs",
			"/v3/api-spec.yaml",
			"/actuator"
	);

	@Bean
	public SecurityFilterChain securityFilterChain(
			HttpSecurity http,
			@Value("${dayt.security.docs-public:false}") boolean docsPublic
	) throws Exception {
		RequestMatcher localOnlyDocsMatcher = request ->
				(docsPublic || isDirectLocalRequest(request)) && isInternalDocPath(request);

		http
				.csrf(AbstractHttpConfigurer::disable)
				.cors(Customizer.withDefaults())
				.formLogin(AbstractHttpConfigurer::disable)
				.httpBasic(AbstractHttpConfigurer::disable)
				.sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
				.authorizeHttpRequests(auth -> auth
						.requestMatchers(localOnlyDocsMatcher).permitAll()
						.requestMatchers("/docs", "/docs/**", "/swagger-ui/**", "/swagger-ui.html", "/v3/api-docs/**", "/v3/api-spec.yaml", "/actuator/**").denyAll()
						.requestMatchers(HttpMethod.POST,
								"/api/v1/auth/oauth/*",
								"/api/v1/auth/signup",
								"/api/v1/auth/login",
								"/api/v1/auth/guest",
								"/api/v1/auth/refresh"
						).permitAll()
						.requestMatchers(HttpMethod.GET, "/api/v1/places/**", "/api/v1/courses/shared/*").permitAll()
						.requestMatchers("/ws/collab/**").permitAll()
						.anyRequest().authenticated()
				)
				.oauth2ResourceServer(oauth2 -> oauth2
						.jwt(Customizer.withDefaults())
						.authenticationEntryPoint((request, response, authException) ->
								writeErrorJson(response, ErrorCode.UNAUTHORIZED))
						.accessDeniedHandler((request, response, accessDeniedException) ->
								writeErrorJson(response, ErrorCode.FORBIDDEN))
				)
				.exceptionHandling(ex -> ex
						.authenticationEntryPoint((request, response, authException) ->
								writeErrorJson(response, ErrorCode.UNAUTHORIZED))
						.accessDeniedHandler((request, response, accessDeniedException) ->
								writeErrorJson(response, ErrorCode.FORBIDDEN))
				);

		return http.build();
	}

	@Bean
	public PasswordEncoder passwordEncoder() {
		return new BCryptPasswordEncoder();
	}

	@Bean
	public JwtDecoder jwtDecoder(@Value("${dayt.jwt.secret}") String jwtSecret) {
		SecretKey secretKey = new SecretKeySpec(jwtSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
		NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(secretKey)
				.macAlgorithm(MacAlgorithm.HS256)
				.build();

		OAuth2TokenValidator<Jwt> accessTokenTypeValidator = token -> {
			if ("ACCESS".equals(token.getClaimAsString("type"))) {
				return OAuth2TokenValidatorResult.success();
			}
			return OAuth2TokenValidatorResult.failure(
					new OAuth2Error("invalid_token", "Access token required", null)
			);
		};
		decoder.setJwtValidator(
				new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefault(), accessTokenTypeValidator)
		);
		return decoder;
	}

	@Bean
	public JwtEncoder jwtEncoder(@Value("${dayt.jwt.secret}") String jwtSecret) {
		SecretKey secretKey = new SecretKeySpec(jwtSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
		return new NimbusJwtEncoder(new ImmutableSecret<>(secretKey));
	}

	@Bean
	public CorsConfigurationSource corsConfigurationSource() {
		CorsConfiguration config = new CorsConfiguration();
		config.setAllowedOriginPatterns(List.of(
				"http://localhost:*",
				"http://127.0.0.1:*",
				"http://192.168.*:*",
				"https://dayt.date",
				"https://www.dayt.date"
		));
		config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
		config.setAllowedHeaders(List.of("*"));
		config.setAllowCredentials(true);
		// Cache CORS preflight (OPTIONS) responses for 1 hour to avoid repeated RTTs across Cloudflare/tunnels
		config.setMaxAge(3600L);

		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/**", config);
		return source;
	}

	private static void writeErrorJson(HttpServletResponse response, ErrorCode errorCode) throws IOException {
		response.setStatus(errorCode.getStatus().value());
		response.setCharacterEncoding(StandardCharsets.UTF_8.name());
		response.setContentType(MediaType.APPLICATION_JSON_VALUE);
		String json = String.format(
				"{\"code\":\"%s\",\"message\":\"%s\",\"timestamp\":\"%s\"}",
				errorCode.getCode(),
				errorCode.getMessage(),
				Instant.now().toString()
		);
		response.getWriter().write(json);
	}

	private static boolean isInternalDocPath(HttpServletRequest request) {
		String uri = request.getRequestURI();
		if (uri == null) {
			return false;
		}
		for (String prefix : INTERNAL_DOC_PREFIXES) {
			if (uri.equals(prefix) || uri.startsWith(prefix + "/")) {
				return true;
			}
		}
		return false;
	}

	private static boolean isDirectLocalRequest(HttpServletRequest request) {
		// Reject traffic proxied through Cloudflare Tunnel or any external reverse proxy
		if (request.getHeader("CF-Connecting-IP") != null
				|| request.getHeader("Cf-Ray") != null
				|| request.getHeader("X-Forwarded-For") != null
				|| request.getHeader("X-Forwarded-Host") != null
				|| request.getHeader("X-Forwarded-Proto") != null) {
			return false;
		}
		String remoteAddr = request.getRemoteAddr();
		boolean isLoopback = "127.0.0.1".equals(remoteAddr)
				|| "0:0:0:0:0:0:0:1".equals(remoteAddr)
				|| "::1".equals(remoteAddr);
		String serverName = request.getServerName();
		boolean isLocalHost = "localhost".equalsIgnoreCase(serverName)
				|| "127.0.0.1".equals(serverName);
		return isLoopback && isLocalHost;
	}
}

