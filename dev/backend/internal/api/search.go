package api

import (
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"
)

type searchHandler struct {
	pool *pgxpool.Pool
}

// GET /api/v1/search?q=bun%20bo&lat=&lng=
// Tìm toàn cục theo tên, KHÔNG cần dấu ("bun bo" khớp "Bún Bò Huế") —
// dùng vn_unaccent + index gin_trgm đã test ở 001. Có lat/lng thì kèm
// khoảng cách để hiển thị "cách bạn 400m".
func (h *searchHandler) search(c *gin.Context) {
	q := c.Query("q")
	if len(q) < 2 {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "q tối thiểu 2 ký tự", nil)
		return
	}

	var lat, lng any
	if la, e1 := strconv.ParseFloat(c.Query("lat"), 64); e1 == nil {
		if lo, e2 := strconv.ParseFloat(c.Query("lng"), 64); e2 == nil {
			lat, lng = la, lo
		}
	}

	rows, err := h.pool.Query(c, `
		SELECT r.id, r.name, r.address, r.price_min, r.price_max,
		       r.upvote_count, r.downvote_count, r.status,
		       ST_Y(r.location)::float8, ST_X(r.location)::float8,
		       CASE WHEN $2::float8 IS NULL THEN NULL
		            ELSE ST_Distance(r.location::geography,
		                 ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography)::int
		       END AS distance_m,
		       `+categorySlugsExpr+`,
		       `+openNowExpr+`
		FROM restaurants r
		WHERE r.status <> 'hidden'
		  AND vn_unaccent(lower(r.name)) LIKE '%' || vn_unaccent(lower($1)) || '%'
		ORDER BY r.score DESC, r.review_count DESC
		LIMIT 12`,
		q, lat, lng)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	defer rows.Close()

	type item struct {
		ID            string   `json:"id"`
		Name          string   `json:"name"`
		Address       *string  `json:"address"`
		PriceMin      *int     `json:"price_min"`
		PriceMax      *int     `json:"price_max"`
		PercentKhen   *int     `json:"percent_khen"`
		VoteCount     int      `json:"vote_count"`
		Status        string   `json:"status"`
		Lat           float64  `json:"lat"`
		Lng           float64  `json:"lng"`
		DistanceM     *int     `json:"distance_m"`
		CategorySlugs []string `json:"category_slugs"`
		IsOpen        bool     `json:"is_open"`
	}
	items := []item{}
	for rows.Next() {
		var it item
		var up, down int
		if err := rows.Scan(&it.ID, &it.Name, &it.Address, &it.PriceMin, &it.PriceMax,
			&up, &down, &it.Status, &it.Lat, &it.Lng, &it.DistanceM,
			&it.CategorySlugs, &it.IsOpen); err != nil {
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		it.VoteCount = up + down
		it.PercentKhen = percentKhen(up, down)
		items = append(items, it)
	}
	c.JSON(http.StatusOK, gin.H{"items": items})
}
