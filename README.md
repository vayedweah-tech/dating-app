# Kindred

Interest-based dating web app with WhatsApp OTP authentication.

## Stack

- Next.js 14 (App Router, TypeScript)
- Tailwind CSS
- PostgreSQL + Prisma ORM
- NextAuth.js (WhatsApp OTP + email/password fallback)

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Start PostgreSQL

**Option A — Docker** (if Docker is installed):

```bash
docker compose up -d
```

Then set `DATABASE_URL` in `.env`:

```
postgresql://kindred:kindred_dev@localhost:5432/kindred?schema=public
```

**Option B — Prisma Dev** (no Docker required):

```bash
npx prisma dev -d -n kindred
npx prisma dev ls   # copy the TCP DATABASE_URL into .env
```

### 3. Apply schema & seed

```bash
npx prisma db push      # or: npm run db:migrate
npm run db:seed
```

### 4. Configure environment

Copy `.env.example` to `.env` and set:

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `NEXTAUTH_URL` | `http://localhost:3000` |
| `NEXTAUTH_SECRET` | Random secret for JWT signing |
| `WHATSAPP_API_TOKEN` | Meta Cloud API token (optional — stubbed in dev) |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta phone number ID (optional) |

### 5. Run dev server

```bash
npm run dev
```

Open [http://localhost:3000/login](http://localhost:3000/login)

## Auth Flow (WhatsApp OTP)

1. Enter phone number → `POST /api/auth/send-otp`
2. OTP is logged to the server console in dev (WhatsApp API stubbed)
3. Enter 6-digit code → `POST /api/auth/verify-otp`
4. New users must provide DOB (18+ gate), gender, and preference
5. Session issued via NextAuth credentials provider

## Test Accounts (after seed)

| Method | Credentials |
|---|---|
| Email | `admin@kindred.dev` / `password123` (ADMIN) |
| Email | `alex@kindred.dev` / `password123` |
| WhatsApp OTP | `15550000002` (existing user, has profile) |

## Project Structure

```
app/           # Next.js App Router pages & API routes
components/    # React components
lib/           # Auth, Prisma client, utilities
services/      # WhatsApp service (stubbed)
prisma/        # Schema, migrations, seed
types/         # TypeScript declarations
```

## What's Next

- [x] Multi-step onboarding (photos, interests, video verification)
- [x] Discovery / swipe UI with Framer Motion
- [x] Match celebration modal
- [ ] Real-time chat (Phase 3)
- [ ] Icebreakers & compatibility game (Phase 3)
- [ ] WhatsApp notifications (Phase 3)

## Phase 2 — End-to-end test flow

1. **Sign up** via WhatsApp OTP at `/login` (OTP logs to server console in dev)
2. **Onboarding** — 4 steps at `/onboarding` (basic info → photos → interests → video)
3. **Pending** — lands on `/pending` after video submit
4. **Admin approve** — log in as `admin@kindred.dev` or `alex@kindred.dev` / `password123`, go to `/admin/verifications`
5. **Discover** — once approved, `/discover` shows swipe cards
6. **Match** — like a user who already liked you back → confetti modal appears

### Swipe as seeded user

Log in as `jordan@kindred.dev` / `password123` to swipe on Alex, Sam, etc. immediately (already verified).
