package api

// Unit test cho tầng logic thuần — chạy bằng `go test ./...` (CI đã gọi).
// Bộ test này đã PASS toàn bộ khi chạy tách stdlib trong môi trường Claude
// (26/7/2026) — giữ trong repo để CI gác cửa mỗi lần sửa code.

import (
	"strings"
	"testing"
	"time"
)

func TestPercentKhen(t *testing.T) {
	if p := percentKhen(9, 0); p != nil {
		t.Errorf("9 vote (<10) phải trả nil để client hiện 'Mới', got %d", *p)
	}
	if p := percentKhen(5, 5); p == nil || *p != 50 {
		t.Errorf("biên 10 vote: muốn 50, got %v", p)
	}
	if p := percentKhen(203, 15); p == nil || *p != 93 {
		t.Errorf("203/218 (số liệu design kit): muốn 93, got %v", p)
	}
	if p := percentKhen(10, 0); p == nil || *p != 100 {
		t.Errorf("10/10 khen: muốn 100, got %v", p)
	}
	if p := percentKhen(0, 10); p == nil || *p != 0 {
		t.Errorf("0/10: muốn 0, got %v", p)
	}
}

func TestCursorRoundtrip(t *testing.T) {
	ts := time.Date(2026, 7, 26, 11, 28, 18, 671269000, time.UTC)
	id := "0e0c7199-86fe-47d3-a7ed-67cfacac047a"

	cur := encodeCursor(ts, id)
	gotTs, gotID, ok := decodeCursor(cur)
	if !ok {
		t.Fatal("roundtrip decode !ok")
	}
	if gotID != id {
		t.Errorf("id lệch: %s", gotID)
	}
	parsed, err := time.Parse(time.RFC3339Nano, gotTs)
	if err != nil || !parsed.Equal(ts) {
		t.Errorf("timestamp lệch: %s", gotTs)
	}

	// Input hỏng phải bị từ chối êm (422 phía handler, không panic)
	for _, bad := range []string{"", "!!!", "bm8tcGlwZQ", "a2hvbmctcGhhaS10aG9pLWdpYW58aWQ"} {
		if _, _, ok := decodeCursor(bad); ok {
			t.Errorf("decodeCursor(%q) phải !ok", bad)
		}
	}
}

func TestUsernameFromEmail(t *testing.T) {
	cases := map[string]string{
		"Thinh.Tran+dev@gmail.com": "thinhtrandev",
		"ab@x.com":                 "user_ab",
		"nguyen_van_a@fpt.vn":      "nguyen_van_a",
	}
	for in, want := range cases {
		if got := usernameFromEmail(in); got != want {
			t.Errorf("usernameFromEmail(%q) = %q, muốn %q", in, got, want)
		}
	}
	if long := usernameFromEmail("abcdefghijklmnopqrstuvwxyz0123@x.com"); len(long) > 24 {
		t.Errorf("phải cắt về ≤24 ký tự, got %d (%s)", len(long), long)
	}
	if got := usernameFromEmail("đỗ-ăn-ngon@x.vn"); len(got) < 3 {
		t.Errorf("email toàn ký tự bị lọc phải có fallback: got %q", got)
	}
}

func TestClampInt(t *testing.T) {
	if clampInt("500", 1, 500) != 500 {
		t.Error("500 trong khoảng")
	}
	if clampInt("9999", 1, 500) != 500 {
		t.Error("vượt max phải kẹp về max")
	}
	if clampInt("0", 1, 500) != 1 {
		t.Error("dưới min phải kẹp về min")
	}
	if clampInt("abc", 1, 500) != 500 {
		t.Error("không phải số → mặc định max")
	}
}

func TestVecLiteral(t *testing.T) {
	if got := vecLiteral([]float64{0.1, -2, 3}); got != "[0.1,-2,3]" {
		t.Errorf("vecLiteral = %s", got)
	}
}

func TestPriceText(t *testing.T) {
	p := func(n int) *int { return &n }
	if priceText(nil, nil) != "chưa rõ giá" {
		t.Error("nil-nil")
	}
	if priceText(p(20000), p(50000)) != "20k–50k" {
		t.Errorf("20k–50k, got %s", priceText(p(20000), p(50000)))
	}
	if priceText(p(100000), nil) != "từ 100k" {
		t.Error("chỉ min")
	}
	if priceText(nil, p(20000)) != "đến 20k" {
		t.Error("chỉ max")
	}
	if kPrice(500) != "500" {
		t.Error("dưới 1000 giữ nguyên")
	}
}

func TestFallbackAnswer(t *testing.T) {
	if !strings.Contains(fallbackAnswer(nil), "chưa tìm thấy") {
		t.Error("rỗng phải nói thật")
	}
	cands := []aiCandidate{
		{Name: "Bún Bò Huế Đông Ba", DistanceM: 242},
		{Name: "Bánh Mì Cô Ba", DistanceM: 40},
		{Name: "Cháo Khuya 24/7", DistanceM: 397},
		{Name: "Quán thứ tư — không được xuất hiện", DistanceM: 999},
	}
	ans := fallbackAnswer(cands)
	if !strings.Contains(ans, "Bún Bò Huế Đông Ba (cách 242m)") {
		t.Errorf("thiếu quán đầu: %s", ans)
	}
	if strings.Contains(ans, "thứ tư") {
		t.Error("chỉ được nêu tối đa 3 quán")
	}
}

func TestRateLimiter(t *testing.T) {
	rl := newRateLimiter(3, time.Hour) // burst 3, hồi rất chậm
	for i := 0; i < 3; i++ {
		if !rl.allow("ip1") {
			t.Fatalf("lượt %d trong burst phải được phép", i+1)
		}
	}
	if rl.allow("ip1") {
		t.Error("lượt 4 phải bị chặn")
	}
	if !rl.allow("ip2") {
		t.Error("IP khác phải có bucket riêng")
	}

	fast := newRateLimiter(10, 100*time.Millisecond)
	for i := 0; i < 10; i++ {
		fast.allow("k")
	}
	if fast.allow("k") {
		t.Error("hết burst phải chặn")
	}
	time.Sleep(60 * time.Millisecond)
	if !fast.allow("k") {
		t.Error("sau khi hồi token phải cho phép lại")
	}
}
