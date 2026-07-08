# WhatsApp Message Templates — Meta Business Manager Submission Guide

Kindred sends eight template messages via the WhatsApp Cloud API. Templates
must be approved by Meta before they can be sent. Submit them in
**Meta Business Manager → WhatsApp Manager → Message templates → Create template**.

AUTHENTICATION templates (the OTP) are typically approved within minutes;
UTILITY templates usually take a few hours up to 2–5 business days.

Template names below must match exactly — they are hardcoded in
`services/whatsapp.ts`.

---

## 1. `kindred_otp`

| Field | Value |
|---|---|
| Name | `kindred_otp` |
| Category | **Authentication** |
| Language | English (`en`) |
| Code delivery | Copy code |

**Body** (Meta auto-generates authentication body text; the variable is the code):

```
{{1}} is your verification code. For your security, do not share this code.
```

**Button:** "Copy code" (autofill/copy-code button, provided by the
Authentication template type).

Notes:
- Authentication templates use a fixed, Meta-provided text layout — you only
  choose options like "add security recommendation" and code expiry.
- `{{1}}` = the 6-digit OTP code.

---

## 2. `kindred_new_match`

| Field | Value |
|---|---|
| Name | `kindred_new_match` |
| Category | **Utility** |
| Language | English (`en`) |

**Body:**

```
You have a new match on Kindred! 🎉 {{1}} liked you back. Open the app to say hi.
```

**Sample value for {{1}}:** `Riya`

No header, footer, or buttons required.

---

## 3. `kindred_new_message`

| Field | Value |
|---|---|
| Name | `kindred_new_message` |
| Category | **Utility** |
| Language | English (`en`) |

**Body:**

```
{{1}} sent you a message on Kindred: "{{2}}" Open the app to reply.
```

**Sample values:** `{{1}}` = `Riya`, `{{2}}` = `Hey! How was your weekend?`

Notes:
- `{{2}}` is truncated to the first 30 characters by the app before sending.
- No header, footer, or buttons required.

---

## 4. `kindred_moderation_warning`

| Field | Value |
|---|---|
| Name | `kindred_moderation_warning` |
| Category | **Utility** |
| Language | English (`en`) |

**Body** (no variables):

```
Your Kindred account has received a moderation warning for violating our community guidelines. Repeated violations may lead to suspension or a permanent ban. Please review our guidelines in the app.
```

No header, footer, buttons, or sample values needed.

---

## 5. `kindred_weekly_digest`

| Field | Value |
|---|---|
| Name | `kindred_weekly_digest` |
| Category | **Utility** |
| Language | English (`en`) |

**Body:**

```
Your week on Kindred: {{1}} new match(es) and {{2}} people waiting to hear from you. You have the most in common over {{3}}. Open the app to catch up!
```

**Sample values:** `{{1}}` = `2`, `{{2}}` = `5`, `{{3}}` = `Hiking`

Sent Sundays around 10 AM local time to users with recent activity.
Skipped for users who opted out in settings or who received a message
notification in the last 24 hours.

---

## 6. `kindred_nudge_quiet_match`

| Field | Value |
|---|---|
| Name | `kindred_nudge_quiet_match` |
| Category | **Utility** |
| Language | English (`en`) |

**Body:**

```
{{1}} is still waiting to hear from you on Kindred. Don't leave the conversation hanging — open the app and say hi!
```

**Sample value for {{1}}:** `Riya`

---

## 7. `kindred_nudge_return`

| Field | Value |
|---|---|
| Name | `kindred_nudge_return` |
| Category | **Utility** |
| Language | English (`en`) |

**Body** (no variables):

```
It's been a few days! New people have joined Kindred since your last visit. Come back and see who's waiting to meet you.
```

---

## 8. `kindred_nudge_pending_likes`

| Field | Value |
|---|---|
| Name | `kindred_nudge_pending_likes` |
| Category | **Utility** |
| Language | English (`en`) |

**Body:**

```
{{1}} people have liked your Kindred profile and are waiting for you. Upgrade to Premium to see who they are, or keep swiping to find them!
```

**Sample value for {{1}}:** `4`

---

## After approval

1. Confirm all eight templates show status **Approved** in WhatsApp Manager.
2. Set `WHATSAPP_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, and
   `WHATSAPP_BUSINESS_ACCOUNT_ID` in the production environment.
3. Smoke-test each template without a real user flow (admin session required):

```bash
curl -X POST https://<domain>/api/admin/whatsapp-test \
  -H "Content-Type: application/json" \
  -H "Cookie: <admin session cookie>" \
  -d '{ "phoneNumber": "+15551234567", "template": "otp" }'
```

Valid `template` values: `otp`, `new_match`, `new_message`, `moderation_warning`.
