# Image PostGIS chính thức (PostgreSQL 16 + PostGIS 3.5) + cài thêm pgvector
# để sẵn sàng cho Phase 3 (RAG). Base image đã cấu hình sẵn repo PGDG nên
# chỉ cần apt-get là xong.
FROM postgis/postgis:16-3.5

RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-16-pgvector \
 && rm -rf /var/lib/apt/lists/*
