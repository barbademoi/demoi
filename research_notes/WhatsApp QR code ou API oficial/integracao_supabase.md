# Integrating automated WhatsApp (QR-code gateway or official Cloud API) with Supabase (Postgres + Edge Functions) and a static Vercel frontend: building blocks, limits and costs (as of 2026-12-15)

> **How this was researched.** supabase.com and waha.devlike.pro were blocked from this research session (network allow-list), and the Supabase docs-search tool returned "Bad Gateway". The Supabase documentation was therefore read from the **official docs source files in the `supabase/supabase` GitHub repository (master branch, read on 2026-12-15)**. That is the same content supabase.com/docs renders. Each Supabase finding links to the supabase.com page and to the source file. Meta, Z-API, WAHA and Vercel pages were **not opened directly**. Their findings come from search-engine extracts and are marked "(search extract)". **Exchange rate used for every BRL figure:** US$ 1 = R$ 5,7868. This is the PTAX venda rate for 15/12/2026 as reported by a news site; confirm it at the Banco Central. Workload assumed: about 8,000 messages/month (~270/day): confirmations, reminders and monthly billing notices to the business's own customers.

---

## 1. Scheduling and queuing in Supabase: Cron, pg_net and Queues, plus idempotency, throttling, time zones and quiet hours

### Takeaway
Supabase already has every building block needed to schedule and pace ~270 messages/day, at no separate charge:
- **Supabase Cron (pg_cron)** runs jobs as often as every second (the `N seconds` syntax).
- **pg_net** makes asynchronous HTTP calls, and only after the transaction commits.
- **Supabase Queues (pgmq)** adds visibility-timeout retries.

None of them provides idempotency, quiet hours or per-message pacing out of the box. Those come from your own design:
- an outbox table with a unique key per appointment + message type;
- one dispatcher job that sends at most one message per tick;
- local-time rules in `America/Sao_Paulo` applied in SQL, while cron itself runs in GMT.

