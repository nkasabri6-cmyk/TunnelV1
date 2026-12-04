# Sending queued emails without a paid plan

Emails are written to `email_outbox` by database triggers. Something has to call `GET /api/email/dispatch`
(with `Authorization: Bearer <CRON_SECRET>`) to send what is queued. Options checked on 2026-12-04:

| Option | Cost | Frequency | Verdict |
|---|---|---|---|
| Vercel Cron on Hobby | free | once a day, fires anywhere inside the hour | backup only (`vercel.json`, 05:00 UTC) |
| Vercel Cron on Pro | paid | every minute | not used (no paid services) |
| GitHub Actions schedule | free minutes are limited on private repos; each run bills a full minute | every 5 min ≈ 8,600 min/month — over the free quota | not used |
| **Supabase pg_cron + pg_net** | included on every Supabase plan | every minute | **chosen** (M34) |

## How it works (M34)
- `pg_cron` runs `public.email_dispatch_tick()` every minute.
- The tick does nothing unless both Vault secrets exist and something is queued and due.
- It then calls the dispatch endpoint through `pg_net` with the secret. The endpoint applies every rule of the
  email center: provider connected and tested, sending switched on, suppressions and consents, and the demo
  never sends to real people.
- A second job trims `net._http_response` daily.

## Turning it on (one time, per environment, after approving M34)
1. In Vercel, set a sensitive env var `CRON_SECRET` (32+ random characters) and redeploy.
2. In the Supabase SQL editor, store the URL and the same secret in Vault — never in git:
   ```sql
   select vault.create_secret('https://<your-domain>/api/email/dispatch', 'email_dispatch_url');
   select vault.create_secret('<the CRON_SECRET value>', 'email_dispatch_secret');
   ```
3. Check: `select * from cron.job where jobname = 'tunnel-email-dispatch';` and, after a queued email,
   `select status_code from net._http_response order by created desc limit 5;` (200 = called).

Until step 2, nothing is called. Until the email center shows the provider as connected and sending is
switched on, nothing is sent.
