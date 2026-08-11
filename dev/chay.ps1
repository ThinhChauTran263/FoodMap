# ============================================================================
#  FOODMAP - ban chay "thong minh" (PowerShell)
#  Cach chay:  chuot phai file nay -> Run with PowerShell
#              (hoac tu chay.bat neu may co PowerShell)
#  Khac gi chay.bat: kiem tra Docker + cong truoc, khoi dong nen, doi API song
#  roi TU MO TRINH DUYET, cuoi cung moi do log ra man hinh.
#  Muon tat: dung.bat  (hoac: docker compose --profile full down)
# ============================================================================
Set-Location -Path $PSScriptRoot

Write-Host ""
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host "  FOODMAP - DB + Go API + Web (Docker)" -ForegroundColor Cyan
Write-Host "==============================================" -ForegroundColor Cyan
Write-Host ""

# --- 1. Docker Desktop da chay chua? ----------------------------------------
Write-Host "[1/4] Kiem tra Docker..."
$null = docker info 2>$null
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "[X] Chua ket noi duoc Docker." -ForegroundColor Red
    Write-Host "    Mo Docker Desktop, doi bieu tuong ca voi bao 'running' roi chay lai file nay."
    Write-Host ""
    Read-Host "Nhan Enter de thoat"
    exit 1
}
Write-Host "    OK - Docker dang chay." -ForegroundColor Green

# --- 2. Cong 3333 / 8484 / 5433 co bi chiem khong? --------------------------
Write-Host "[2/4] Kiem tra cong 3333 / 8484 / 5433..."
$busy = @()
foreach ($p in 3333, 8484, 5433) {
    $conn = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue
    if ($conn) { $busy += $p }
}
if ($busy.Count -gt 0) {
    Write-Host "    [!] Cong dang bi chiem: $($busy -join ', ')" -ForegroundColor Yellow
    Write-Host "        Neu la FoodMap cu thi khong sao (Docker se dung lai container)."
    Write-Host "        Neu la app khac (Postgres cai san, Node dev...) thi tat app do truoc."
} else {
    Write-Host "    OK - cong trong." -ForegroundColor Green
}

# --- 3. Build + chay nen -----------------------------------------------------
Write-Host "[3/4] Build va khoi dong (lan dau 5-10 phut, kien nhan)..."
docker compose --profile full up -d --build
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "[X] Build/khoi dong that bai." -ForegroundColor Red
    Write-Host "    Copy NGUYEN khoi chu do o tren dan vao chat cho Claude sua."
    Write-Host ""
    Read-Host "Nhan Enter de thoat"
    exit 1
}

# --- 4. Doi API + Web song ---------------------------------------------------
Write-Host "[4/4] Doi API va Web san sang..."
$deadline = (Get-Date).AddMinutes(4)

$apiOk = $false
while ((Get-Date) -lt $deadline -and -not $apiOk) {
    try {
        $r = Invoke-WebRequest -Uri 'http://localhost:8484/healthz' -UseBasicParsing -TimeoutSec 3
        if ($r.StatusCode -eq 200) { $apiOk = $true }
    } catch { }
    if (-not $apiOk) { Start-Sleep -Seconds 3 }
}

$webOk = $false
while ((Get-Date) -lt $deadline -and -not $webOk) {
    try {
        $r = Invoke-WebRequest -Uri 'http://localhost:3333' -UseBasicParsing -TimeoutSec 5
        if ($r.StatusCode -eq 200) { $webOk = $true }
    } catch { }
    if (-not $webOk) { Start-Sleep -Seconds 3 }
}

Write-Host ""
if ($apiOk) {
    Write-Host "  API : http://localhost:8484/healthz   OK" -ForegroundColor Green
} else {
    Write-Host "  API : http://localhost:8484/healthz   CHUA LEN" -ForegroundColor Yellow
}
if ($webOk) {
    Write-Host "  Web : http://localhost:3333           OK" -ForegroundColor Green
} else {
    Write-Host "  Web : http://localhost:3333           CHUA LEN (Next build lan dau hoi lau)" -ForegroundColor Yellow
}
Write-Host ""

if ($webOk) { Start-Process 'http://localhost:3333' }

Write-Host "Ban do chay bang Mapbox - can NEXT_PUBLIC_MAPBOX_TOKEN trong .env."
Write-Host "Tat he thong: dong cua so nay roi chay dung.bat"
Write-Host ""
Write-Host "----- LOG (Ctrl+C de thoat xem log, container VAN CHAY) -----" -ForegroundColor Cyan
docker compose --profile full logs -f
