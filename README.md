# Vocabulary Coach

Web app for turning passive English vocabulary into active vocabulary with retrieval practice and spaced repetition.

## Run

```bash
npm install
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

By default the API uses a local PostgreSQL engine (PGlite) and stores data in `server/data`.

To use a full PostgreSQL server, set `DATABASE_URL` and start the database, for example:

```bash
docker compose up -d
```

```
DATABASE_URL=postgres://vocab:vocab@localhost:5432/vocabulary_coach
```

## Hosting (Render)

Same shape as DEAL: one HTTPS URL + Postgres. GitHub Pages cannot host this — the app needs an API and a database.

| Piece | Where |
|---|---|
| HTTPS URL | Render Web Service (`starter`) |
| Postgres | Render Postgres (`basic-256mb`) |
| Build on every PR / `main` | GitHub Actions (`.github/workflows/ci.yml`) |
| Deploy after build on `main` | Same workflow → Render Deploy Hook |

One container: Express serves `/api/*` and the built React app. `DATABASE_URL` comes from the Render Postgres instance.

### One-time setup

1. Push this repo to GitHub.
2. Create a [Render](https://render.com) account (GitHub login).
3. **New → Blueprint** → this repo → `render.yaml`. Apply. Wait until the service is live.
4. In the Render service: **Settings → Deploy Hook** → copy the URL.
5. GitHub repo → **Settings → Secrets and variables → Actions** → secret `RENDER_DEPLOY_HOOK` = that URL.

`autoDeploy` is **off** so a failed CI run cannot ship. Push to `main` → build → hook → new deploy. Manual: **Actions → ci → Run workflow**.

Until the secret exists, CI still runs; deploy is skipped.

### Local prod-shaped run

```powershell
docker build -t voccoach .
docker run --rm -p 4000:4000 -e DATABASE_URL=postgres://vocab:vocab@host.docker.internal:5432/vocabulary_coach voccoach
```

## MVP

- Dashboard: totals, due words, mastery
- My Vocabulary: search, CEFR filter, edit, delete
- Add / edit word
- Flashcard practice
- Ratings: Again / Hard / Good / Easy
- Simple spaced repetition
