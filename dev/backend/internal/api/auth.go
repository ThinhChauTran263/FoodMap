package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

const (
	accessTTL     = 30 * time.Minute
	refreshTTL    = 30 * 24 * time.Hour
	refreshCookie = "refresh_token"
	refreshPath   = "/api/v1/auth" // cookie chỉ gửi kèm các request /auth/*
)

type authHandler struct {
	pool         *pgxpool.Pool
	secret       string
	googleClient string
	cookieSecure bool
}

type userDTO struct {
	ID          string  `json:"id"`
	Username    string  `json:"username"`
	Email       *string `json:"email"`
	DisplayName *string `json:"display_name"`
	AvatarURL   *string `json:"avatar_url"`
	Points      int     `json:"points"`
}

const userCols = `id, username, email, display_name, avatar_url, points`

// POST /api/v1/auth/register
func (h *authHandler) register(c *gin.Context) {
	var req struct {
		Email    string `json:"email" binding:"required,email"`
		Username string `json:"username" binding:"required,min=3,max=30"`
		Password string `json:"password" binding:"required,min=8"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"Dữ liệu đăng ký không hợp lệ", err.Error())
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), 12)
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	var u userDTO
	err = h.pool.QueryRow(c, `
		INSERT INTO users (email, username, password_hash)
		VALUES ($1, $2, $3)
		RETURNING `+userCols,
		req.Email, req.Username, string(hash),
	).Scan(&u.ID, &u.Username, &u.Email, &u.DisplayName, &u.AvatarURL, &u.Points)
	if err != nil {
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" { // unique_violation
			field := "email"
			if strings.Contains(pgErr.ConstraintName, "username") {
				field = "username"
			}
			fail(c, http.StatusConflict, "CONFLICT", field+" đã được sử dụng", nil)
			return
		}
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	h.respondWithTokens(c, http.StatusCreated, u)
}

// POST /api/v1/auth/login — identifier nhận email HOẶC username
// (citext nên không phân biệt hoa/thường, đã test ở schema).
func (h *authHandler) login(c *gin.Context) {
	var req struct {
		Identifier string `json:"identifier" binding:"required"`
		Password   string `json:"password" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED",
			"Thiếu identifier hoặc password", err.Error())
		return
	}

	var u userDTO
	var passwordHash *string
	err := h.pool.QueryRow(c, `
		SELECT `+userCols+`, password_hash
		FROM users
		WHERE (email = $1 OR username = $1) AND is_active`,
		req.Identifier,
	).Scan(&u.ID, &u.Username, &u.Email, &u.DisplayName, &u.AvatarURL, &u.Points, &passwordHash)

	// Một câu trả lời chung cho "không tồn tại" lẫn "sai mật khẩu" — chống dò email.
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && passwordHash == nil) {
		fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Sai thông tin đăng nhập", nil)
		return
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}
	if bcrypt.CompareHashAndPassword([]byte(*passwordHash), []byte(req.Password)) != nil {
		fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Sai thông tin đăng nhập", nil)
		return
	}

	h.respondWithTokens(c, http.StatusOK, u)
}

