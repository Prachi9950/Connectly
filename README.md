# Connectly — Cloud-Native Social Networking App (₹0 Cloud Stack)

A full-stack, Instagram-inspired social network engineered to run at **₹0 CAPEX / ₹0 OPEX** on free-tier cloud infrastructure:

- **Frontend (`/frontend`)** — React 18 + Vite (deployable to **Vercel** free tier)
- **Backend (`/backend`)** — Node.js + Express REST API + Docker (deployable to **Oracle Cloud Infrastructure Always-Free VM**)
- **Database** — **PostgreSQL 16** with B-Tree & GIN indexes + persistent named volume (`postgres_data`)
- **Media Storage** — **Cloudflare R2** (zero-egress, 10 GB free tier) with **5-minute presigned PUT URLs**
- **Client-Side Compression** — HTML5 Canvas API (`canvas.toBlob`) resizes images (max width 1080px) to **WebP (~150 KB)** directly in the browser

---

## Project Structure

```text
Connectly/
├── docker-compose.yml          # Isolated api + postgres:16 containers with postgres_data volume
├── frontend/                   # React + Vite SPA (Vercel-ready)
│   ├── .env.example
│   ├── vercel.json
│   └── src/
│       ├── components/         # StoryBar, StoryViewer, PostCard, CreateModal, AuthModal, ProfileView, SearchView
│       ├── data/mockData.js    # Interactive preview fallback when backend is offline
│       ├── services/api.js     # API client + direct-to-R2 presigned PUT uploader
│       └── utils/compressImage.js  # HTML5 Canvas WebP (~150 KB) compression
└── backend/                    # Node.js + Express REST API (OCI Docker-ready)
    ├── .env.example
    ├── Dockerfile
    ├── init.sql                # PostgreSQL 16 schema + B-Tree & GIN indexes
    └── src/
        ├── config/             # env.js, db.js, r2.js
        ├── middleware/         # auth.js (JWT), rateLimit.js (60/min), turnstile.js
        └── routes/             # health, auth, media/presign, posts, stories, users
```

---

## Quick Start

### 1. Frontend Preview (Works Immediately with Mock Fallback)
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```
Open `http://localhost:5173`. If the backend API is not running, Connectly seamlessly enters **Mock Preview** mode so you can explore the feed, 24h stories, WebP compression telemetry, likes, comments, bookmarks, search, and profiles immediately.

### 2. Full Stack with Docker (Backend API + PostgreSQL 16)
```bash
cd backend
cp .env.example .env
# Fill in JWT_SECRET, DATABASE_URL, and Cloudflare R2 credentials

cd ..
docker compose up -d --build
```
- API Health Check (OCI Monitoring / UptimeRobot): `GET http://localhost:4000/api/health`
- Database schema (`backend/init.sql`) initializes automatically on first container start and persists in the `connectly_postgres_data` named volume.

---

## Direct-to-Cloud Media Upload Flow (Zero Server RAM Load)

1. User selects a photo in **Create Post / 24h Story**.
2. Browser resizes (max 1080px wide) and compresses it to **WebP (~150 KB)** via HTML5 Canvas (`canvas.toBlob`).
3. Frontend calls `POST /api/media/presign` (JWT-protected) to receive a **5-minute presigned PUT URL** for Cloudflare R2.
4. Browser sends the WebP bytes **directly to Cloudflare R2** via HTTP `PUT` — zero file bytes pass through the Node.js server.
5. Frontend submits only the caption, optional manual location tag (no GPS tracking), and public CDN URL to `POST /api/posts` (or `POST /api/stories`).

---

## Security & Free-Tier Production Checklist

- **Rate limiting:** 60 requests/min per IP via `express-rate-limit`
- **Auth:** `bcrypt` password hashing (12 rounds) + JWT tokens + optional Cloudflare Turnstile verification
- **Secrets:** All credentials loaded exclusively from `.env` files (`.env` is gitignored)
- **PostgreSQL isolation:** Bound to `127.0.0.1:5432` and internal Docker bridge network
- **Monitoring:** Point **UptimeRobot** and **OCI Monitoring** to `https://your-api-domain/api/health`
