package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"

	"foodmap/backend/internal/config"
)

// Phase 3 — RAG đúng pipeline đã chốt (docs/04 mục 7):
//
//	lọc KHÔNG GIAN trước (ST_DWithin 3km) → rank cosine pgvector trên tập nhỏ
//	→ nhét top-k vào prompt Gemini → trả lời ≤2 câu + danh sách thẻ quán.
//
// Không có GEMINI_API_KEY / chưa cài pgvector → tự hạ cấp mượt:
//
//	rag → rag_no_vector → fallback (keyword) — không bao giờ chết.
type aiHandler struct {
	pool *pgxpool.Pool
	cfg  config.Config
}

type aiCandidate struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	NameASCII     string   `json:"-"`
	PriceMin      *int     `json:"price_min"`
	PriceMax      *int     `json:"price_max"`
	PercentKhen   *int     `json:"percent_khen"`
	VoteCount     int      `json:"vote_count"`
	DistanceM     int      `json:"distance_m"`
	Lat           float64  `json:"lat"`
	Lng           float64  `json:"lng"`
	CategorySlugs []string `json:"category_slugs"`
	IsOpen        bool     `json:"is_open"`
}

// POST /api/v1/ai/ask  {"question": "...", "lat": 10.77, "lng": 106.69}
func (h *aiHandler) ask(c *gin.Context) {
	var req struct {
		Question string  `json:"question" binding:"required,min=3,max=300"`
		Lat      float64 `json:"lat" binding:"required,gte=-90,lte=90"`
		Lng      float64 `json:"lng" binding:"required,gte=-180,lte=180"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"Cần question (3–300 ký tự) + lat + lng", err.Error())
		return
	}

	cands, err := h.candidates(c, req.Lat, req.Lng)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	if len(cands) == 0 {
		c.JSON(http.StatusOK, gin.H{
			"answer": "Quanh đây (3km) chưa có quán nào trên FoodMap — bạn có thể là người đầu tiên ghim một hidden gem đó!",
			"mode":   "empty",
			"quan":   []aiCandidate{},
		})
		return
	}

	// Chưa có API key → chế độ cơ bản: khớp từ khóa (đã bỏ dấu bằng vn_unaccent)
	if h.cfg.GeminiAPIKey == "" {
		top := keywordRank(c, h.pool, req.Question, cands)
		c.JSON(http.StatusOK, gin.H{
			"answer": fallbackAnswer(top),
			"mode":   "fallback",
			"quan":   top,
		})
		return
	}

	mode := "rag_no_vector"
	ranked := cands
	// Rank cosine bằng pgvector nếu đã reindex (004 + /admin/ai/reindex)
	if vec, err := geminiEmbed(h.cfg, req.Question); err == nil {
		if byVec, err := h.rankByVector(c, cands, vec); err == nil && len(byVec) > 0 {
			ranked = byVec
			mode = "rag"
		}
	}
	if len(ranked) > 8 {
		ranked = ranked[:8]
	}

	answer, err := geminiGenerate(h.cfg, buildPrompt(req.Question, ranked))
	if err != nil {
		// LLM lỗi/quá tải → vẫn trả danh sách quán, không chết
		top := keywordRank(c, h.pool, req.Question, cands)
		c.JSON(http.StatusOK, gin.H{"answer": fallbackAnswer(top), "mode": "fallback", "quan": top})
		return
	}

	top := ranked
	if len(top) > 5 {
		top = top[:5]
	}
	c.JSON(http.StatusOK, gin.H{"answer": strings.TrimSpace(answer), "mode": mode, "quan": top})
}

// Bước 1 của pipeline: ứng viên theo KHÔNG GIAN (query mẫu (a) của 001)
func (h *aiHandler) candidates(c *gin.Context, lat, lng float64) ([]aiCandidate, error) {
	rows, err := h.pool.Query(c, `
		SELECT r.id, r.name, vn_unaccent(lower(r.name)),
		       r.price_min, r.price_max, r.upvote_count, r.downvote_count,
		       ST_Distance(r.location::geography,
		                   ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography)::int,
		       ST_Y(r.location)::float8, ST_X(r.location)::float8,
		       `+categorySlugsExpr+`,
		       `+openNowExpr+`
		FROM restaurants r
		WHERE r.status = 'active'
		  AND ST_DWithin(r.location::geography,
		                 ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 3000)
		ORDER BY r.score DESC
		LIMIT 30`, lng, lat)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []aiCandidate{}
	for rows.Next() {
		var it aiCandidate
		var up, down int
		if err := rows.Scan(&it.ID, &it.Name, &it.NameASCII, &it.PriceMin, &it.PriceMax,
			&up, &down, &it.DistanceM, &it.Lat, &it.Lng,
			&it.CategorySlugs, &it.IsOpen); err != nil {
			return nil, err
		}
		it.VoteCount = up + down
		it.PercentKhen = percentKhen(up, down)
		out = append(out, it)
	}
	return out, rows.Err()
}

// Bước 2: rank cosine trên đúng tập ứng viên không gian
func (h *aiHandler) rankByVector(c *gin.Context, cands []aiCandidate, vec []float64) ([]aiCandidate, error) {
	ids := make([]string, len(cands))
	byID := map[string]aiCandidate{}
	for i, cd := range cands {
		ids[i] = cd.ID
		byID[cd.ID] = cd
	}
	rows, err := h.pool.Query(c, `
		SELECT id FROM restaurants
		WHERE id = ANY($1) AND embedding IS NOT NULL
		ORDER BY embedding <=> $2::vector
		LIMIT 12`, ids, vecLiteral(vec))
	if err != nil {
		return nil, err // cột embedding chưa có (chưa chạy 004/pgvector) → caller fallback
	}
	defer rows.Close()

	out := []aiCandidate{}
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, byID[id])
	}
	return out, rows.Err()
}

// POST /api/v1/admin/ai/reindex — embed tóm tắt từng quán (chạy lại khi dữ
// liệu đổi nhiều; MVP chạy tay, R2 đưa vào cron)
func (h *aiHandler) reindex(c *gin.Context) {
	if h.cfg.GeminiAPIKey == "" {
		fail(c, http.StatusNotImplemented, "NOT_CONFIGURED", "Chưa cấu hình GEMINI_API_KEY", nil)
		return
	}
	var hasCol bool
	_ = h.pool.QueryRow(c, `
		SELECT EXISTS (SELECT 1 FROM information_schema.columns
		WHERE table_name = 'restaurants' AND column_name = 'embedding')`).Scan(&hasCol)
	if !hasCol {
		fail(c, http.StatusNotImplemented, "NOT_CONFIGURED",
			"Chưa có cột embedding — cài pgvector rồi chạy db/init/004_rag.sql", nil)
		return
	}

	rows, err := h.pool.Query(c, `
		SELECT r.id, r.name, COALESCE(r.description, ''), COALESCE(r.address, ''),
		       r.price_min, r.price_max, r.upvote_count, r.downvote_count,
		       `+categorySlugsExpr+`
		FROM restaurants r WHERE r.status <> 'hidden' LIMIT 500`)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi truy vấn", nil)
		return
	}
	type rowT struct {
		id, name, desc, addr string
		pmin, pmax           *int
		up, down             int
		slugs                []string
	}
	all := []rowT{}
	for rows.Next() {
		var r rowT
		if err := rows.Scan(&r.id, &r.name, &r.desc, &r.addr,
			&r.pmin, &r.pmax, &r.up, &r.down, &r.slugs); err != nil {
			rows.Close()
			fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi đọc dữ liệu", nil)
			return
		}
		all = append(all, r)
	}
	rows.Close()

	done, failed := 0, 0
	for _, r := range all {
		summary := fmt.Sprintf("%s. Loại: %s. %s Địa chỉ: %s. Tầm giá: %s. Cộng đồng: %d khen / %d chê.",
			r.name, strings.Join(r.slugs, ", "), r.desc, r.addr, priceText(r.pmin, r.pmax), r.up, r.down)
		vec, err := geminiEmbed(h.cfg, summary)
		if err != nil {
			failed++
			continue
		}
		if _, err := h.pool.Exec(c,
			`UPDATE restaurants SET embedding = $1::vector WHERE id = $2`,
			vecLiteral(vec), r.id); err != nil {
			failed++
			continue
		}
		done++
	}
	c.JSON(http.StatusOK, gin.H{"indexed": done, "failed": failed, "total": len(all)})
}

// ---- Gemini REST (stdlib, không thêm SDK) ----

var aiClient = &http.Client{Timeout: 15 * time.Second}

func geminiEmbed(cfg config.Config, text string) ([]float64, error) {
	body, _ := json.Marshal(map[string]any{
		"model":   "models/" + cfg.GeminiEmbedModel,
		"content": map[string]any{"parts": []map[string]string{{"text": text}}},
	})
	url := fmt.Sprintf(
		"https://generativelanguage.googleapis.com/v1beta/models/%s:embedContent?key=%s",
		cfg.GeminiEmbedModel, cfg.GeminiAPIKey)
	resp, err := aiClient.Post(url, "application/json", bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("gemini embed: http %d", resp.StatusCode)
	}
	var out struct {
		Embedding struct {
			Values []float64 `json:"values"`
		} `json:"embedding"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return nil, err
	}
	if len(out.Embedding.Values) == 0 {
		return nil, fmt.Errorf("gemini embed: empty")
	}
	return out.Embedding.Values, nil
}

