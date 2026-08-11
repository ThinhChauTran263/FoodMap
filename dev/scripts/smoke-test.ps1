# ============================================================================
# FoodMap — smoke test tự động (Windows PowerShell)
# Chạy SAU khi backend đã bật:  powershell -File scripts\smoke-test.ps1
# Tự chạy đúng kịch bản nghiệm thu: map bbox → nearby → đăng ký → vote →
# điểm Thổ địa → bỏ vote → search → AI. Xanh hết = backend đạt.
# ============================================================================
$Root = "http://localhost:8484"
$Base = "$Root/api/v1"
$script:Fails = 0

function Check($Name, $Cond) {
  if ($Cond) { Write-Host "  PASS  $Name" -ForegroundColor Green }
  else { Write-Host "  FAIL  $Name" -ForegroundColor Red; $script:Fails++ }
}

Write-Host "`nFoodMap smoke test → $Root`n" -ForegroundColor Cyan

# 1. Health
try { $h = Invoke-RestMethod "$Root/healthz" } catch { $h = $null }
Check "healthz tra loi 'ok' (backend + DB song)" ($h.status -eq "ok")
if (-not $h) { Write-Host "`nBackend chua chay? go run ./cmd/api roi thu lai." -ForegroundColor Yellow; exit 1 }

# 2. Map bbox (GeoJSON)
$fc = Invoke-RestMethod "$Base/restaurants?bbox=106.68,10.75,106.72,10.80"
Check "bbox tra ve FeatureCollection" ($fc.type -eq "FeatureCollection")
Check "co it nhat 6 quan seed trong khung Q.1" ($fc.features.Count -ge 6)

# 3. Nearby 2km quanh Ben Thanh — quan Thu Duc phai bi loai
$nb = Invoke-RestMethod "$Base/restaurants/nearby?lat=10.7721&lng=106.6980&radius_m=2000"
Check "nearby tra ve danh sach" ($nb.items.Count -ge 5)
$thuduc = $nb.items | Where-Object { $_.name -like "*Thu Duc*" -or $_.name -like "*Thủ Đức*" }
Check "quan Thu Duc (11.8km) KHONG lot vao ban kinh 2km" ($null -eq $thuduc)
$rid = $nb.items[0].id

# 4. Dang ky tai khoan ngau nhien
$rand = Get-Random -Maximum 99999
$reg = Invoke-RestMethod -Method Post -Uri "$Base/auth/register" -ContentType "application/json" -Body (@{
  email = "smoke$rand@foodmap.local"; username = "smoke$rand"; password = "matkhau123"
} | ConvertTo-Json)
Check "dang ky tra ve access_token" ($null -ne $reg.access_token)
$H = @{ Authorization = "Bearer $($reg.access_token)" }

# 5. Vote downvote kem ly do → lan dau +2 diem
$v1 = Invoke-RestMethod -Method Put -Uri "$Base/restaurants/$rid/vote" -Headers $H -ContentType "application/json" -Body (@{
  value = -1; reason = "het_ban"; distance_m = 150 } | ConvertTo-Json)
Check "vote lan dau: points_awarded = 2" ($v1.points_awarded -eq 2)
Check "my_vote = -1 sau downvote" ($v1.my_vote -eq -1)

# 6. Doi chieu vote (khong cong diem lai)
$v2 = Invoke-RestMethod -Method Put -Uri "$Base/restaurants/$rid/vote" -Headers $H -ContentType "application/json" -Body (@{ value = 1 } | ConvertTo-Json)
Check "doi chieu vote: points_awarded = 0" ($v2.points_awarded -eq 0)
Check "my_vote = 1 sau khi doi" ($v2.my_vote -eq 1)

# 7. Diem Tho dia phan anh tren /me
$me = Invoke-RestMethod "$Base/me" -Headers $H
Check "/me: points = 2" ($me.user.points -eq 2)

# 8. Bo vote
$v3 = Invoke-RestMethod -Method Delete -Uri "$Base/restaurants/$rid/vote" -Headers $H
Check "bo vote: my_vote = null" ($null -eq $v3.my_vote)

# 9. Search khong dau
$s = Invoke-RestMethod "$Base/search?q=bun%20bo"
Check "search 'bun bo' (khong dau) ra ket qua" ($s.items.Count -ge 1)

# 10. AI ask (fallback khi chua co GEMINI_API_KEY — van phai song)
$ai = Invoke-RestMethod -Method Post -Uri "$Base/ai/ask" -ContentType "application/json" -Body (@{
  question = "quanh day co gi ngon re khong"; lat = 10.7721; lng = 106.6980 } | ConvertTo-Json)
Check "AI tra loi (mode: $($ai.mode))" ($ai.answer.Length -gt 0)

Write-Host ""
if ($script:Fails -eq 0) {
  Write-Host "TAT CA PASS — backend dat nghiem thu! 🍜" -ForegroundColor Green
} else {
  Write-Host "$($script:Fails) muc FAIL — dan output nay cho Claude de sua." -ForegroundColor Red
  exit 1
}
