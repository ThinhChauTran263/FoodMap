@echo off
chcp 65001 >nul
echo.
echo  ============================================================
echo   FOODMAP — chay toan bo bang Docker (DB + Go API + Web)
echo   Lan dau build mat 5-10 phut (tai image + npm install)
echo.
echo   Xong thi mo:   http://localhost:3333   (web)
echo                  http://localhost:8484/healthz  (API)
echo.
echo   Ban do: Mapbox — can NEXT_PUBLIC_MAPBOX_TOKEN trong .env.
echo   Nho restrict token theo URL http://localhost:3333 trong Mapbox dashboard.
echo.
echo   Dung: Ctrl+C  (hoac chay dung.bat)
echo  ============================================================
echo.
where powershell >nul 2>nul
if errorlevel 1 goto basic
echo  [i] Dung ban thong minh (chay.ps1): tu kiem tra Docker/cong,
echo      tu mo trinh duyet khi san sang.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0chay.ps1"
goto end
:basic
docker compose --profile full up --build
:end
pause