func geminiGenerate(cfg config.Config, prompt string) (string, error) {
	body, _ := json.Marshal(map[string]any{
		"contents": []map[string]any{
			{"parts": []map[string]string{{"text": prompt}}},
		},
	})
	url := fmt.Sprintf(
		"https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s",
		cfg.GeminiChatModel, cfg.GeminiAPIKey)
	resp, err := aiClient.Post(url, "application/json", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("gemini generate: http %d", resp.StatusCode)
	}
	var out struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", err
	}
	if len(out.Candidates) == 0 || len(out.Candidates[0].Content.Parts) == 0 {
		return "", fmt.Errorf("gemini generate: empty")
	}
	return out.Candidates[0].Content.Parts[0].Text, nil
}

// ---- helpers ----

func buildPrompt(question string, cands []aiCandidate) string {
	var b strings.Builder
	b.WriteString("Bạn là Trợ lý FoodMap — bản đồ ẩm thực cộng đồng Việt Nam. ")
	b.WriteString("Dựa DUY NHẤT vào danh sách quán dưới đây, trả lời câu hỏi trong TỐI ĐA 2 câu, ")
	b.WriteString("giọng thân thiện, tiếng Việt, nêu tên 1–3 quán phù hợp nhất kèm lý do ngắn. ")
	b.WriteString("Không bịa quán ngoài danh sách; không có quán phù hợp thì nói thật.\n\n")
	b.WriteString("Danh sách quán quanh người dùng (bán kính 3km):\n")
	for i, cd := range cands {
		khen := "chưa đủ vote"
		if cd.PercentKhen != nil {
			khen = fmt.Sprintf("%d%% khen (%d vote)", *cd.PercentKhen, cd.VoteCount)
		}
		open := "đang mở"
		if !cd.IsOpen {
			open = "đã đóng"
		}
		fmt.Fprintf(&b, "[%d] %s — %s — %s — %s — cách %dm — %s\n",
			i+1, cd.Name, strings.Join(cd.CategorySlugs, ","),
			priceText(cd.PriceMin, cd.PriceMax), khen, cd.DistanceM, open)
	}
	b.WriteString("\nCâu hỏi: " + question)
	return b.String()
}

