package com.dayt.domain.place.entity;

import java.util.ArrayList;
import java.util.List;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

@Getter
@Entity
@Table(name = "search_regions")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class SearchRegion {

	@Id
	@GeneratedValue(strategy = GenerationType.IDENTITY)
	private Long id;

	@Enumerated(EnumType.STRING)
	@Column(name = "kind", length = 20, nullable = false)
	private SearchRegionKind kind;

	@Column(name = "code", length = 40)
	private String code;

	@Column(name = "depth", nullable = false)
	private Short depth;

	@Column(name = "name", length = 100, nullable = false)
	private String name;

	@Column(name = "full_name", length = 180, nullable = false)
	private String fullName;

	@Column(name = "depth1", length = 40)
	private String depth1;

	@Column(name = "depth2", length = 50)
	private String depth2;

	@Column(name = "depth3", length = 50)
	private String depth3;

	@Column(name = "sub_label", length = 140)
	private String subLabel;

	@JdbcTypeCode(SqlTypes.JSON)
	@Column(name = "lines_json", columnDefinition = "jsonb", nullable = false)
	private List<LineBadge> lines = new ArrayList<>();

	@Column(name = "latitude", nullable = false)
	private Double latitude;

	@Column(name = "longitude", nullable = false)
	private Double longitude;

	@Column(name = "priority", nullable = false)
	private Integer priority;

	public record LineBadge(String label, String color) {
	}
}

