# Deployment

## One click: everything on Render's free tier

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/abhi9910348188-tech/testledger)

[`render.yaml`](../render.yaml) describes three free resources, and Render creates and wires them together:

| Resource | Type | Purpose |
|---|---|---|
| `testledger` | Web service (Node 22) | Express API + the built React app on one origin |
| `testledger-db` | PostgreSQL | All data |
| `testledger-cache` | Key Value (Redis-compatible) | Cache + rate-limit counters |

There's nothing to configure. `DATABASE_URL` and `REDIS_URL` are injected from the two resources, `JWT_SECRET` is generated, and the API picks up its public URL from `RENDER_EXTERNAL_URL`.

**Steps**

1. Click the button above (or open the link) and sign in to Render with GitHub. No card is needed.
2. Render shows the three resources from the blueprint. Click **Apply**.
3. Wait 4–6 minutes. The build installs dependencies and builds the React app. On first start the service creates the tables and loads the demo data, and later starts skip both.
4. Open the web service's URL (`https://testledger-xxxx.onrender.com`) and check:
   - `/api/health` returns `{"status":"ok","db":"up","cache":"redis"}`
   - `/api/docs` shows Swagger
   - `admin@testledger.dev` / `Admin@123` signs in

Pushes to `main` redeploy automatically.

```
GitHub ──push──► Render build (npm run render-build)
                   │
                   ▼
                 start (npm run start:render: migrate → seed if empty → server)
                   ├── DATABASE_URL ──► testledger-db      (private network)
                   └── REDIS_URL ─────► testledger-cache   (private network)
```

**Why migrations run at start-up rather than in the build:** only *running* services are on Render's private network, so the build step can't reach the database. Both commands are idempotent, so later starts finish in a second.

## Free-tier limits to know before a demo

- **Cold starts.** The web service sleeps after 15 minutes without traffic. The next request takes about 30–50 s while it wakes. Open the site a minute before you share or present it. A free uptime monitor (e.g. UptimeRobot) pinging `/api/health` every 10 minutes keeps it awake.
- **The free Postgres expires after 30 days**, with a 14-day grace period to upgrade. For a longer-lived demo, use Neon instead (below), which has no expiry.
- **The Key Value store isn't persistent.** A restart empties it, which is harmless: it only holds cache entries and rate-limit counters.
- **Uploads aren't persistent.** The web service's disk is wiped on every deploy and restart, so execution attachments disappear then. The metadata stays, and the download returns a 404. For real use, swap `middleware/upload.js` for S3 or Cloudinary storage.

## Alternative: Neon + Upstash (no expiry)

1. **Neon** (https://neon.tech): create a project and copy the connection string (`postgresql://…?sslmode=require`).
2. **Upstash** (https://upstash.com): create a Redis database and copy the `rediss://…` URL.
3. In `render.yaml`, delete the `databases:` block and the `keyvalue` service, and replace the two `from…` env vars with:
   ```yaml
      - key: DATABASE_URL
        sync: false        # Render asks for it on Apply
      - key: REDIS_URL
        sync: false
   ```
   Set `DATABASE_SSL` to `"true"`.
4. Deploy the blueprint and paste the two URLs when asked.

## Resetting the demo data

The free database only accepts connections from inside Render by default. Use the web service's **Shell** tab in the Render dashboard:

```bash
cd backend && node src/db/migrate.js --reset && node src/db/seed.js --force
```

This drops every table, re-runs the migrations and reseeds. Be careful: it wipes everything.

## Running in production anywhere else

```bash
npm run install:all
npm run build                 # → frontend/dist
NODE_ENV=production JWT_SECRET=… DATABASE_URL=… REDIS_URL=… npm run start:render
```

The server refuses to start in production with the example `JWT_SECRET`. It listens on `PORT` (default 4000), serves the SPA, and handles `SIGTERM` gracefully: it stops accepting connections, then closes the Postgres pool and Redis.
