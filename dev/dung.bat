@echo off
chcp 65001 >nul
echo Dang tat FoodMap (giu nguyen du lieu)...
docker compose --profile full down
echo Xong. (Muon xoa sach du lieu de init lai: docker compose --profile full down -v)
pause
