package com.dayt.global.config;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import static org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers.springSecurity;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
		"dayt.kakao-local.enabled=false",
		"dayt.ai-service.enabled=false",
		"dayt.google-places.enabled=false",
		"dayt.naver.enabled=false"
})
class SecurityExposureTest {

	@Autowired
	private WebApplicationContext webApplicationContext;

	private MockMvc mockMvc;

	@BeforeEach
	void setUp() {
		this.mockMvc = MockMvcBuilders.webAppContextSetup(webApplicationContext)
				.apply(springSecurity())
				.build();
	}

	@Test
	@DisplayName("Cloudflare 외부 도메인(api.dayt.date)에서 /docs·Swagger·명세·actuator 접근 시 401 차단된다")
	void blocksDocsAndActuatorThroughCloudflareProxy() throws Exception {
		for (String path : new String[]{
				"/docs",
				"/swagger-ui/index.html",
				"/swagger-ui.html",
				"/v3/api-docs",
				"/v3/api-spec.yaml",
				"/actuator/info"
		}) {
			mockMvc.perform(get(path)
							.header("Host", "api.dayt.date")
							.header("CF-Connecting-IP", "203.0.113.10")
							.header("Cf-Ray", "1234567890abcdef-ICN")
							.header("X-Forwarded-Proto", "https"))
					.andExpect(status().isUnauthorized());
		}
	}

	@Test
	@DisplayName("Host를 localhost로 위조해도 Cloudflare 프록시 헤더가 있으면 /docs 접근을 401 차단한다")
	void blocksSpoofedLocalhostWhenProxyHeadersPresent() throws Exception {
		mockMvc.perform(get("/docs")
						.header("Host", "localhost:18080")
						.header("CF-Connecting-IP", "203.0.113.10"))
				.andExpect(status().isUnauthorized());
	}

	@Test
	@DisplayName("외부 프록시 헤더가 없는 직접 로컬(localhost) 요청은 /v3/api-spec.yaml 접근을 허용한다")
	void allowsDirectLocalhostAccessToDocs() throws Exception {
		mockMvc.perform(get("/v3/api-spec.yaml")
						.with(req -> {
							req.setRemoteAddr("127.0.0.1");
							req.setServerName("localhost");
							return req;
						}))
				.andExpect(status().isOk());
	}

	@Test
	@DisplayName("기본 설정(dayt.oauth.dev-mock-enabled=false)에서는 dev: 목 로그인이 차단된다")
	void blocksDevMockOAuthByDefault() throws Exception {
		mockMvc.perform(post("/api/v1/auth/oauth/kakao")
						.contentType(MediaType.APPLICATION_JSON)
						.content("{\"authorizationCode\":\"dev:attacker\"}"))
				.andExpect(status().is4xxClientError());
	}
}

