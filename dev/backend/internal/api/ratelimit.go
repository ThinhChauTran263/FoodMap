package api

import (
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// Token bucket đơn giản, per IP + tên nhóm. Đủ cho MVP một instance;
// khi scale nhiều instance thì chuyển sang Redis (TODO R2).
// Lưu ý: restart server là reset — chấp nhận được ở giai đoạn này.
type rateLimiter struct {
	mu      sync.Mutex
	buckets map[string]*bucket
	rate    float64 // token hồi mỗi giây
	burst   float64
}

type bucket struct {
	tokens float64
	last   time.Time
}

// newRateLimiter: cho phép `limit` request mỗi `per` (burst = limit).
func newRateLimiter(limit int, per time.Duration) *rateLimiter {
	return &rateLimiter{
		buckets: make(map[string]*bucket),
		rate:    float64(limit) / per.Seconds(),
		burst:   float64(limit),
	}
}

func (rl *rateLimiter) allow(key string) bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := time.Now()
	b, ok := rl.buckets[key]
	if !ok {
		rl.buckets[key] = &bucket{tokens: rl.burst - 1, last: now}
		return true
	}
	b.tokens += now.Sub(b.last).Seconds() * rl.rate
	if b.tokens > rl.burst {
		b.tokens = rl.burst
	}
	b.last = now
	if b.tokens < 1 {
		return false
	}
	b.tokens--
	return true
}

func (rl *rateLimiter) middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if !rl.allow(c.ClientIP()) {
			fail(c, http.StatusTooManyRequests, "RATE_LIMITED",
				"Thao tác quá nhanh, thử lại sau ít phút", nil)
			return
		}
		c.Next()
	}
}
