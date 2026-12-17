package com.dayt.domain.diary.repository;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import com.dayt.domain.diary.entity.Diary;
import com.dayt.domain.diary.entity.DiaryVisibility;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DiaryRepository extends JpaRepository<Diary, Long> {

	@EntityGraph(attributePaths = {"images"})
	@Query("""
			SELECT d FROM Diary d
			WHERE (:scope = 'PERSONAL' AND d.visibility = com.dayt.domain.diary.entity.DiaryVisibility.PERSONAL AND d.authorId = :userId)
			   OR (:scope = 'SHARED' AND :coupleId IS NOT NULL AND d.visibility = com.dayt.domain.diary.entity.DiaryVisibility.SHARED AND d.coupleId = :coupleId)
			   OR (:scope = 'ALL' AND (
			        (d.visibility = com.dayt.domain.diary.entity.DiaryVisibility.PERSONAL AND d.authorId = :userId)
			        OR (:coupleId IS NOT NULL AND d.visibility = com.dayt.domain.diary.entity.DiaryVisibility.SHARED AND d.coupleId = :coupleId)
			   ))
			ORDER BY d.dateAt DESC, d.id DESC
			""")
	List<Diary> findAccessibleDiaries(
			@Param("userId") Long userId,
			@Param("coupleId") Long coupleId,
			@Param("scope") String scope,
			Pageable pageable
	);

	@EntityGraph(attributePaths = {"images"})
	Optional<Diary> findWithImagesById(Long id);

	List<Diary> findAllByCoupleIdAndVisibility(Long coupleId, DiaryVisibility visibility);

	boolean existsByCoupleIdAndVisibilityAndCourseId(Long coupleId, DiaryVisibility visibility, Long courseId);

	@Query("""
			SELECT COUNT(d) FROM Diary d
			WHERE d.coupleId = :coupleId
			  AND d.visibility = com.dayt.domain.diary.entity.DiaryVisibility.SHARED
			  AND (d.dateAt = :today OR (d.createdAt >= :startOfDay AND d.createdAt < :endOfDay))
			""")
	long countTodaySharedDiaries(
			@Param("coupleId") Long coupleId,
			@Param("today") LocalDate today,
			@Param("startOfDay") Instant startOfDay,
			@Param("endOfDay") Instant endOfDay
	);

	@Query("""
			SELECT COUNT(DISTINCT d) FROM Diary d
			JOIN d.images img
			WHERE d.coupleId = :coupleId
			  AND d.visibility = com.dayt.domain.diary.entity.DiaryVisibility.SHARED
			  AND (d.dateAt = :today OR (d.createdAt >= :startOfDay AND d.createdAt < :endOfDay))
			""")
	long countTodaySharedDiariesWithPhotos(
			@Param("coupleId") Long coupleId,
			@Param("today") LocalDate today,
			@Param("startOfDay") Instant startOfDay,
			@Param("endOfDay") Instant endOfDay
	);
}

