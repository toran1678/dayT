package com.dayt.domain.place.repository;

import java.time.LocalDate;
import java.util.Optional;

import com.dayt.domain.place.entity.ExternalPlaceProvider;
import com.dayt.domain.place.entity.Place;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface PlaceRepository extends JpaRepository<Place, Long> {

	Optional<Place> findByExternalProviderAndExternalPlaceId(
			ExternalPlaceProvider externalProvider,
			String externalPlaceId
	);

	long countByExternalProvider(ExternalPlaceProvider externalProvider);

	java.util.List<Place> findAllByExternalProvider(ExternalPlaceProvider externalProvider);

	@Modifying(clearAutomatically = true, flushAutomatically = true)
	@Query(value = """
			DELETE FROM places p
			WHERE p.event_end_date IS NOT NULL
			  AND p.event_end_date < :today
			  AND (
			      p.external_provider = 'TOUR_API'
			      OR p.sub_category = '축제·행사'
			  )
			  AND NOT EXISTS (
			      SELECT 1 FROM course_places cp WHERE cp.place_id = p.id
			  )
			""", nativeQuery = true)
	int deleteExpiredUnreferencedFestivals(@Param("today") LocalDate today);
}

