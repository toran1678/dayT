package com.dayt.domain.couple.repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import com.dayt.domain.couple.entity.Couple;
import com.dayt.domain.couple.entity.CoupleStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CoupleRepository extends JpaRepository<Couple, Long> {

	Optional<Couple> findByInviteCode(String inviteCode);

	boolean existsByInviteCode(String inviteCode);

	@Query("""
			SELECT c FROM Couple c
			WHERE c.status = 'DISCONNECTED'
			  AND c.purgeScheduledAt > :now
			  AND ((c.memberAId = :userA AND c.memberBId = :userB)
			    OR (c.memberAId = :userB AND c.memberBId = :userA))
			ORDER BY c.disconnectedAt DESC, c.id DESC
			""")
	List<Couple> findActiveDisconnectedPair(
			@Param("userA") Long userA,
			@Param("userB") Long userB,
			@Param("now") Instant now
	);

	@Query("""
			SELECT c FROM Couple c
			WHERE c.status = 'DISCONNECTED'
			  AND c.purgeScheduledAt > :now
			  AND (c.memberAId = :userId OR c.memberBId = :userId)
			ORDER BY c.disconnectedAt DESC, c.id DESC
			""")
	List<Couple> findActiveDisconnectedForUser(
			@Param("userId") Long userId,
			@Param("now") Instant now
	);

	List<Couple> findAllByStatusAndPurgeScheduledAtLessThanEqual(CoupleStatus status, Instant cutoff);
}

