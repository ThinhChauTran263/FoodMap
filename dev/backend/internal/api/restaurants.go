package api

import (
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type restaurantHandler struct {
	pool *pgxpool.Pool
}

// Biểu thức "đang mở cửa" — copy nguyên văn query mẫu (c) trong
// 001_init_schema.sql (đã test cả ca qua đêm 17:00→02:00 và quán 24/24).
// Dùng ở 2 chỗ: cột is_open và filter open_now=1.
const openNowExpr = `EXISTS (
    SELECT 1
    FROM opening_hours oh,
         (SELECT (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::time AS t,
                 EXTRACT(ISODOW FROM now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::smallint AS d) nv
    WHERE oh.restaurant_id = r.id AND (
           (oh.open_time < oh.close_time AND oh.day_of_week = nv.d
              AND nv.t >= oh.open_time AND nv.t < oh.close_time)
        OR (oh.open_time >= oh.close_time AND oh.day_of_week = nv.d AND nv.t >= oh.open_time)
        OR (oh.open_time >= oh.close_time AND oh.day_of_week = ((nv.d + 5) % 7) + 1
              AND nv.t < oh.close_time)
    ))`

const categorySlugsExpr = `COALESCE((
    SELECT array_agg(c2.slug ORDER BY c2.slug)
    FROM restaurant_categories rc JOIN categories c2 ON c2.id = rc.category_id
    WHERE rc.restaurant_id = r.id), '{}')`

// ---- GeoJSON types — đúng shape để Next.js đổ thẳng vào <Source type="geojson"> ----

type geoPoint struct {
	Type        string     `json:"type"`
	Coordinates [2]float64 `json:"coordinates"` // [lng, lat] — kinh độ trước!
}

type featureProps struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	PriceMin      *int     `json:"price_min"`
	PriceMax      *int     `json:"price_max"`
	PercentKhen   *int     `json:"percent_khen"` // null khi < 10 vote → client hiện "Mới"
	VoteCount     int      `json:"vote_count"`
	CategorySlugs []string `json:"category_slugs"`
	IsOpen        bool     `json:"is_open"`
	Status        string   `json:"status"` // 'flagged' vẫn trả — client vẽ pin xám cảnh báo
	IsNew         bool     `json:"is_new"` // tạo < 7 ngày → badge "MỚI"
}

type geoFeature struct {
	Type       string       `json:"type"`
	Geometry   geoPoint     `json:"geometry"`
	Properties featureProps `json:"properties"`
}

// GET /api/v1/restaurants?bbox=minLng,minLat,maxLng,maxLat&open_now=1&categories=nhau,lau&price_max=50000&q=bun&limit=500
// Endpoint nóng nhất — map SQL: query mẫu (b) của 001 (index idx_restaurants_location_gist).
func (h *restaurantHandler) listInBbox(c *gin.Context) {
	bbox, ok := parseBbox(c)
	if !ok {
		return // parseBbox đã trả lỗi 422
	}
	limit := clampInt(c.DefaultQuery("limit", "500"), 1, 500)

	var sb strings.Builder
	args := []any{bbox[0], bbox[1], bbox[2], bbox[3]}

	sb.WriteString(`
		SELECT r.id, r.name, r.price_min, r.price_max,
		       r.upvote_count, r.downvote_count, r.status,
		       (r.created_at > now() - interval '7 days') AS is_new,
		       ST_X(r.location)::float8 AS lng, ST_Y(r.location)::float8 AS lat,
		       ` + categorySlugsExpr + ` AS category_slugs,
		       ` + openNowExpr + ` AS is_open
		FROM restaurants r
		WHERE r.status <> 'hidden'
		  AND r.location && ST_MakeEnvelope($1, $2, $3, $4, 4326)`)

	if q := c.Query("q"); q != "" {
		args = append(args, q)
		fmt.Fprintf(&sb, " AND vn_unaccent(lower(r.name)) LIKE '%%' || vn_unaccent(lower($%d)) || '%%'", len(args))
	}
	if cs := c.Query("categories"); cs != "" {
		args = append(args, strings.Split(cs, ","))
		fmt.Fprintf(&sb, ` AND EXISTS (
			SELECT 1 FROM restaurant_categories rc3
			JOIN categories c3 ON c3.id = rc3.category_id
			WHERE rc3.restaurant_id = r.id AND c3.slug = ANY($%d))`, len(args))
	}
	if pm := c.Query("price_max"); pm != "" {
		v, err := strconv.Atoi(pm)
		if err != nil || v < 0 {
			fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "price_max phải là số ≥ 0", nil)
			return
		}
		args = append(args, v)
		// Quán chưa rõ giá (NULL) vẫn hiện — thà thừa còn hơn giấu hidden gem
		fmt.Fprintf(&sb, " AND (r.price_min IS NULL OR r.price_min <= $%d)", len(args))
	}
	if c.Query("open_now") == "1" {
		sb.WriteString(" AND " + openNowExpr)
	}

	args = append(args, limit)
	fmt.Fprintf(&sb, " ORDER BY r.score DESC LIMIT $%d", len(args))

	rows, err := h.pool.Query(c, sb.String(), args...)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	features := []geoFeature{}
	for rows.Next() {
		var p featureProps
		var up, down int
		var lng, lat float64
		if err := rows.Scan(&p.ID, &p.Name, &p.PriceMin, &p.PriceMax,
			&up, &down, &p.Status, &p.IsNew, &lng, &lat,
			&p.CategorySlugs, &p.IsOpen); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		p.VoteCount = up + down
		p.PercentKhen = percentKhen(up, down)
		features = append(features, geoFeature{
			Type:       "Feature",
			Geometry:   geoPoint{Type: "Point", Coordinates: [2]float64{lng, lat}},
			Properties: p,
		})
	}
	if rows.Err() != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"type":     "FeatureCollection",
		"features": features,
		"meta":     gin.H{"count": len(features), "truncated": len(features) == limit},
	})
}