### Cited Findings
**Supabase Cron / pg_cron**
- Supabase Cron is "a Postgres Module that simplifies scheduling recurring Cron Jobs and monitoring Job runs inside Postgres". Jobs "can run SQL snippets or database functions with zero network latency or make an HTTP request", "anywhere from every second to once a year". — [Supabase: Cron](https://supabase.com/docs/guides/cron) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/cron.mdx)
- Supabase's recommended limits: "no more than 8 Jobs run concurrently" and "Each Job should run no more than 10 minutes". Every run is recorded in `cron.job_run_details`. — [Supabase: Cron](https://supabase.com/docs/guides/cron) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/cron.mdx)
- Sub-minute jobs use "[1-59] seconds (e.g. `30 seconds`)" as the schedule. This needs Postgres 15.1.1.61 or later. In the Dashboard (Integrations → Cron), a job's action can be an HTTP request or a Supabase Edge Function. — [Supabase: Cron quickstart](https://supabase.com/docs/guides/cron/quickstart) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/cron/quickstart.mdx)
- "`cron.job_run_details` grows with every Job run and is never cleaned up automatically, even after a Job is unscheduled." The docs suggest a scheduled cleanup that deletes records older than 7 days. Job names are case-sensitive and can't be edited, and creating a job with the same name overwrites the old one. — [Supabase: Cron quickstart](https://supabase.com/docs/guides/cron/quickstart) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/cron/quickstart.mdx)
- pg_cron's `cron.timezone` setting ("Timezone in which the pg_cron background worker should run") defaults to **GMT**, and the examples are written in GMT.
- `cron.max_running_jobs` defaults to 32.
- "pg_cron can run multiple jobs in parallel, but only one instance of each specific job at a time." If a job is due again while its previous run is still going, "it's queued and starts as soon as the first one completes".
- Seconds "cannot [be used] with the other time units".
- Source for the four points above: [pg_cron README](https://github.com/citusdata/pg_cron) · [source file](https://raw.githubusercontent.com/citusdata/pg_cron/main/README.md)

**pg_net (HTTP calls from Postgres)**
- pg_net is asynchronous by default. `http_get`, `http_post` and `http_delete` requests are "not started until the transaction is committed".
- Pending requests sit in `net.http_request_queue`.
- Responses are "stored for 6 hours in the `net._http_response` table". You can extend this, e.g. `alter system set pg_net.ttl to '24 hours'`.
- Source for the three points above: [Supabase: pg_net](https://supabase.com/docs/guides/database/extensions/pg_net) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/database/extensions/pg_net.mdx)
- The signature is `net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{"Content-Type": "application/json"}', timeout_milliseconds int default 2000) returns bigint`. It returns a request id. **The default timeout is 2,000 ms** for GET, POST and DELETE. — [Supabase: pg_net](https://supabase.com/docs/guides/database/extensions/pg_net) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/database/extensions/pg_net.mdx)
- Documented limitations:
  - "configured to reliably execute up to 200 requests per second";
  - POST bodies can only be JSON;
  - no PATCH or PUT;
  - the request and response tables are unlogged, so they are not preserved "during a crash or unclean shutdown";
  - the page says nothing about automatic retries.

  To find failed requests: `select * from net._http_response where status_code >= 400 or error_msg is not null`. — [Supabase: pg_net](https://supabase.com/docs/guides/database/extensions/pg_net) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/database/extensions/pg_net.mdx)
- `pg_net.batch_size` defaults to 200 rows read from the queue per cycle. Raising it increases the worker's CPU use. — [pg_net GitHub](https://github.com/supabase/pg_net) (search extract)
- Supabase has a troubleshooting article titled **"Database roles can read request headers queued by pg_net"**. In other words, an API key placed in pg_net headers is readable while queued. I saw only the title in search results and did not open the article. — [Supabase troubleshooting](https://supabase.com/docs/guides/troubleshooting/database-roles-can-read-request-headers-queued-by-pg_net-ad6357.md) (search listing)

**Supabase Queues (pgmq)**
- Supabase Queues is "a Postgres-native durable Message Queue system with guaranteed delivery". "A Message is delivered exactly once to a consumer within a customizable visibility window." Messages can be archived "for analytical or auditing" use. Access is controlled through API permissions and RLS. — [Supabase: Queues](https://supabase.com/docs/guides/queues) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/queues.mdx)
- The `pgmq_public` wrappers exposed through the Data API don't include create or drop. They are:
  - `send(queue_name, message jsonb, sleep_seconds int default 0)`, which "optionally delay[s] its visibility to all consumers by a number of seconds";
  - `send_batch`;
  - `read(queue_name, sleep_seconds, n)`, where `sleep_seconds` is the visibility timeout and `n` the maximum number of messages;
  - `pop` (read and delete);
  - `archive(queue_name, message_id)`;
  - `delete(queue_name, message_id)`.

  Source: [Supabase: Queues API](https://supabase.com/docs/guides/queues/api) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/queues/api.mdx)
- pgmq offers "Guaranteed 'exactly once' delivery of messages to a consumer within a visibility timeout". After a `read`, if messages "are not deleted or archived within 30 seconds [the example vt], they will become visible again and can be read by another consumer". The README recommends a `vt` "greater than the expected time it takes to process a message".
  - `send` accepts a delay (the example uses 5 s).
  - Read output columns: `msg_id, read_ct, enqueued_at, last_read_at, vt, message, headers`.
  - Archiving moves a row to the queue's archive table and adds `archived_at`.
  - The README does not describe dead-letter handling.

  Source: [pgmq README](https://github.com/pgmq/pgmq) · [source file](https://raw.githubusercontent.com/pgmq/pgmq/main/pgmq-extension/README.md)
- No separate fee: "Supabase Queues runs entirely in your database so there's no additional costs to use the functionality". This is from the launch blog (Dec 2024). — [Supabase blog: Supabase Queues](https://supabase.com/blog/supabase-queues) (search extract)

**Time zone and daylight saving time (Brazil)**
- Daylight saving time has been suspended since Decree 9.772 (25 Apr 2019). The Ministry of Mines and Energy said there is no DST planned for 2026/2027. Sources disagree on the exact announcement date. — [Jornal do Brasil, 05/10/2026](https://www.jb.com.br/editorias/2026/10/05/horario-de-verao-2026.html); [Folha Vitória](https://www.folhavitoria.com.br/economia/horario-de-verao-em-2026-governo-toma-decisao-e-revela-o-que-vai-acontecer/) (search extracts)

### Inferences
- **Recommended minimal design (developer view):**
  1. **`wa_outbox` table.** One row per message to send, with these columns:
     - `dedupe_key text UNIQUE`, e.g. `appt:<id>:reminder_24h` or `bill:<subscription_id>:<yyyy-mm>`;
     - `kind`, e.g. confirmation, reminder_24h, reminder_2h or billing_notice;
     - `customer_id` and `appointment_id` (nullable for billing notices);
     - `scheduled_at timestamptz` (UTC);
     - `status`: pending → sending → sent → delivered → read, or failed, cancelled or skipped;
     - `attempts`, `last_error`, `provider_message_id`.

     Writing rows with `INSERT … ON CONFLICT (dedupe_key) DO NOTHING` guarantees **one message per appointment and message type**, even if the planner runs twice. A cancelled or rescheduled appointment updates its pending rows.
  2. **Planner job** (every 5 min, SQL only, no HTTP). Creates outbox rows for upcoming appointments and billing dates.
  3. **Dispatcher job** (every 20–30 s, e.g. `'30 seconds'`). Each run:
     - selects **at most one** due row, using `… WHERE status='pending' AND scheduled_at <= now() ORDER BY scheduled_at LIMIT 1 FOR UPDATE SKIP LOCKED`;
     - marks it `sending`;
     - calls pg_net, which posts to an Edge Function `wa-send`.

     pg_cron runs only one instance of a job at a time, and pg_net fires after commit. Together these give a natural pace of **≤1 message per tick (2–3/min, ≥120/hour)**. That is plenty for ~270/day, and also for a billing-day peak of a few hundred messages spread over 2–3 hours. The "one message every N seconds" pace is a single setting.
  4. **Let the Edge Function record the outcome, not pg_net.** pg_net is fire-and-forget: 2 s default timeout, responses kept only 6 h, unlogged tables, no retries. So `wa-send` itself should write the result to `wa_outbox`.
     - A sweep resets rows stuck in `sending` for more than ~10 min back to `pending` and increments `attempts`. After 3–5 attempts the row becomes `failed` and an alert is raised.
     - Either raise `timeout_milliseconds` (e.g. 10–30 s), or have the function answer 202 immediately and finish the work with `EdgeRuntime.waitUntil`.
  5. **pgmq is optional at this volume.** The outbox table already gives idempotency, and the admin panel can read it directly.
     - pgmq adds visibility-timeout retries and archive tables if wanted. Use `read_ct` to stop after N attempts.
     - Long delays such as "24 h before" are better kept as `scheduled_at` in the outbox than as a queue delay.
     - Don't expose `pgmq_public` through the Data API: consumers are server-side.
- **Time zones:**
  - Keep `timestamptz` (UTC) in the database.
  - Compute local rules with `AT TIME ZONE 'America/Sao_Paulo'`. For example, "day before at 10:00 local" is `((appt_at AT TIME ZONE 'America/Sao_Paulo')::date - 1 + time '10:00') AT TIME ZONE 'America/Sao_Paulo'`.
  - Cron expressions are interpreted in GMT. Brazil is currently UTC−3 all year, so 09:00 in São Paulo is `0 12 * * *`.
  - More robust: run the dispatcher frequently and do all local-time logic in SQL. Then a future DST change only needs a tzdata update, not cron edits.
- **Quiet hours:**
  - Enforce them in the dispatcher, e.g. only when `(now() AT TIME ZONE 'America/Sao_Paulo')::time BETWEEN '08:00' AND '20:00'`, plus a Sunday rule if desired. Messages that fall due in quiet hours wait for the next window.
  - Mark reminders `skipped` if the appointment has already started.
  - For early-morning appointments, generate the "2 h before" reminder for the previous evening instead.
- **Owner view:** scheduling and pacing add no Supabase cost, and the database itself prevents duplicates. The main operational risk is pausing: if the sender is down, messages wait. Stale reminders should be dropped rather than sent late.

### Gaps
- I could not confirm whether `cron.timezone` can be changed on Supabase-managed projects. pg_cron supports it, but the Supabase docs only show GMT examples.
- The pages I read don't document pgmq's maximum `send` delay or any dead-letter pattern.
- The `pg_net.batch_size` default (200) comes only from a search extract. The Supabase pg_net page I read doesn't mention it.
- I didn't open the Supabase troubleshooting article on pg_net header visibility, so its exact mitigation is unknown.

---

## 2. Edge Functions: limits, quotas and pricing, cold starts, webhooks without JWT, secrets and Vault, outbound requests

### Takeaway
On **Pro**, an Edge Function gets **400 s of wall-clock time** (150 s on Free), **2 s of CPU** and **256 MB of memory**. That is ample for "send one message" or "receive one webhook", and far too short for a 24/7 WhatsApp socket.
- Pro includes **2 million invocations/month**, then **US$ 2 per extra million**. This workload needs roughly 60k–200k.
- Webhook receivers must run with **`verify_jwt = false`** and authenticate the caller themselves. Depending on the provider, that means a shared secret or an HMAC signature.
- API tokens go in **Edge Function secrets**, or in **Vault** when SQL needs them.

### Cited Findings
**Limits (docs source read 2026-12-15)**
- Per worker and request:
  - memory 256 MB;
  - wall clock 150 s on Free, 400 s on Pro and above;
  - CPU 2 s per worker (async I/O doesn't count);
  - request idle timeout 150 s, after which the function returns 504.
- Function size: 20 MB when bundled with the CLI, 5 MB when bundled server-side.
- Functions per project: Free 100, Pro 1,000, Team 2,000.
- Logs: 10,000 characters per message and a threshold of 100 events per 10 s.
- Nested calls: 30 requests per trace within 60 s.
- Secrets: at most 100 per project, 48 KiB each, and names can't start with `SUPABASE_`.
- Other restrictions:
  - outgoing connections to **ports 25 and 587 are blocked**;
  - HTML is only served on custom domains;
  - no Web Worker or `vm` APIs;
  - Node libraries that need multithreading (such as sharp) aren't supported.
- Source: [Supabase: Edge Functions limits](https://supabase.com/docs/guides/functions/limits) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/limits.mdx)
- A worker that exceeds a resource limit returns **546 (WORKER_RESOURCE_LIMIT)**. When it hits the CPU soft limit, it stops accepting new requests but finishes in-flight ones. — [Supabase: Understanding Edge Function CPU limits](https://supabase.com/docs/guides/troubleshooting/edge-function-cpu-limits) (search extract)
- Background tasks: `EdgeRuntime.waitUntil(promise)` lets a function respond immediately while the work continues. "The maximum duration is capped based on the wall-clock, CPU, and memory limits." A `beforeunload` event signals shutdown. — [Supabase: Background tasks](https://supabase.com/docs/guides/functions/background-tasks) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/background-tasks.mdx)

**Invocations and pricing**
- Invocation quotas per plan:
  - Free: 500,000/month, with no overage;
  - **Pro and Team: 2 million/month included, then US$ 2 per million**;
  - Enterprise: custom.

  Source: [Supabase pricing partial (source file)](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/_partials/billing/pricing/pricing_edge_functions.mdx). Corroborated by [Supabase: About billing](https://supabase.com/docs/guides/platform/billing-on-supabase) (search extract). One third-party site listing "1M + $2.50" contradicts the official figures and is outdated or wrong: [designrevision](https://designrevision.com/blog/supabase-pricing) (search extract).
- How invocations are billed:
  - "You are charged for the number of times your functions get invoked, regardless of the response status code";
  - "Preflight (OPTIONS) requests are not billed";
  - usage is billed in packages of 1 million, and a partial package is billed as a whole one.

  Source: [Supabase: Edge Function invocations](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/platform/manage-your-usage/edge-function-invocations.mdx)
- The **Pro plan starts at US$ 25/month** and includes:
  - one project on Micro compute (additional projects from US$ 10/month);
  - 100,000 MAU;
  - 8 GB disk per project, then US$ 0.125/GB;
  - 250 GB egress, then US$ 0.09/GB;
  - 100 GB file storage;
  - daily backups kept 7 days;
  - 7-day log retention.

  On Free, "Free projects are paused after 1 week of inactivity", with a limit of 2 active projects. Team starts at US$ 599/month. — [Supabase pricing](https://supabase.com/pricing) · [source file plans.ts](https://raw.githubusercontent.com/supabase/supabase/master/packages/shared-data/plans.ts)
- Compute is billed hourly. Micro costs US$ 0.01344/hour, about US$ 10/month. "Paid plans include $10 in Compute Credits, which cover one project running on Nano or Micro Compute size." — [Supabase: Compute usage](https://supabase.com/docs/guides/platform/manage-your-usage/compute) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/platform/manage-your-usage/compute.mdx)
- **Spend Cap (Pro only):** "determines whether your organization can exceed your subscription plan's quota". When it is reached, further use of a capped item is blocked until the next billing cycle instead of being charged.
  - Capped items include Edge Function invocations, egress, disk size and logs.
  - Compute is not capped.
  - The page doesn't say whether the cap is on by default.

  Source: [Supabase: Cost control](https://supabase.com/docs/guides/platform/cost-control) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/platform/cost-control.mdx)

**Cold starts (dated)**
- Sep 2024: "Edge Functions are now 2x smaller and boot 3x faster". One benchmark example dropped from a 275 ms to a 25 ms boot, after redeploying with CLI v1.192.5 or later. — [Supabase blog (2024)](https://supabase.com/blog/edge-functions-faster-smaller) (search extract)
- Jul 2025: Supabase announced "Persistent Storage and up to 97% faster cold start times" for Edge Functions. — [Supabase on DEV (2025)](https://dev.to/supabase/persistent-storage-and-97-faster-cold-starts-for-edge-functions-516f) (search extract)
- Third-party estimates range from under 200 ms to a ~400 ms median, with no stated method. — [markaicode](https://markaicode.com/vs/supabase-edge-functions-vs-vercel-functions/) (search extract)

**Receiving webhooks without a JWT**
- "By default, Edge Functions require a valid JWT in the authorization header." You can turn this off per function in `supabase/config.toml` with `[functions.<name>] verify_jwt = false`, or with `--no-verify-jwt`. The docs warn that this "will allow anyone to invoke your Edge Function without a valid JWT", and use Stripe webhooks as the typical case. — [Supabase: Function configuration](https://supabase.com/docs/guides/functions/function-configuration) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/function-configuration.mdx)
- The current docs use the `withSupabase` helper from `npm:@supabase/server@1`. Both modes below require `verify_jwt = false`:
  - **Server-to-server calls (cron, workers):** use `auth: 'secret'`, which accepts the default secret key in the `apikey` header and gives the handler `ctx.supabaseAdmin`, which bypasses RLS.
  - **Public webhooks:** use `auth: 'none'` "then verify the provider's signature inside the handler". The docs warn: "`auth: 'none'` disables every credential check".
  - "Deno has no synchronous Node crypto", so signature checks must use async Web Crypto.

  Source: [Supabase: Edge Functions auth](https://supabase.com/docs/guides/functions/auth) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/auth.mdx)

**Secrets and Vault**
- Built-in environment variables: `SUPABASE_URL`, `SUPABASE_DB_URL`, `SUPABASE_PUBLISHABLE_KEYS`, `SUPABASE_SECRET_KEYS`, `SUPABASE_JWKS`, and the legacy `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.
- Custom secrets are set in the Dashboard or with `supabase secrets set NAME=value` / `--env-file`, and read with `Deno.env.get`. "Your functions read a new secret immediately, so you don't need to redeploy."
- Only Owners and Administrators can create or delete production secrets.
- Source: [Supabase: Secrets](https://supabase.com/docs/guides/functions/secrets) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/secrets.mdx)
- Vault: secrets are "stored on disk encrypted and authenticated" (AEAD based on libsodium), and "the encryption key is never stored in the database alongside the encrypted data".
  - `vault.create_secret(...)` returns the new secret's UUID.
  - The `vault.decrypted_secrets` view decrypts on the fly, and "anyone that has access to the view has access to decrypted secrets".
  - A dump restored into a new project cannot decrypt the secrets unless the root key is copied first.

  Source: [Supabase: Vault](https://supabase.com/docs/guides/database/vault) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/database/vault.mdx)
- The official pattern for scheduled calls is:
  1. Store `project_url` and the **secret** key in Vault. The docs say not to use the publishable key, because it is public.
  2. Schedule `cron.schedule(... net.http_post(url := (select decrypted_secret from vault.decrypted_secrets where name='project_url') || '/functions/v1/function-name', headers := jsonb_build_object('Content-type','application/json','apikey',(select decrypted_secret ... 'secret_key')), body := ...))`.
  3. In the receiving function, disable `verify_jwt` and use `auth: 'secret'`.

  Source: [Supabase: Scheduling Edge Functions](https://supabase.com/docs/guides/functions/schedule-functions) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/schedule-functions.mdx)

**How each provider authenticates its webhooks**
- **Meta Cloud API.** Every POST is signed with an HMAC-SHA256 of the **raw body**, keyed with the **App Secret**, and sent in `X-Hub-Signature-256` with a `sha256=` prefix. The Verify Token is not the signing key. Verify before parsing, and never re-serialize the JSON. — [Hookdeck: Verify WhatsApp webhooks](https://hookdeck.com/webhooks/whatsapp/verify); [Meta: Webhooks overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/overview) (search extracts)
- **Meta retries.** A webhook that doesn't get a 200 is retried "with decreasing frequency for up to 7 days", then dropped. One POST can batch many updates. This comes from third-party pages that cite Meta. — [Hookdeck: WhatsApp webhooks](https://hookdeck.com/webhooks/whatsapp) (search extract)
- **WAHA.** HMAC signing is opt-in (you configure a key). The `X-Webhook-Hmac` header, sent with an algorithm header of `sha512`, carries the hex HMAC-SHA512 of the raw body. The timestamp header is not covered by the signature, so there is no replay protection. WAHA **retries on any non-2xx, including 400/401, and on network errors**, so handlers must be idempotent. — [Hookdeck: Verify WAHA webhooks](https://hookdeck.com/webhooks/waha/verify); [Hookdeck: WAHA duplicates/retries](https://hookdeck.com/webhooks/waha/guide-duplicates-ordering-retries-timeouts) (search extracts). The official [WAHA webhooks docs](https://waha.devlike.pro/docs/how-to/webhooks) were not reachable.
- **Evolution API v2.** The official webhook page documents the URL, events and `webhook_by_events`, but **no signature scheme**. It was read from the docs source. — [Evolution docs: Webhooks](https://doc.evolution-api.com/v2/en/configuration/webhooks) · [source file](https://raw.githubusercontent.com/EvolutionAPI/docs-evolution/main/v2/en/configuration/webhooks.mdx)
  - Community docs show a `headers` object in `POST /webhook/set/{instance}`, e.g. `"Authorization": "Bearer <token>"`.
  - A GitHub PR describes an optional `jwt_key` that makes Evolution send an HS256 token with a 10-minute expiry.
  - Neither is confirmed in the official reference.
  - Sources: [Evolution API reference: set webhook](https://doc.evolution-api.com/v2/api-reference/webhook/set); [Mintlify mirror](https://mintlify.com/EvolutionAPI/evolution-api/events/webhooks) (search extracts)
- **Z-API.** It only accepts HTTPS webhook URLs, and I found no documented signature header. A third-party Chatwoot fork fixed unauthenticated Z-API webhooks, which had let anyone inject fake messages or "disconnected" events, by adding a per-channel token in the URL query string. — [Z-API: Webhooks intro](https://developer.z-api.io/en/webhooks/introduction); [Chatwoot fork PR #697](https://github.com/Tech-Auris/chatwoot/pull/697) (search extracts)

### Inferences
- **Use two functions:**
  - `wa-send`: called by pg_cron through pg_net with the Supabase secret key, configured with `verify_jwt=false` and `auth:'secret'`. It calls the gateway or Meta synchronously and writes the result.
  - `wa-webhook`: public, configured with `verify_jwt=false` and `auth:'none'`, plus a provider-specific check:
    - Meta: HMAC-SHA256 with the App Secret;
    - WAHA: set an HMAC key and verify the SHA-512 signature;
    - Evolution: a custom `Authorization` header if your version supports it, otherwise a long random token in the URL path or query;
    - Z-API: a long random token in the URL query.

    Compare secrets in constant time and reject failures with 401.
- **Inside `wa-webhook`:**
  - Read the raw body with `await req.text()`, verify it, then `JSON.parse`.
  - Insert into `wa_events` with a unique key on provider + message id + status, using `ON CONFLICT DO NOTHING`.
  - **Respond 200 quickly**, and do the heavier processing in a DB trigger or with `EdgeRuntime.waitUntil`.
  - WAHA and Meta retry anything that isn't 2xx, so return 200 for duplicate or irrelevant events too.
- **Meta's GET handshake.** Meta also requires a GET verification handshake: echo `hub.challenge` when `hub.verify_token` matches. This is standard Meta behaviour but was not re-verified in this session.
- **Where tokens live.** Gateway and Meta tokens belong in **Edge Function secrets**. Only if SQL calls the gateway directly should the token go in Vault, and then remember that headers queued in pg_net are readable by database roles.
- **Alerts can't use SMTP.** Edge Functions block ports 25 and 587, so alerts must go through an HTTP email or notification API.
- **Cold starts don't matter here.** They are tens to hundreds of ms, which is irrelevant for reminders and webhooks. They only bite with pg_net's 2 s default timeout, so raise it.
- **Every hit is billed.** Each POST to the public webhook counts as an invocation, including spoofed or rejected ones. With the Spend Cap on, a flood could use up the quota and block all functions until the next cycle. The risk is low with a 2M quota and a secret URL token.

### Gaps
- The limits page I read lists no maximum request body size for Edge Functions.
- I didn't research whether Edge Functions have static egress IPs, which a gateway would need for IP allowlisting.
- I didn't open Meta's official webhook pages, the WAHA docs or the Z-API docs (blocked or not attempted). Those details come from search extracts and third parties.
- The cost-control page doesn't say whether the Spend Cap is on by default for new Pro organizations.
- I found no documented concurrency or rate limit per Edge Function.

---

## 3. Architecture: why a QR-code session can't run serverless, the standard pattern, and how the Cloud API differs

### Takeaway
A QR-code (WhatsApp Web multi-device) session needs a long-lived socket plus persistent session and cryptographic state on disk. Neither platform here can hold that:
- **Supabase Edge Functions** have a hard cap of 400 s and 256 MB.
- **Vercel Functions** close WebSockets when the function hits its maximum duration (300–800 s; WebSockets are in beta).

**The standard pattern:**
- An **always-on gateway** keeps the session and exposes a REST API plus webhooks. It is either self-hosted (Evolution API or WAHA in Docker on a VPS) or hosted (Z-API).
- **Supabase** calls the gateway over HTTPS and receives its webhooks in an Edge Function.

**With Meta's Cloud API there is no process to run.** Supabase calls the Graph API, and Meta posts webhooks to the same kind of Edge Function. The Vercel static site isn't involved in messaging.

### Cited Findings
- Supabase Edge Functions have a wall clock of 150 s on Free and 400 s on Pro, 256 MB of memory and 2 s of CPU. Background tasks are capped by the same limits. — [Supabase: Edge Functions limits](https://supabase.com/docs/guides/functions/limits) · [source file](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/guides/functions/limits.mdx); [Supabase: Background tasks](https://supabase.com/docs/guides/functions/background-tasks)
- WebSocket support in Vercel Functions is in **public beta** on Fluid compute. Connections **close when the function reaches its maximum duration**.
  - Durations: Hobby 300 s; Pro/Enterprise 300 s by default, 800 s maximum. One Vercel limits page cites an 1,800 s extended maximum, so the figures conflict.
  - Each connection is pinned to one instance.

  Sources: [Vercel docs: WebSockets](https://vercel.com/docs/functions/websockets); [Vercel KB: WebSockets on Vercel Functions](https://vercel.com/kb/guide/do-vercel-serverless-functions-support-websocket-connections); [Vercel: Realtime](https://vercel.com/docs/solutions/realtime) (search extracts)
- QR-session libraries keep persistent local state. Baileys, for example, stores LID mapping files (`lid-mapping-*.json`) in its auth directory and depends on history sync and contact events. — [Baileys issue #2414](https://github.com/WhiskeySockets/Baileys/issues/2414) (search extract)
- **Evolution API v2 events (official docs):**
  - APPLICATION_STARTUP;
  - QRCODE_UPDATED: "Sends the QR code in base64 format for scanning";
  - CONNECTION_UPDATE: "Informs the status of the WhatsApp connection";
  - MESSAGES_UPSERT: "Notifies when a message is received";
  - MESSAGES_UPDATE: "Informs when a message is updated";
  - SEND_MESSAGE: "Notifies when a message is sent";
  - also MESSAGES_SET/DELETE, CONTACTS_*, CHATS_*, GROUPS_*, PRESENCE_UPDATE and NEW_TOKEN.

  Configuration:
  - per instance through `/webhook/instance`, with an `events` array (recommended);
  - `webhook_by_events` appends a per-event path, e.g. `.../messages-upsert`;
  - a global webhook through `WEBHOOK_GLOBAL_URL` and `WEBHOOK_GLOBAL_ENABLED`.

  Source: [Evolution docs: Webhooks](https://doc.evolution-api.com/v2/en/configuration/webhooks) · [source file](https://raw.githubusercontent.com/EvolutionAPI/docs-evolution/main/v2/en/configuration/webhooks.mdx)
- **Evolution payload envelope:** `event`, `instance`, `data`, plus `date_time`, `server_url` and `apikey` in some examples. CONNECTION_UPDATE's `data` carries `state` (e.g. "open") and `statusReason`. Event names arrive either upper-case (`MESSAGES_UPSERT`) or dotted (`messages.upsert`), so parse both. — [Mintlify mirror](https://mintlify.com/EvolutionAPI/evolution-api/events/webhooks); [evolution-python SDK docs](https://strategicprojects.github.io/evolution-python/webhooks/) (search extracts)
- **Z-API webhooks:**
  - **On message received:** fires on any interaction with the connected number. Common fields include `connectedPhone`, `isGroup`, `momment` and `status`. Configure with `PUT update-webhook-received`.
  - **Message status:** reports status changes such as received, read, replied and deleted. The same status can repeat. Configure with `PUT update-webhook-message-status`.
  - **Disconnected:** fires on any communication unavailability. Configure with `PUT update-webhook-disconnected`, using the instance token and a `Client-Token` header.
  - **On connect:** also available.

  Sources: [Z-API: On message received](https://developer.z-api.io/en/webhooks/on-message-received); [Z-API: Message status](https://developer.z-api.io/en/webhooks/on-whatsapp-message-status-changes); [Z-API: On disconnect](https://developer.z-api.io/en/webhooks/on-whatsapp-disconnected); [Z-API: On connect](https://developer.z-api.io/en/webhooks/on-webhook-connected) (search extracts)
- **WAHA:** events include `message`, `message.ack` and `session.status`. The session lifecycle is STOPPED → STARTING → SCAN_QR_CODE → WORKING, with FAILED as an alternative branch. A session in FAILED or SCAN_QR_CODE stops producing message events. — [Hookdeck: WAHA webhooks](https://hookdeck.com/webhooks/waha) (search extract)
- **Meta Cloud API:**
  - Outbound receipts arrive in `value.statuses[]` as `sent`, `delivered`, `read` or `failed`.
  - `delivered` can be skipped when the chat is open, so `read` arrives alone. Treat `read` as proof of delivery.
  - sent, delivered and read share the same message id (wamid), so deduplicate on id + status.
  - `failed` statuses omit `contacts`.

  Sources: [Meta: Status webhook reference](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages/status); [Hookdeck: WhatsApp webhooks](https://hookdeck.com/webhooks/whatsapp) (search extracts)

### Inferences
- **Reference flow (text diagram):**
  - **Sending:** appointments/billing → planner (pg_cron) → `wa_outbox` → dispatcher (pg_cron, every 20–30 s) → pg_net → Edge Function `wa-send` → HTTPS → [gateway on a VPS or hosted service **or** Meta Graph API] → customer's WhatsApp.
  - **Receiving:** customer's WhatsApp → [gateway or Meta] → HTTPS webhook → Edge Function `wa-webhook` → `wa_events` → updates to the `wa_outbox` status and `appointments.confirmed_at`.
  - **Panel:** the static admin panel on Vercel reads these tables with supabase-js, with Realtime optional for live status.
  - **Vercel:** keep messaging in Supabase. Using Vercel Functions as a second backend adds no capability here.
- **Owner implications, QR-code route:** you add one more always-on component to pay for and keep healthy, either a VPS with updates or a hosted monthly fee. If it crashes, or the phone logs out or gets banned, reminders stop until someone re-scans the QR code or fixes the server.
- **Owner implications, Cloud API route:** there is no server to run and Meta handles uptime. In exchange there are per-message charges and template approval, which are covered in other notes.
- **Subscribe only to the events you need.** For Evolution that means MESSAGES_UPSERT, MESSAGES_UPDATE, CONNECTION_UPDATE and QRCODE_UPDATED (plus SEND_MESSAGE if useful). This cuts invocations and the amount of personal data stored. Avoid presence, chats and contacts events.
- **Handling "confirmo" replies:**
  - Normalize the text: lowercase, strip accents, punctuation and emojis.
  - Match a small whitelist, e.g. "confirmo", "confirmado", "sim", "ok", 👍. Numbered options ("1 = confirmar, 2 = remarcar") are more robust.
  - Apply the reply only to the customer's **latest pending** confirmation within a time window.
  - Send anything else to an "unmatched replies" list in the panel for the owner.

### Gaps
- I couldn't open the official WAHA docs (event list, ack codes, retry defaults).
- I couldn't confirm the exact Z-API payload field names (e.g. `phone`, `chatLid`, `senderLid`) from the official pages.
- Gateway hosting costs and Meta per-message costs are outside this note.

---

## 4. Matching inbound replies to customers: Brazilian phone formats, JIDs, LIDs and BSUIDs

### Takeaway
The phone number alone is **no longer a reliable key**, for three reasons:
- Many Brazilian WhatsApp IDs still **lack the 9th digit**.
- **QR-code gateways** increasingly deliver the sender as an opaque **`@lid`** id, with the phone number only sometimes present (`remoteJidAlt` or `senderPn`).
- **Meta's Cloud API added business-scoped user IDs** (BSUID, `user_id`) in 2026, and may omit the phone for users who adopt usernames.

Store every identifier you see for each customer. Match a reply first by the message it quotes, then by identifiers, and send uncertain cases to manual review.

### Cited Findings
- **The 9th digit.** Anatel's change added a ninth digit to mobile numbers (the vendor article dates it to 2010), but "WhatsApp has no way of knowing which numbers have been affected". So many WhatsApp IDs kept the old 8-digit form.
  - Messages sent to the 13-digit form can fail to deliver when the account is registered without the 9.
  - The advice is to store the `wa_id` returned by the contact check and send to it, rather than to the number the customer typed.

  Sources: [Gupshup support](https://support.gupshup.io/hc/en-us/articles/4407840924953-A-brief-note-on-the-inconsistencies-for-mobile-numbers-and-their-WhatsApp-IDs-in-Brazil-digit-9-Mexico-digit-1); [Zoko](https://www.zoko.io/learning-article/whatsapp-id-brazil-mexico); [Chatwoot help](https://www.chatwoot.com/hc/user-guide/articles/1758697086-inconsistencies-for-whats_app-numbers-in-brazil-mexico-and-argentina) (search extracts)
- Vendor and community pages report that 8-digit WhatsApp IDs are common outside area codes 11–28; one gives area code 48 as an example. This is not an official WhatsApp rule. — [Whapi.Cloud FAQ](https://support.whapi.cloud/help-desk/faq/specifics-of-sending-messages-to-numbers-of-different-countries); [Tecnoblog community](https://tecnoblog.net/comunidade/t/bug-no-whatsapp-faz-links-de-telefone-abrirem-o-contato-incorreto-e-afeta-quase-todo-o-brasil/45134?tl=es) (search extracts; I couldn't tell which page made which claim)
- The Cloud API's send response returns `contacts[0].wa_id`, which you can compare with the number you sent. Developers report Cloud API sends to some +55 recipients being "accepted" but never delivered. — [Make community thread](https://community.make.com/t/whatsapp-cloud-api-returns-accepted-but-some-brazilian-55-recipients-report-no-delivery/121591) (search extract)
- **LIDs in Evolution API:**
  - Since v2.3.0 an `@lid` can arrive in place of `remoteJid` (issue titled "lid vindo no lugar do remoteJid na v2.3.0").
  - The visible phone comes from `key.remoteJidAlt` or `key.senderPn`, and "remoteJidAlt frequently arrives empty".
  - A later PR falls back to Baileys' internal `signalRepository.lidMapping` store. It resolved substantially more chats, but some remained unmapped.

  Sources: [Evolution issue #1778](https://github.com/EvolutionAPI/evolution-api/issues/1778); [Evolution PR #2663](https://github.com/evolution-foundation/evolution-api/pull/2663); [Evolution issue #1872](https://github.com/evolution-foundation/evolution-api/issues/1872) (search extracts, 2025–2026)
- **LIDs in Baileys v7 (2025–2026):**
  - When the history payload lacks the mapping data, there is "no fully dependable way" to map every historical LID back to a phone JID.
  - Mappings come from `contacts.upsert`/`contacts.update`, `messaging-history.set` and the persisted `lid-mapping-*.json` files.
  - `contact.phoneNumber` may be undefined, depending on the user's phone-number privacy setting.
  - The `lid-mapping.update` event was reported as never firing for one user.
  - When the customer replies, `senderPn` carries the phone number. At the start of a conversation, only the `@lid` may be available.

  Sources: [Baileys discussion #2551](https://github.com/WhiskeySockets/Baileys/discussions/2551); [Baileys issue #2414](https://github.com/WhiskeySockets/Baileys/issues/2414); [Baileys issue #2263](https://github.com/WhiskeySockets/Baileys/issues/2263); [Baileys issue #1739](https://github.com/WhiskeySockets/Baileys/issues/1739); [Baileys v7 migration guide](https://www.mintlify.com/whiskeysockets/baileys/migration) (search extracts)
- **LIDs in Z-API:** if `chatLid` comes as null, treat the chat as unavailable and use the sender's `@lid`. Group contacts stopped resolving to phone numbers because of `@lid`. — [Z-API blog: LID no WhatsApp](https://z-api.io/blog/lid-no-whatsapp-e-como-funciona/); [Z-API academy: @lid vs JID](https://omni.z-api.io/academy/articles/whatsapp-lid-vs-jid-group-identifiers/?lang=en) (search extracts)
- **Cloud API BSUID (2026):** a business-scoped user ID that is unique per business portfolio. A "parent" BSUID is shared across enrolled portfolios.
  - New webhook fields: `contacts[].user_id` and `messages[].from_user_id`.
  - `contacts[].wa_id` and `messages[].from` **become conditional** once usernames are in play.
  - Timeline, where sources differ:
    - `user_id` in message webhooks from about 31 Mar or early Apr 2026;
    - usernames from June 2026, starting with test countries and expanding gradually;
    - sending by BSUID planned for mid-2026 (May or July, depending on the source).
  - Twilio: "BSUID field required starting June 2026".
  - A provider note says the phone number keeps appearing for users who are in your contact book.

  Sources: [Meta: Business-scoped user IDs](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids/); [Twilio changelog](https://www.twilio.com/en-us/changelog/whatsapp-usernames--new-business-scoped-user-id--bsuid--field-re); [360dialog: Usernames & BSUID](https://docs.360dialog.com/docs/resources/phone-numbers/usernames-and-bsuid); [Medium, 2026](https://medium.com/@matthias_20536/meta-bsuid-is-live-in-whatsapp-cloud-api-what-to-change-in-your-webhooks-and-crm-9b6dc69058dd); [Dualhook transition guide](https://dualhook.com/docs/contacts-bsuid) (search extracts; Meta's own page was seen only as an index)

### Inferences
- **Data model:**
  - `customers.phone_e164` holds digits only: 55 + area code + the 9-digit mobile number.
  - A separate table, `wa_identities(customer_id, provider, kind, value UNIQUE, first_seen, last_seen)`, holds every other identifier. `kind` is one of `jid`, `lid`, `wa_id`, `bsuid` or `parent_bsuid`.
- **Before the first send:**
  - On a QR gateway, call its "number exists" check (the endpoint name varies by gateway and wasn't verified here), then store the canonical JID with or without the 9.
  - On the Cloud API, store `contacts[0].wa_id` from the send response.
- **Matching order for an inbound message:**
  1. **Quoted reply:** if it quotes one of our stored outbound message ids, that gives the appointment directly.
  2. **Exact identifier match** in `wa_identities`: LID, JID, BSUID or wa_id.
  3. **Phone variants:** with and without the 9th digit.
  4. **Unmatched:** send it to manual review in the panel. **Never auto-confirm on an uncertain match.**
- **Learn mappings opportunistically.** Whenever a payload carries both an `@lid` and `remoteJidAlt`/`senderPn`, or both `user_id` and `wa_id`, upsert both into `wa_identities`.
- **Make replies easy to match.** Ask customers to reply to the reminder itself, or use numbered answers.
- **Owner view:** a small share of replies may need one tap in the panel to link them to a customer. The risk to avoid is confirming the wrong appointment, not missing a few confirmations.

### Gaps
- I didn't research whatsmeow's (Go) LID behaviour or WAHA's LID fields (the WAHA docs were blocked).
- I couldn't confirm whether WhatsApp usernames, and contacts identified only by BSUID, are live for Brazilian users as of Dec 2026.
- There is no official WhatsApp statement on which Brazilian area codes keep 8-digit IDs.

---

## 5. Monitoring, alerting and logging with minimal personal data

### Takeaway
Every gateway emits a "connection changed" signal:
- Evolution: CONNECTION_UPDATE and QRCODE_UPDATED;
- Z-API: the disconnected webhook;
- WAHA: session.status.

Meta sends `failed` statuses. Route all of these into the same webhook receiver. Add a database watchdog (pg_cron) that alerts the owner when sending stalls, through a channel other than the WhatsApp number itself: an email API, Telegram, or a banner in the panel. Keep logs lean: masked phone numbers, no message text, short retention, in line with the LGPD necessity principle.

### Cited Findings
- **Evolution:**
  - CONNECTION_UPDATE "Informs the status of the WhatsApp connection", with `data.state` (e.g. "open") and `statusReason`.
  - QRCODE_UPDATED "Sends the QR code in base64 format for scanning", meaning the session needs a new scan.

  Sources: [Evolution docs: Webhooks](https://doc.evolution-api.com/v2/en/configuration/webhooks) · [source file](https://raw.githubusercontent.com/EvolutionAPI/docs-evolution/main/v2/en/configuration/webhooks.mdx); [Mintlify mirror](https://mintlify.com/EvolutionAPI/evolution-api/events/webhooks) (search extract)
- **Z-API:** the disconnected webhook is called "whenever the service identifies any communication unavailability", either on the phone running WhatsApp or between the phone and Z-API. An "on connect" webhook also exists. — [Z-API: On disconnect](https://developer.z-api.io/en/webhooks/on-whatsapp-disconnected); [Z-API: On connect](https://developer.z-api.io/en/webhooks/on-webhook-connected) (search extracts)
- **WAHA:** the recommended response is to alert on `session.status`, because a FAILED or SCAN_QR_CODE session stops producing message events. — [Hookdeck: WAHA webhooks](https://hookdeck.com/webhooks/waha) (search extract)
- **Meta:** sends `failed` statuses, and webhooks not acknowledged with 200 are retried for up to 7 days and then dropped. That means every payload should be stored on arrival. — [Hookdeck: WhatsApp webhooks](https://hookdeck.com/webhooks/whatsapp) (search extract)
- **Supabase observability:**
  - Cron run history is in `cron.job_run_details`, with statuses running, succeeded or failed and a `return_message`. It is never purged automatically. — [pg_cron README](https://raw.githubusercontent.com/citusdata/pg_cron/main/README.md); [Supabase: Cron quickstart](https://supabase.com/docs/guides/cron/quickstart)
  - Failed pg_net requests can be queried in `net._http_response`, which keeps rows for 6 h. — [Supabase: pg_net](https://supabase.com/docs/guides/database/extensions/pg_net)
  - Edge Function logs are limited to 10,000 characters per message and 100 events per 10 s, and SMTP ports 25/587 are blocked. — [Supabase: Edge Functions limits](https://supabase.com/docs/guides/functions/limits)
  - Log retention is 7 days on Pro. — [Supabase pricing source](https://raw.githubusercontent.com/supabase/supabase/master/packages/shared-data/plans.ts)
- **LGPD, Art. 6, III (necessity / data minimization):** processing must be limited to the minimum needed for its purposes. Data must be pertinent, proportional and not excessive. — [LGPD art. 6 (Modelo Inicial)](https://modeloinicial.com.br/lei/LGPD/lei-geral-protecao-dados-pessoais/art-6); [MPF: LGPD fundamentos e princípios](https://www.mpf.mp.br/servicos/lgpd/o-que-e/fundamentos-e-principios) (search extracts)

### Inferences
- **Watchdog job (every 5 min) plus a `wa_health` table.** Alert when:
  - (a) the last connection event is not open / WORKING / connected;
  - (b) a `wa_outbox` row is more than 15 min overdue during business hours;
  - (c) there are 3 or more consecutive failed sends, or the failure rate in the last hour exceeds ~20%;
  - (d) sends are happening but no webhook has arrived for N hours, meaning the gateway → Supabase path is broken;
  - (e) optionally, a pg_net GET to the gateway's status endpoint returns a bad result, checked on the next tick.
- **Alert channel, independent of the WhatsApp session:**
  - transactional email through an **HTTP** API from an Edge Function (SMTP is blocked);
  - a Telegram bot;
  - a red banner in the admin panel.

  Send one alert per incident, plus a "recovered" message.
- **Auto-pause:** while the session is disconnected, the dispatcher stops and rows stay `pending`. It resumes after reconnection. Reminders whose appointment has already passed become `skipped`, not sent late.
- **Logging with minimal personal data:**
  - Log the message id, status, error code and a masked phone (e.g. `+55 DD *****-1234`) or a hash.
  - **Never log message text or tokens** in Edge Function logs.
  - Keep raw payloads in a database table with a 30–90-day purge, and purge `cron.job_run_details` after about 7 days.
  - These retention periods are a recommendation consistent with the LGPD necessity principle, not legal advice.
- **Owner view:** the realistic failure with a QR gateway is the session silently dropping. The watchdog turns that into an alert within minutes, instead of the owner discovering it from customers who missed their reminders.

### Gaps
- I didn't verify the gateway-specific disconnect reason codes, e.g. telling a logout apart from a transient drop in Evolution's `statusReason`.
- I didn't research Meta's account-level webhooks (phone quality rating, template status changes).
- This search found no LGPD guidance specific to application logs.

---

## 6. Expected Supabase cost impact: ~8,000 outbound messages/month plus inbound webhooks on Pro

### Takeaway
**The extra cost is practically zero.** The whole messaging pipeline fits inside what the Pro plan already includes:
- an estimated **~60k–200k Edge Function invocations/month**, against **2 million included** (3–10%);
- at most a few hundred MB of database, against 8 GB included;
- negligible egress;
- no separate fee for Cron, pg_net, Queues or Vault.

The Supabase bill stays at the **Pro base of US$ 25/month (≈ R$ 145)**, with Micro compute covered by the US$ 10 credit. The real messaging costs are outside Supabase: gateway hosting or a hosted-gateway subscription for the QR-code route, or Meta's per-message fees for the official API.

### Cited Findings
- **Pro plan figures:**
  - US$ 25/month, with 2M invocations included and then US$ 2 per million, billed in whole 1M packages;
  - 8 GB disk and 250 GB egress included;
  - a US$ 10 compute credit that covers Micro (US$ 0.01344/h, about US$ 10/month);
  - a Spend Cap is available on Pro.

  Sources: [Supabase pricing partial](https://raw.githubusercontent.com/supabase/supabase/master/apps/docs/content/_partials/billing/pricing/pricing_edge_functions.mdx); [Supabase: Edge Function invocations](https://supabase.com/docs/guides/platform/manage-your-usage/edge-function-invocations); [Supabase pricing (plans.ts)](https://raw.githubusercontent.com/supabase/supabase/master/packages/shared-data/plans.ts); [Supabase: Compute usage](https://supabase.com/docs/guides/platform/manage-your-usage/compute); [Supabase: Cost control](https://supabase.com/docs/guides/platform/cost-control)
- Queues carry "no additional costs". — [Supabase blog: Supabase Queues](https://supabase.com/blog/supabase-queues) (search extract)
- **Exchange rate:** PTAX venda R$ 5,7868 on 15/12/2026 (R$ 5,7686 on 14/12; R$ 5,5686 on 01/12). — [Piranot, 15/12/2026](https://www.piranot.com.br/2026/12/15/noticias/economia/dolar-ptax-fecha-em-r-57868-nesta-terca-feira-15-12-2026-veja-a/); [moed.as PTAX Dec/2026](https://moed.as/ptax/mensal/usd/2026/12.html) (search extracts; confirm in Banco Central SGS series 1)

### Inferences
**Usage estimate.** The volumes are my assumptions; the prices come from the findings above.

| Item | Assumption | Monthly volume | Pro includes | Extra cost |
|---|---|---|---|---|
| `wa-send` invocations | 1 per outbound message | ~8,000 | 2,000,000 invocations | R$ 0 |
| Dispatcher ticks, if the function is called on every tick | every 30 s, 08:00–20:00 (2 × 720 × 30) | ~43,200 (~64,800 at 20 s) | (same pool) | R$ 0 |
| Webhook POSTs | ~4–5 per outbound message (send echo, server/delivery/read acks), plus replies and other chats on the same number | ~35,000–60,000 | (same pool) | R$ 0 |
| Watchdog | every 5 min, 24/7 | ~8,640 | (same pool) | R$ 0 |
| **Total invocations** | | **~60k–120k (plausible worst case ~200k)** | **2M** | **R$ 0** |
| Pathological design: function called every 1 s, 24/7 | 86,400 × 30 | 2,592,000 | over by ~0.6M → 1 package | US$ 2 ≈ **R$ 11,57** |
| Database growth | 8k outbox rows + ~50k events at ~1–3 KB | ~0.1–0.3 GB/month if raw payloads are kept; < 1 GB with a 30–90-day purge | 8 GB disk | R$ 0 |
| Egress | small JSON payloads and panel reads | far below 1 GB | 250 GB | R$ 0 |
| Compute | Micro instance | covered by the credit | US$ 10 credit | R$ 0 |
| **Supabase base fee** | Pro plan | | | **US$ 25 ≈ R$ 144,67/month** |

- **If the system is already on Pro**, as the booking system implies, the **incremental Supabase cost of WhatsApp automation is about R$ 0/month**. Even a 10× surprise in webhook volume stays inside the quota.
- **On Free:** the volume would fit Free's 500k invocations. But Free has a 150 s wall clock, no Spend-Cap choice, and pauses projects after 1 week of inactivity. A revenue-relevant reminder system belongs on Pro.
- **Small owner-side risk:** if the Spend Cap is on and a bug or flood exhausted the quota, functions would be blocked until the next cycle, and reminders with them. The watchdog should also alert on unusual invocation counts.

### Gaps
- I didn't research IOF or other taxes on a USD charge to a Brazilian card, so the real BRL amount will be somewhat higher than R$ 144,67.
- Actual webhook events per message vary by gateway version and by which events are subscribed. Measure them in the first week.
- I didn't research quotas for the Supabase "Logs ingest" usage item. Logs at this volume are expected to be small.
- Gateway hosting cost (VPS or hosted service) and Meta per-message pricing for Brazil are out of scope here and should come from the other notes.
