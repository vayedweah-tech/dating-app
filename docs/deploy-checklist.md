# Kindred — Production Deploy Checklist

Infrastructure layout (all four can live in one Railway project — see
`railway.toml` — or split Next.js onto Vercel using `vercel.json`):

| Component | Where |
|---|---|
| Next.js app | Vercel or Railway (`web` service) |
| Socket.io server | Railway (`socketio` service, always-on Node process) |
| PostgreSQL | Railway Postgres or Neon |
| Redis | Railway Redis or Upstash |

## Environment

- [ ] `DATABASE_URL` points to production Postgres, migrations run
- [ ] `REDIS_URL` points to production Redis
- [ ] `NEXTAUTH_SECRET` is a fresh random string (`openssl rand -base64 32`)
- [ ] `NEXTAUTH_URL` is the production domain
- [ ] `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are live-mode keys
- [ ] `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` is the live publishable key
- [ ] `PREMIUM_PRICE_ID` is the live-mode price ID
- [ ] `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`,
      `WHATSAPP_BUSINESS_ACCOUNT_ID` set and all four templates approved
      (see `/docs/whatsapp-templates.md`)
- [ ] `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` set
- [ ] `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` generated fresh
      for production (`npx web-push generate-vapid-keys`)
- [ ] `NEXT_PUBLIC_SOCKET_URL` points to the public Socket.io URL
- [ ] `SOCKET_SERVER_URL` points to the production Socket.io service
      (private network URL if both run on Railway)
- [ ] `INTERNAL_EMIT_SECRET` matches between the Next.js and Socket.io services

## External services

- [ ] Stripe webhook endpoint registered in the Stripe dashboard pointing to
      `https://<domain>/api/webhooks/stripe`
      (events: `checkout.session.completed`, `customer.subscription.updated`,
      `customer.subscription.deleted`)
- [ ] Cloudinary webhook (notification URL) registered pointing to
      `https://<domain>/api/webhooks/cloudinary`
- [ ] WhatsApp templates approved in Meta Business Manager (2–5 business days)

## Database

- [ ] Run `npx prisma migrate deploy` on the production DB before first boot
- [ ] Run `npx prisma db seed` on the production DB for the interest taxonomy
- [ ] Promote one user to ADMIN role in production DB after first signup:
      `UPDATE "User" SET role = 'ADMIN' WHERE id = '<user id>';`

## Post-deploy smoke test

- [ ] `GET https://<domain>/api/health` returns `{ db: "ok", redis: "ok", socketio: "ok" }`
- [ ] Sign up with a real WhatsApp number — OTP arrives
- [ ] `POST /api/admin/whatsapp-test` succeeds for all four templates
- [ ] Uploaded photo URLs contain the `s--...--` Cloudinary signature
- [ ] Two test accounts can match and chat in real time
- [ ] Stripe checkout completes in live mode and the webhook flips
      the account to PREMIUM
- [ ] Push notification arrives on a subscribed device when offline

Go live: `railway up` (or `vercel deploy --prod` for the Next.js app).