// GET /api/v1/restaurants/nearby?lat=&lng=&radius_m=2000&sort=distance|score&limit=20
// Bottom sheet "X quán quanh bạn" — map SQL: query mẫu (a) của 001
// (ST_DWithin ::geography, index idx_restaurants_location_geog_gist).
func (h *restaurantHandler) nearby(c *gin.Context) {
	lat, err1 := strconv.ParseFloat(c.Query("lat"), 64)
	lng, err2 := strconv.ParseFloat(c.Query("lng"), 64)
	if err1 != nil || err2 != nil || lat < -90 || lat > 90 || lng < -180 || lng > 180 {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Cần lat & lng hợp lệ", nil)
		return
	}
	radius := clampInt(c.DefaultQuery("radius_m", "2000"), 100, 10000)
	limit := clampInt(c.DefaultQuery("limit", "20"), 1, 50)

	orderBy := "distance_m ASC"
	if c.Query("sort") == "score" {
		orderBy = "r.score DESC, distance_m ASC"
	}

	// uid = nil khi chưa đăng nhập → mv.value là NULL → my_vote: null
	var uid any
	if s := c.GetString(ctxUserID); s != "" {
		uid = s
	}

	sql := `
		SELECT r.id, r.name, r.price_min, r.price_max,
		       r.upvote_count, r.downvote_count, r.status,
		       ST_Y(r.location)::float8 AS lat, ST_X(r.location)::float8 AS lng,
		       ST_Distance(r.location::geography,
		                   ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)::int AS distance_m,
		       (SELECT p.url FROM photos p
		        WHERE p.restaurant_id = r.id AND p.is_cover LIMIT 1) AS cover_photo_url,
		       ` + categorySlugsExpr + ` AS category_slugs,
		       ` + openNowExpr + ` AS is_open,
		       mv.value AS my_vote
		FROM restaurants r
		LEFT JOIN restaurant_votes mv
		       ON mv.restaurant_id = r.id AND mv.user_id = $5
		WHERE r.status <> 'hidden'
		  AND ST_DWithin(r.location::geography,
		                 ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, $3)
		ORDER BY ` + orderBy + `
		LIMIT $4`

	rows, err := h.pool.Query(c, sql, lng, lat, radius, limit, uid)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type item struct {
		ID            string   `json:"id"`
		Name          string   `json:"name"`
		PriceMin      *int     `json:"price_min"`
		PriceMax      *int     `json:"price_max"`
		PercentKhen   *int     `json:"percent_khen"`
		VoteCount     int      `json:"vote_count"`
		Status        string   `json:"status"`
		Lat           float64  `json:"lat"`
		Lng           float64  `json:"lng"`
		DistanceM     int      `json:"distance_m"`
		CoverPhotoURL *string  `json:"cover_photo_url"`
		CategorySlugs []string `json:"category_slugs"`
		IsOpen        bool     `json:"is_open"`
		MyVote        *int16   `json:"my_vote"`
	}
	items := []item{}
	for rows.Next() {
		var it item
		var up, down int
		if err := rows.Scan(&it.ID, &it.Name, &it.PriceMin, &it.PriceMax,
			&up, &down, &it.Status, &it.Lat, &it.Lng, &it.DistanceM,
			&it.CoverPhotoURL, &it.CategorySlugs, &it.IsOpen, &it.MyVote); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		it.VoteCount = up + down
		it.PercentKhen = percentKhen(up, down)
		items = append(items, it)
	}
	if rows.Err() != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
		return
	}

	// TODO R1.1: cursor pagination thật (hiện trả 1 trang, đủ cho sheet PEEK/HALF)
	c.JSON(http.StatusOK, gin.H{"items": items, "next_cursor": nil})
}

// GET /api/v1/categories — bảng nhỏ, client cache mạnh
func (h *restaurantHandler) categories(c *gin.Context) {
	rows, err := h.pool.Query(c, `SELECT id, slug, name, icon FROM categories ORDER BY id`)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type cat struct {
		ID   int     `json:"id"`
		Slug string  `json:"slug"`
		Name string  `json:"name"`
		Icon *string `json:"icon"`
	}
	items := []cat{}
	for rows.Next() {
		var ct cat
		if err := rows.Scan(&ct.ID, &ct.Slug, &ct.Name, &ct.Icon); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		items = append(items, ct)
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}

// ---- helpers ----

func parseBbox(c *gin.Context) ([4]float64, bool) {
	var out [4]float64
	parts := strings.Split(c.Query("bbox"), ",")
	if len(parts) != 4 {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"bbox=min_lng,min_lat,max_lng,max_lat (kinh độ trước)", nil)
		return out, false
	}
	for i, p := range parts {
		v, err := strconv.ParseFloat(strings.TrimSpace(p), 64)
		if err != nil {
			fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "bbox chứa giá trị không phải số", nil)
			return out, false
		}
		out[i] = v
	}
	lngOK := out[0] >= -180 && out[2] <= 180 && out[0] < out[2]
	latOK := out[1] >= -90 && out[3] <= 90 && out[1] < out[3]
	if !lngOK || !latOK {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"bbox không hợp lệ (min phải nhỏ hơn max, lng ±180, lat ±90)", nil)
		return out, false
	}
	return out, true
}

func clampInt(s string, min, max int) int {
	v, err := strconv.Atoi(s)
	if err != nil {
		return max
	}
	if v < min {
		return min
	}
	if v > max {
		return max
	}
	return v
}
