package com.dayt.domain.couple.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Slf4j
@Component
@RequiredArgsConstructor
public class CouplePurgeScheduler {

	private final CoupleService coupleService;

	/**
	 * 매일 새벽 00:15 KST 연결 해제 후 30일 유예 기간이 만료된 커플의 공유 일기 및 데이터를 영구 삭제한다.
	 */
	@Scheduled(cron = "0 15 0 * * *", zone = "Asia/Seoul")
	public void purgeExpiredDisconnectedCouplesDaily() {
		int purgedCouples = coupleService.purgeExpiredDisconnectedCouples();
		if (purgedCouples > 0) {
			log.info("Expired disconnected couple purge completed: {} couples removed", purgedCouples);
		}
	}
}

