#!/usr/bin/env bash
# FoodMap — smoke test (bash, cần curl + jq). Bản Windows: smoke-test.ps1
set -u
ROOT="${1:-http://localhost:8484}"
BASE="$ROOT/api/v1"
FAILS=0

check() { # $1 = tên, $2 = điều kiện (0/1)
  if [ "$2" = "1" ]; then echo "  PASS  $1"; else echo "  FAIL  $1"; FAILS=$((FAILS+1)); fi
}

echo; echo "FoodMap smoke test → $ROOT"; echo

H=$(curl -s "$ROOT/healthz" | jq -r .status)
check "healthz = ok" "$([ "$H" = "ok" ] && echo 1 || echo 0)"

N=$(curl -s "$BASE/restaurants?bbox=106.68,10.75,106.72,10.80" | jq '.features | length')
check "bbox >= 6 quán seed" "$([ "${N:-0}" -ge 6 ] && echo 1 || echo 0)"

NEARBY=$(curl -s "$BASE/restaurants/nearby?lat=10.7721&lng=106.6980&radius_m=2000")
NN=$(echo "$NEARBY" | jq '.items | length')
TD=$(echo "$NEARBY" | jq '[.items[] | select(.name | contains("Thủ Đức"))] | length')
check "nearby >= 5 quán" "$([ "${NN:-0}" -ge 5 ] && echo 1 || echo 0)"
check "quán Thủ Đức bị loại khỏi 2km" "$([ "${TD:-1}" -eq 0 ] && echo 1 || echo 0)"
RID=$(echo "$NEARBY" | jq -r '.items[0].id')

RAND=$RANDOM
REG=$(curl -s -X POST "$BASE/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"smoke$RAND@foodmap.local\",\"username\":\"smoke$RAND\",\"password\":\"matkhau123\"}")
TOKEN=$(echo "$REG" | jq -r .access_token)
check "đăng ký có token" "$([ "$TOKEN" != "null" ] && [ -n "$TOKEN" ] && echo 1 || echo 0)"

V1=$(curl -s -X PUT "$BASE/restaurants/$RID/vote" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"value":-1,"reason":"het_ban","distance_m":150}')
check "vote lần đầu +2 điểm" "$([ "$(echo "$V1" | jq .points_awarded)" = "2" ] && echo 1 || echo 0)"

V2=$(curl -s -X PUT "$BASE/restaurants/$RID/vote" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"value":1}')
check "đổi chiều vote không cộng lại điểm" "$([ "$(echo "$V2" | jq .points_awarded)" = "0" ] && echo 1 || echo 0)"

ME=$(curl -s "$BASE/me" -H "Authorization: Bearer $TOKEN" | jq .user.points)
check "/me points = 2" "$([ "$ME" = "2" ] && echo 1 || echo 0)"

S=$(curl -s "$BASE/search?q=bun%20bo" | jq '.items | length')
check "search không dấu ra kết quả" "$([ "${S:-0}" -ge 1 ] && echo 1 || echo 0)"

AI=$(curl -s -X POST "$BASE/ai/ask" -H 'Content-Type: application/json' \
  -d '{"question":"quanh day co gi ngon re","lat":10.7721,"lng":106.6980}')
AL=$(echo "$AI" | jq -r '.answer | length')
check "AI trả lời (mode $(echo "$AI" | jq -r .mode))" "$([ "${AL:-0}" -gt 0 ] && echo 1 || echo 0)"

echo
if [ "$FAILS" -eq 0 ]; then echo "TẤT CẢ PASS — backend đạt nghiệm thu! 🍜"; else echo "$FAILS mục FAIL — dán output cho Claude."; exit 1; fi
