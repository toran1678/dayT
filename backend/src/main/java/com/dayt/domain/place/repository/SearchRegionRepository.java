package com.dayt.domain.place.repository;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import com.dayt.domain.place.entity.SearchRegion;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

@Repository
@RequiredArgsConstructor
public class SearchRegionRepository {

	private final EntityManager entityManager;

	@SuppressWarnings("unchecked")
	public List<SearchRegion> suggest(String rawQuery, int limit) {
		int safeLimit = Math.max(1, Math.min(limit, 30));
		String normalized = rawQuery == null ? "" : rawQuery.trim().replaceAll("\\s+", " ");

		if (normalized.isEmpty()) {
			String defaultSql = """
					SELECT sr.*
					FROM search_regions sr
					ORDER BY sr.priority DESC,
					         CASE WHEN sr.kind = 'STATION' THEN 0 ELSE 1 END ASC,
					         sr.id ASC
					LIMIT :limit
					""";
			return entityManager.createNativeQuery(defaultSql, SearchRegion.class)
					.setParameter("limit", safeLimit)
					.getResultList();
		}

		String[] tokens = normalized.split(" ");
		StringBuilder sql = new StringBuilder("SELECT sr.* FROM search_regions sr WHERE 1=1 ");
		Map<String, Object> params = new HashMap<>();

		if (tokens.length == 1) {
			String t = tokens[0];
			String stripped = stripRegionSuffix(t);
			boolean useStripped = !stripped.equals(t) && stripped.length() >= 2;
			sql.append(" AND (sr.name ILIKE :kw OR sr.full_name ILIKE :kw OR REPLACE(sr.full_name, ' ', '') ILIKE :kw");
			if (useStripped) {
				sql.append(" OR sr.name ILIKE :strippedKw OR sr.full_name ILIKE :strippedKw");
				params.put("strippedKw", "%" + stripped + "%");
			}
			sql.append(") ");
			params.put("kw", "%" + t + "%");
		}
		else {
			int maxTokens = Math.min(tokens.length, 4);
			for (int i = 0; i < maxTokens; i++) {
				String key = "tok" + i;
				sql.append(" AND (sr.full_name ILIKE :").append(key)
						.append(" OR sr.sub_label ILIKE :").append(key).append(") ");
				params.put(key, "%" + tokens[i] + "%");
			}
		}

		String primaryToken = tokens[0];
		String primaryStripped = stripRegionSuffix(primaryToken);

		sql.append("""
				ORDER BY
				    CASE
				        WHEN LOWER(sr.name) = LOWER(:exact) OR LOWER(sr.full_name) = LOWER(:exact) THEN 0
				        WHEN LOWER(REGEXP_REPLACE(sr.name, '(역|동|구|시|군|읍|면)$', '')) = LOWER(:primaryStripped) THEN 1
				        WHEN sr.name ILIKE :prefix THEN 2
				        WHEN sr.full_name ILIKE :prefix THEN 3
				        ELSE 4
				    END ASC,
				    sr.priority DESC,
				    CASE WHEN sr.kind = 'STATION' THEN 0 WHEN sr.depth = 2 THEN 1 WHEN sr.depth = 3 THEN 2 ELSE 3 END ASC,
				    CHAR_LENGTH(sr.full_name) ASC,
				    sr.id ASC
				LIMIT :limit
				""");

		params.put("exact", normalized);
		params.put("primaryStripped", primaryStripped);
		params.put("prefix", normalized + "%");
		params.put("limit", safeLimit);

		Query query = entityManager.createNativeQuery(sql.toString(), SearchRegion.class);
		params.forEach(query::setParameter);
		return (List<SearchRegion>) query.getResultList();
	}

	private static String stripRegionSuffix(String token) {
		if (token == null || token.length() <= 2) {
			return token == null ? "" : token;
		}
		return token.replaceFirst("(역|동|구|시|군|읍|면)$", "");
	}
}