// Chế độ cơ bản: bỏ dấu câu hỏi bằng vn_unaccent của PG rồi khớp từ khóa
func keywordRank(c *gin.Context, pool *pgxpool.Pool, question string, cands []aiCandidate) []aiCandidate {
	var qASCII string
	if err := pool.QueryRow(c, `SELECT vn_unaccent(lower($1))`, question).Scan(&qASCII); err != nil {
		qASCII = strings.ToLower(question)
	}
	tokens := []string{}
	for _, t := range strings.Fields(qASCII) {
		if len([]rune(t)) >= 3 {
			tokens = append(tokens, t)
		}
	}

	type scored struct {
		cd    aiCandidate
		score int
	}
	list := []scored{}
	for _, cd := range cands {
		s := 0
		hay := cd.NameASCII + " " + strings.Join(cd.CategorySlugs, " ")
		for _, t := range tokens {
			if strings.Contains(hay, t) {
				s += 2
			}
		}
		if cd.IsOpen {
			s++
		}
		list = append(list, scored{cd, s})
	}
	// sort đơn giản theo score giảm dần (giữ thứ tự điểm cộng đồng khi hòa)
	for i := 0; i < len(list); i++ {
		for j := i + 1; j < len(list); j++ {
			if list[j].score > list[i].score {
				list[i], list[j] = list[j], list[i]
			}
		}
	}
	out := []aiCandidate{}
	for _, s := range list {
		out = append(out, s.cd)
		if len(out) == 5 {
			break
		}
	}
	return out
}

func fallbackAnswer(top []aiCandidate) string {
	if len(top) == 0 {
		return "Quanh đây chưa tìm thấy quán hợp ý — thử nới bán kính hoặc đổi từ khóa nhé."
	}
	names := []string{}
	for i, cd := range top {
		if i == 3 {
			break
		}
		names = append(names, fmt.Sprintf("%s (cách %dm)", cd.Name, cd.DistanceM))
	}
	return "Quanh bạn có mấy chỗ hợp ý này: " + strings.Join(names, ", ") +
		". (Chế độ cơ bản — thêm GEMINI_API_KEY để mình tư vấn tự nhiên hơn.)"
}

func priceText(pmin, pmax *int) string {
	switch {
	case pmin == nil && pmax == nil:
		return "chưa rõ giá"
	case pmin != nil && pmax != nil:
		return fmt.Sprintf("%s–%s", kPrice(*pmin), kPrice(*pmax))
	case pmin != nil:
		return "từ " + kPrice(*pmin)
	default:
		return "đến " + kPrice(*pmax)
	}
}

func kPrice(n int) string {
	if n >= 1000 {
		return strconv.Itoa(n/1000) + "k"
	}
	return strconv.Itoa(n)
}

func vecLiteral(v []float64) string {
	parts := make([]string, len(v))
	for i, f := range v {
		parts[i] = strconv.FormatFloat(f, 'g', -1, 64)
	}
	return "[" + strings.Join(parts, ",") + "]"
}
