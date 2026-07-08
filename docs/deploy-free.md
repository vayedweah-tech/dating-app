# Kindred — Free Deploy (no Railway upgrade)

Railway free tier only fits **Postgres + Redis** (2 services). The app runs elsewhere for $0.

| Piece | Free host | Cost |
|-------|-----------|------|
| Next.js website | **Vercel** | $0 |
| Socket.io + crons | **Render** | $0 (may sleep after 15 min idle) |
| PostgreSQL | **Railway** (you already have this) | $0 trial credits |
| Redis | **Railway** (you already have this) | $0 trial credits |

---

## Part 1 — Railway: copy database URLs

Stay in project **soothing-rejoicing**. Do **not** add more services.

### Postgres

1. Click **Postgres** → **Connect**
2. Copy **DATABASE_URL** (use the **public** / external URL if offered)
3. Save it — you'll paste it into Vercel and Render

### Redis

1. Click **Redis** → **Connect**
2. Copy **REDIS_URL**
3. Save it

> If only internal URLs appear, open **Settings → Networking** and enable public access, or use free [Upstash Redis](https://upstash.com) instead and use that `REDIS_URL`.

---

## Part 2 — Run database migrations (once, from your PC)

In PowerShell:

```powershell
cd "c:\Users\Lenovo\Desktop\vaye serios work\kindred"
$env:DATABASE_URL="paste-your-railway-postgres-url-here"
npx prisma migrate deploy
npx prisma db seed
```

---

## Part 3 — Render: Socket.io server (free)

1. Push Kindred to **GitHub** (if not already):
   ```powershell
   git init
   git add .
   git commit -m "Kindred initial"
   # create repo on github.com, then:
   git remote add origin https://github.com/YOUR_USER/kindred.git
   git push -u origin main
   ```

2. Go to [render.com](https://render.com) → sign up with **GitHub** (free)

3. **New → Blueprint** → connect your `kindred` repo  
   Render reads `render.yaml` and creates **kindred-socket**

4. On **kindred-socket** → **Environment**, add:

   | Variable | Value |
   |----------|--------|
   | `DATABASE_URL` | Railway Postgres URL |
   | `REDIS_URL` | Railway Redis URL |
   | `NEXTAUTH_SECRET` | random string (`openssl rand -base64 32`) |
   | `INTERNAL_EMIT_SECRET` | another random string |
   | `PORT` | `10000` (Render sets this automatically; keep if needed) |

   WhatsApp / Cloudinary / Stripe can stay empty for now — stubs work in dev mode.

5. Wait for deploy → copy the public URL, e.g. `https://kindred-socket.onrender.com`

6. Test: open `https://kindred-socket.onrender.com/health` → should show `ok`

> **Note:** Render free tier sleeps after ~15 minutes with no traffic. First chat connection after sleep may take 30–60 seconds to wake up.

---

## Part 4 — Vercel: Next.js website (free)

1. Go to [vercel.com](https://vercel.com) → sign up with **GitHub**

2. **Add New → Project** → import your `kindred` repo

3. **Environment Variables** (Production):

   | Variable | Value |
   |----------|--------|
   | `DATABASE_URL` | Same Railway Postgres URL |
   | `REDIS_URL` | Same Railway Redis URL |
   | `NEXTAUTH_SECRET` | **Same** string as Render |
   | `NEXTAUTH_URL` | `https://YOUR-APP.vercel.app` (update after first deploy) |
   | `NEXT_PUBLIC_SOCKET_URL` | Render socket URL, e.g. `https://kindred-socket.onrender.com` |
   | `SOCKET_SERVER_URL` | Same as `NEXT_PUBLIC_SOCKET_URL` |
   | `INTERNAL_EMIT_SECRET` | **Same** string as Render |

4. **Deploy** → Vercel builds automatically

5. After deploy, copy your Vercel URL → go back to **Environment Variables** → set `NEXTAUTH_URL` to that URL → **Redeploy**

---

## Part 5 — Smoke test

1. `https://YOUR-APP.vercel.app/api/health` → `{ db: "ok", redis: "ok", socketio: "ok" }`
2. Log in (email: `admin@kindred.dev` / `password123` if you ran seed)
3. Open a chat — socket connects to Render

---

## Optional cleanup

Delete unused Railway project **desirable-communication** (Settings → Delete) to save trial credits for Postgres/Redis.

---

## If Railway URLs don't work from Vercel

Use these 100% free alternatives (no Railway DB needed):

- **Postgres:** [neon.tech](https://neon.tech) — free tier, copy connection string
- **Redis:** [upstash.com](https://upstash.com) — free tier, copy `REDIS_URL`

Run `prisma migrate deploy` against Neon, then use those URLs in Vercel + Render instead.