// POST /api/v1/auth/google — nhận id_token từ Google Identity Services (web).
// Xác minh qua endpoint tokeninfo của Google (đơn giản, đủ cho MVP;
// R2 chuyển sang verify chữ ký JWKS tại chỗ để bớt 1 round-trip).
func (h *authHandler) google(c *gin.Context) {
	if h.googleClient == "" {
		fail(c, http.StatusNotImplemented, "NOT_CONFIGURED",
			"Chưa cấu hình GOOGLE_CLIENT_ID trong .env", nil)
		return
	}
	var req struct {
		IDToken string `json:"id_token" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		fail(c, http.StatusUnprocessableEntity, "VALIDATION_FAILED", "Thiếu id_token", nil)
		return
	}

	info, err := verifyGoogleIDToken(c, req.IDToken)
	if err != nil || info.Aud != h.googleClient || info.EmailVerified != "true" || info.Email == "" {
		fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Google token không hợp lệ", nil)
		return
	}

	// Có tài khoản với email này rồi (kể cả tài khoản local) → đăng nhập luôn;
	// chưa có → tạo mới với username tự sinh từ email.
	var u userDTO
	err = h.pool.QueryRow(c,
		`SELECT `+userCols+` FROM users WHERE email = $1 AND is_active`,
		info.Email,
	).Scan(&u.ID, &u.Username, &u.Email, &u.DisplayName, &u.AvatarURL, &u.Points)

	if errors.Is(err, pgx.ErrNoRows) {
		base := usernameFromEmail(info.Email)
		for i := 0; i < 4; i++ { // thử tối đa 4 biến thể nếu trùng username
			username := base
			if i > 0 {
				username = fmt.Sprintf("%s_%d", base, time.Now().UnixNano()%10000)
			}
			err = h.pool.QueryRow(c, `
				INSERT INTO users (email, username, auth_provider, display_name, avatar_url)
				VALUES ($1, $2, 'google', $3, $4)
				RETURNING `+userCols,
				info.Email, username, nilIfEmpty(info.Name), nilIfEmpty(info.Picture),
			).Scan(&u.ID, &u.Username, &u.Email, &u.DisplayName, &u.AvatarURL, &u.Points)
			var pgErr *pgconn.PgError
			if errors.As(err, &pgErr) && pgErr.Code == "23505" &&
				strings.Contains(pgErr.ConstraintName, "username") {
				continue
			}
			break
		}
	}
	if err != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}

	h.respondWithTokens(c, http.StatusOK, u)
}

// POST /api/v1/auth/refresh — đọc cookie httpOnly, cấp access token mới + xoay refresh.
func (h *authHandler) refresh(c *gin.Context) {
	raw, err := c.Cookie(refreshCookie)
	if err != nil {
		fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Không có refresh token", nil)
		return
	}
	uid, ok := h.parseToken(raw, "refresh")
	if !ok {
		fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Refresh token hết hạn — đăng nhập lại", nil)
		return
	}

	access, err1 := h.issueToken(uid, "access", accessTTL)
	newRefresh, err2 := h.issueToken(uid, "refresh", refreshTTL)
	if err1 != nil || err2 != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}
	h.setRefreshCookie(c, newRefresh, int(refreshTTL.Seconds()))
	c.JSON(http.StatusOK, gin.H{"access_token": access})
}

// POST /api/v1/auth/logout — xóa cookie refresh.
// TODO R2: thêm bảng revoked_tokens nếu cần thu hồi chủ động.
func (h *authHandler) logout(c *gin.Context) {
	h.setRefreshCookie(c, "", -1)
	c.JSON(http.StatusOK, gin.H{"status": "ok"})
}

// GET /api/v1/me
func (h *authHandler) me(c *gin.Context) {
	uid := c.GetString(ctxUserID)
	var u userDTO
	err := h.pool.QueryRow(c,
		`SELECT `+userCols+` FROM users WHERE id = $1 AND is_active`, uid,
	).Scan(&u.ID, &u.Username, &u.Email, &u.DisplayName, &u.AvatarURL, &u.Points)
	if err != nil {
		fail(c, http.StatusUnauthorized, "UNAUTHORIZED", "Phiên không hợp lệ", nil)
		return
	}
	c.JSON(http.StatusOK, gin.H{"user": u})
}

// ---- helpers ----

func (h *authHandler) respondWithTokens(c *gin.Context, status int, u userDTO) {
	access, err1 := h.issueToken(u.ID, "access", accessTTL)
	refresh, err2 := h.issueToken(u.ID, "refresh", refreshTTL)
	if err1 != nil || err2 != nil {
		fail(c, http.StatusInternalServerError, "INTERNAL", "Lỗi hệ thống", nil)
		return
	}
	h.setRefreshCookie(c, refresh, int(refreshTTL.Seconds()))
	c.JSON(status, gin.H{"user": u, "access_token": access})
}

func (h *authHandler) issueToken(userID, kind string, ttl time.Duration) (string, error) {
	claims := jwt.MapClaims{
		"sub":  userID,
		"kind": kind,
		"iat":  time.Now().Unix(),
		"exp":  time.Now().Add(ttl).Unix(),
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(h.secret))
}

func (h *authHandler) parseToken(raw, wantKind string) (string, bool) {
	tok, err := jwt.Parse(raw, func(t *jwt.Token) (any, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, jwt.ErrSignatureInvalid
		}
		return []byte(h.secret), nil
	})
	if err != nil || !tok.Valid {
		return "", false
	}
	claims, ok := tok.Claims.(jwt.MapClaims)
	if !ok {
		return "", false
	}
	kind, _ := claims["kind"].(string)
	sub, _ := claims["sub"].(string)
	return sub, sub != "" && kind == wantKind
}

func (h *authHandler) setRefreshCookie(c *gin.Context, value string, maxAge int) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(refreshCookie, value, maxAge, refreshPath, "", h.cookieSecure, true)
}

type googleTokenInfo struct {
	Aud           string `json:"aud"`
	Email         string `json:"email"`
	EmailVerified string `json:"email_verified"`
	Name          string `json:"name"`
	Picture       string `json:"picture"`
}

func verifyGoogleIDToken(c *gin.Context, idToken string) (*googleTokenInfo, error) {
	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Get(
		"https://oauth2.googleapis.com/tokeninfo?id_token=" + url.QueryEscape(idToken))
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, errors.New("tokeninfo rejected")
	}
	var info googleTokenInfo
	if err := json.NewDecoder(resp.Body).Decode(&info); err != nil {
		return nil, err
	}
	return &info, nil
}

func usernameFromEmail(email string) string {
	base := strings.ToLower(strings.SplitN(email, "@", 2)[0])
	var b strings.Builder
	for _, r := range base {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '_' {
			b.WriteRune(r)
		}
	}
	s := b.String()
	if len(s) < 3 {
		s = "user_" + s
	}
	if len(s) > 24 {
		s = s[:24]
	}
	return s
}

func nilIfEmpty(s string) any {
	if s == "" {
		return nil
	}
	return s
}
