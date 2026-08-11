# 🍜 FoodMap

> A community-driven food discovery map for Vietnamese street food — the
> "hidden gems" that Google Maps and delivery apps miss. Solo full-stack
> portfolio project. *(Tài liệu tiếng Việt: [README.md](./README.md))*

**Stack**: Go (Gin + pgx) · PostgreSQL + PostGIS + pgvector · Next.js 16 +
React 19 + Tailwind v4 · Mapbox GL JS (react-map-gl) · Flutter · Gemini API.

## What it does

- **Map-first UX** — full-screen Mapbox map; hundreds of pins rendered as GPU
  layers with clustering (no DOM markers → 60fps pan/zoom); viewport-based
  fetching backed by PostGIS GIST indexes.
- **Community over stars** — Reddit-style up/downvotes instead of fake-able
  star ratings. Downvotes require a one-tap reason ("out of business",
  "overpriced"...) which becomes operational data: three matching reports
  auto-flag a venue via a DB trigger; admins only handle exceptions.
- **Contribute in under 60s** — crosshair pin-drop flow, chip-based form,
  instant gamification points. Vote/save/pin **before** logging in — actions
  are queued client-side and replayed after auth.
- **AI assistant (RAG)** — "anywhere good & cheap for hotpot around me?" →
  spatial filtering (`ST_DWithin`) → pgvector cosine ranking → Gemini answer
  grounded in real nearby venues, with graceful 3-tier degradation when no
  API key / vector index is configured.
- **Full loop** — search (accent-insensitive Vietnamese), open-now filter
  with overnight hours, saved collections, neighborhood activity feed,
  SEO-ready venue pages, moderation dashboard, PWA, and a Flutter mobile
  client sharing the same REST API.

## Architecture

```
web/      Next.js 16 App Router — Server Components for SEO pages,
          client islands for the map (dynamic ssr:false boundary)
backend/  Go + Gin + pgx — REST API, JWT (access + rotating refresh cookie),
          Cloudinary signed uploads, rate limiting, RAG pipeline
db/       SQL migrations 001→004 — PostGIS geometry(Point,4326),
          functional geography GIST index for metre-radius queries,
          trigger-maintained counters & auto-flagging
mobile/   Flutter client (flutter_map) on the same API
```

## Run locally

```bash
docker compose up -d --build                      # PostGIS + pgvector + schema + seed
cd backend && cp .env.example .env && go mod tidy && go run ./cmd/api
cd web && npm install && cp env.local.example .env.local && npm run dev
```

Works without any API keys: no Mapbox token → guided setup screen; no Gemini
key → AI falls back to keyword mode; no Cloudinary → photo upload skipped.

`scripts/smoke-test.ps1` runs a 10-step acceptance suite against the API.
CI compiles everything and runs migrations against real PostGIS on every push.

## Engineering notes I'm proud of

1. `ST_DWithin` on `geometry(4326)` measures **degrees, not metres** — solved
   with a `geography` cast + functional GIST index so radius queries stay
   index-backed.
2. Vote counters live in the DB via triggers; the API is a single idempotent
   upsert — counts can't drift, no matter how clients retry.
3. RAG filters **space first, vectors second** — ranking before filtering
   would happily recommend a great hotpot place 12km away.
4. "% praised" hides below 10 votes (shows "New" instead) — small-sample
   numbers are noise, not signal.

---

*Design system, API contract and deployment guide live in [`docs/`](./docs).*
