# metanfo-playground

Live web playground and NFO inspector for [github.com/kzeedev/metanfo](https://github.com/kzeedev/metanfo) — a Go library for fetching normalized movie, TV show, and anime metadata from international and Iranian streaming providers and exporting Kodi/Jellyfin `.nfo` files.

Built as a single-binary Go web application using Fiber v3, embedded HTML/CSS/JS assets (`embed.FS`), and a dual-backend cache (Redis / Valkey with automatic in-memory fallback).

## Features

- Search titles or directly fetch metadata by URL or ID (TMDB, AniList, Filimo, Namava, FilmNet, Sheyda, Telewebion, Tamashakhoneh; IMDb search).
- Live syntax-highlighted Kodi/Jellyfin `.nfo` XML inspector, artwork viewer, and raw JSON output.
- One-click `.nfo` download and `metanfo` CLI command generator.
- Domain-whitelisted image proxy (`/api/image`) for VOD CDNs.
- Zero-upstream "Trending Now" carousel backed by Redis/Valkey sorted sets or in-memory hit tracking.

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8080` | HTTP server port (binds to `0.0.0.0:$PORT`). |
| `TMDB_API_KEY` | *(empty)* | Optional TMDB API key. Enables TMDB search/fetch and IMDb `tt...` ID resolution via TMDB. |
| `CACHE_TTL` | `1h` | Cache expiration duration (Go duration format, e.g. `1h`, `6h`). |
| `REDIS_URL` | *(empty)* | Optional Redis / Valkey / Render Key-Value URL. Falls back to in-memory cache if empty or unreachable. |
| `HTTP_PROXY` | *(empty)* | Optional HTTP/HTTPS/SOCKS5 proxy URL used for international providers. |

## Quick Start

### 1. Local Go Run

```bash
cp .env.example .env
go run ./cmd/server
```

Open `http://localhost:8080`.

### 2. Docker Compose (App + Valkey)

```bash
docker compose up --build
```

Open `http://localhost:8080` (or the `PORT` set in `.env`).

### 3. Deploy to Render (Blueprint)

This repository includes a [render.yaml](render.yaml) Blueprint that provisions both the Docker Web Service (`metanfo-playground`) and a free Render Key-Value store (`metanfo-cache`) wired to `REDIS_URL` with `/api/health` checks:

1. Push this repository to GitHub.
2. In the Render dashboard, select **New +** -> **Blueprint** and connect the repository.
3. Enter your optional `TMDB_API_KEY` when prompted and deploy.

## API Endpoints

- `GET /api/health` — Health check (`{"status":"ok","cache":"redis|memory"}`)
- `GET /api/providers` — Registered providers and search/fetch capabilities
- `GET /api/featured` — Curated featured categories (plus Trending Now when available)
- `GET /api/trending` — Top cached trending titles
- `GET /api/search?q=&provider=&type=` — Search across providers
- `GET /api/fetch?id=&provider=&type=` — Fetch metadata, NFO XML, and CLI command
- `GET /api/nfo?id=&provider=&type=` — Download `movie.nfo` or `tvshow.nfo`
- `GET /api/bundle?id=&provider=&type=` — Download a `.zip` bundle containing `.nfo` and local artwork/cast images
- `GET /api/image?url=` — Domain-whitelisted artwork proxy
