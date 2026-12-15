# Open-source, self-hosted WhatsApp APIs linked by QR code: maturity, hosting and real monthly cost in Brazil (as of 2026-12-15)

Projects covered: Evolution API (and Evolution Go), WPPConnect (Server and wa-js), Baileys, whatsapp-web.js, WAHA (ex-Core/Plus), whatsmeow and wuzapi.
Use case: one business number sending about 8,000 messages/month (~270/day): confirmations, reminders and monthly billing notices to its own customers.
Conversion rates used throughout: USD 1 = R$ 5.77 (commercial close 2026-12-14); EUR 1 = R$ 6.1981 (commercial close 2026-12-14). Sources are in section 3. IOF and card spread on foreign charges are not included.

## 1. Project by project: how each works, 2026 maintenance health, license, features, persistence and docs

### Takeaway
Five projects are ready-to-run HTTP servers that suit a single number: WAHA, Evolution API, WPPConnect Server, wuzapi and Evolution Go. Baileys, whatsapp-web.js and whatsmeow are libraries, so the developer has to build and maintain a server around them.

In December 2026 the steadiest projects were:
- **WAHA:** a release every month, Apache-2.0, and every former paid "Plus" feature free since June 2026.
- **WPPConnect:** several releases a week in Nov–Dec 2026.

The others carry more governance or maintenance risk:
- **Evolution API** has the largest Brazilian community. But it went about 11.5 months without a stable release (2025-12-05 to 2026-11-23). It added brand-protection conditions to its license, and its 2.4 line requires a free license activation against its foundation's server.
- **Baileys,** the engine under Evolution API, almost wound down in 2026 and was revived only in December 2026.

### Cited Findings

**Snapshot table.** Star, fork and issue counts are as rendered on GitHub on 2026-12-15. Release dates come from the GitHub release feeds.

| Project | What it is / how it connects | License and restrictions | Community size | Latest release (date) | Persistence needed |
|---|---|---|---|---|---|
| Evolution API | Node.js HTTP server. Uses Baileys (direct WhatsApp Web socket, no browser) and can also use Meta's official Cloud API | Apache-2.0 plus brand-protection conditions (logo and copyright preservation, usage notification). From 2.4.0 a free license activation is mandatory | 10.4k stars, 7.5k forks, 185 open issues, 80 open PRs, 2,635 commits | v2.3.8, 2026-11-23 ("Latest"). 2.4.0-rc2, 2026-05-17 (pre-release) | PostgreSQL or MySQL required. Redis recommended |
| Evolution Go | Go HTTP server on whatsmeow (socket) | Apache-2.0 plus brand conditions. "Requires a license to operate". Telemetry on | ~1.0k stars, 619 forks, 74 open issues, 81 open PRs | v0.7.2, 2026-07-03. Main branch updated 2026-11-12 | PostgreSQL (two databases) |
| WAHA | HTTP server with 4 engines: WEBJS and WPP (browser), NOWEB and GOWS (browserless socket) | Apache-2.0. Former Plus features in the free image since 2026.6.1 | 8.1k stars, 2.0k forks, 477 open issues, 40 open PRs | 2026.11.1, 2026-12-02 | Local files by default. PostgreSQL supported |
| WPPConnect Server (+ wa-js) | Node.js HTTP server that drives WhatsApp Web in Chromium | Apache-2.0 | 1.1k stars, 789 forks, 42 open issues, 4 open PRs, 3,106 commits | Server v2.10.110, 2026-12-13. wa-js v4.8.6, 2026-12-01, plus a nightly on 2026-12-15 | Docker volumes (tokens, browser data, media) |
| Baileys | TypeScript/JavaScript library ("Socket-based ... API for WhatsApp Web"), now with a Rust core | MIT | 12.0k stars, 3.6k forks, 208 open issues, 25 open PRs | v7.2.3, 2026-12-15 | The developer supplies the auth-state store |
| whatsapp-web.js | Node.js library that drives WhatsApp Web through Puppeteer (a browser) | Apache-2.0 | 23.1k stars, 5.2k forks, 60 open issues, 65 open PRs | v1.34.8, 2026-11-12 | The developer chooses an auth strategy (guide in the README) |
| whatsmeow | Go library for the WhatsApp Web multi-device API (socket) | MPL-2.0 | 8.1k stars, 1.4k forks, 1,748 commits | No tagged releases visible (Go module) | The developer supplies it |
| wuzapi | Go REST server on whatsmeow (socket, no browser) | MIT | 1.1k stars, 508 forks, 66 issues, 9 PRs, 794 commits | Release date not shown on the repo page | SQLite by default, PostgreSQL optional |

Sources for the table: [Evolution repo](https://github.com/evolution-foundation/evolution-api), [Evolution release feed](https://github.com/evolution-foundation/evolution-api/releases.atom), [Evolution Go repo](https://github.com/evolution-foundation/evolution-go), [Evolution Go 0.7.2 (newreleases.io)](https://newreleases.io/project/github/evolution-foundation/evolution-go/release/0.7.2), [Evolution Go on pkg.go.dev](https://pkg.go.dev/github.com/evolution-foundation/evolution-go), [WAHA repo](https://github.com/devlikeapro/waha), [WAHA release feed](https://github.com/devlikeapro/waha/releases.atom), [WPPConnect Server repo](https://github.com/wppconnect-team/wppconnect-server), [WPPConnect Server release feed](https://github.com/wppconnect-team/wppconnect-server/releases.atom), [wa-js release feed](https://github.com/wppconnect-team/wa-js/releases.atom), [Baileys repo](https://github.com/WhiskeySockets/Baileys), [Baileys release feed](https://github.com/WhiskeySockets/Baileys/releases.atom), [whatsapp-web.js repo](https://github.com/pedroslopez/whatsapp-web.js), [whatsapp-web.js release feed](https://github.com/pedroslopez/whatsapp-web.js/releases.atom), [whatsmeow repo](https://github.com/tulir/whatsmeow), [wuzapi repo](https://github.com/asternic/wuzapi).

**Evolution API** (repo moved to the `evolution-foundation` organization)
- **Stable releases:**
  - v2.3.5 (2025-10-15), v2.3.6 (2025-10-21), v2.3.7 (2025-12-05).
  - Then nothing stable until v2.3.8 (2026-11-23).
  - 2.4.0-rc1 (2026-05-06) and 2.4.0-rc2 (2026-05-17) stayed pre-releases.
  - Source: [release feed](https://github.com/evolution-foundation/evolution-api/releases.atom).
- **What v2.3.8 fixed:**
  - Instances that stay "open" but stop receiving messages, or receive them hours late.
  - A connection drop ("stream errored out") about every 50 minutes.
  - It still ships Baileys 7.0.0-rc.9 "with a patch".
  - Source: [releases page](https://github.com/evolution-foundation/evolution-api/releases).
- **2.4.0-rc1, breaking change:** license activation is required. Until activated, business endpoints return HTTP 503 `LICENSE_REQUIRED`. The upgrade also requires a `db:deploy` migration. It adds interactive messages (carousel, list, PIX, CTA), a `messaging-history.set` event, a rebuilt manager and LID-to-phone mapping with caching — [releases](https://github.com/evolution-foundation/evolution-api/releases).
- **2.4.0-rc2:** adds optional headless auto-activation with an operator email — [releases](https://github.com/evolution-foundation/evolution-api/releases).
- **The license itself:** the community license is free, with no charge for activation or continued use and no instance limit. At activation the Evolution version and the server IP (for approximate geolocation) are collected. 2.3.x does not require activation — [Licensing docs](https://docs.evolutionfoundation.com.br/licensing), [Licensing FAQ](https://docs.evolutionfoundation.com.br/licensing/faq).
- **Code license:** Apache-2.0 "with additional brand-protection conditions (LOGO/copyright preservation and Usage Notification requirement)". "Evolution Foundation", "Evolution" and "Evolution API" are trademarks — [repo](https://github.com/evolution-foundation/evolution-api).
- **Requirements:** Node.js 20+, PostgreSQL or MySQL (Prisma), and Redis "recommended for caching" — [repo](https://github.com/evolution-foundation/evolution-api).
- **Integrations:** Typebot, Chatwoot, RabbitMQ, Kafka, SQS, Socket.io, Dify, OpenAI, S3/MinIO, plus Flowise, n8n, NATS and Pusher in the architecture section — [repo](https://github.com/evolution-foundation/evolution-api).
- **2025 releases** (year inferred from the release order):
  - v2.3.2 added SOCKS proxy support.
  - v2.3.3 fixed a critical path traversal in `/assets` and added a Prometheus `/metrics` endpoint.
  - v2.3.4 open-sourced the Evolution Manager v2.
  - Source: [releases](https://github.com/evolution-foundation/evolution-api/releases).
- **"v3" claim (unverified):** a Brazilian hosting blog says v3 brings breaking changes and that v2 gets only security fixes until mid-2026 — [Rollin Host blog](https://www.rollinhost.com.br/blog/evolution-api-v3-mudancas-como-migrar). The official releases page shows no v3 tag as of 2026-12-15, and v2.3.8 is marked Latest — [releases](https://github.com/evolution-foundation/evolution-api/releases).
- **Brazilian footprint:**
  - Official docs are in Portuguese on a `.com.br` domain, including a guide for HostGator Brazil VPS — [Evolution docs, HostGator](https://docs.evolutionfoundation.com.br/infraestrutura/hostgator-evolution-api).
  - Several Brazilian hosts sell VPS with Evolution pre-installed (see section 3) — [Megadedicados](https://megadedicados.com.br/apps/evolution-api/), [Masterdaweb](https://masterdaweb.com/en/marketplace/evolution-api).

**Evolution Go** (the same foundation's whatsmeow-based server)
- What the README says:
  - "Evolution Go requires a license to operate". API endpoints return 503 until activated through the Manager, and periodic heartbeats keep the activation alive.
  - Telemetry is on and collects routes used and API version (the README says "no sensitive or personal data").
  - It needs PostgreSQL via GORM (one auth database and one users database). Saving messages is off by default.
  - Source: [repo](https://github.com/evolution-foundation/evolution-go).
- v0.7.2 (dated 2026-07-03 on newreleases.io) moved from a vendored whatsmeow fork to upstream whatsmeow — [newreleases.io](https://newreleases.io/project/github/evolution-foundation/evolution-go/release/0.7.2).

**WAHA (WhatsApp HTTP API)**
- **Plus is now free:** 2026.6.1 (22 June) says: "WAHA Plus features are now part of the WAHA Core image." — [release 2026.6.1](https://github.com/devlikeapro/waha/releases/tag/2026.6.1).
- **What the blog post adds** (seen only through search extracts, because the vendor site could not be fetched):
  - The Core, Plus and PRO tiers become one optional "Community" tier.
  - The `devlikeapro/waha-plus` image will keep being published for a while.
  - Source: [WAHA blog "WAHA 2026.6 – WAHA Community"](https://waha.devlike.pro/blog/waha-community/).
  - A Brazilian comparison site also says WAHA is free since 2026.6.1 and that the real cost is the server and operations — [Wafly](https://wafly.com.br/comparativos/alternativa-waha/).
- **Old pricing (before June 2026):**
  - The pricing page listed Plus at "19$" through donations or subscriptions (Boosty, Patreon, crypto) — [WAHA pricing (search extract)](https://waha.devlike.pro/pricing).
  - The Boosty page lists a Pro tier at $106/month (source access and priority support) — [Boosty](https://boosty.to/wa-http-api).
  - The price of the optional "Community" subscription is unconfirmed. One secondary source says $5/month.
- **Release cadence:** monthly calendar-versioned releases: 2026.6.1 (06-22), 2026.6.2 (06-27), 2026.7.1 (07-15), 2026.7.2 (07-29), 2026.8.1 (08-14), 2026.8.2 (09-01), 2026.9.1 (09-22), 2026.9.2 (10-02), 2026.10.1 (10-28), 2026.11.1 (12-02) — [release feed](https://github.com/devlikeapro/waha/releases.atom).
- **Features in 2026 release notes:**
  - Lids API that resolves `@lid` to phone numbers.
  - ChatWoot integration.
  - Scoped session keys.
  - SOCKS5 proxy with health checks (2026.11.1).
  - PostgreSQL storage (a `lids/count` fix with PostgreSQL in 2026.10.1).
  - Expired media re-requested from the phone (2026.9.1).
  - Graceful shutdown across engines (2026.8.1).
  - Source: [release feed](https://github.com/devlikeapro/waha/releases.atom).
- **Engines:**
  - WEBJS and WPP are browser engines, heavy on CPU and RAM.
  - NOWEB and GOWS are browserless WebSocket engines, much lighter. GOWS is positioned as NOWEB's eventual replacement.
  - Source: [third-party guide](https://whatsapp.checkleaked.cc/blog/waha-whatsapp-http-api).
- A one-click Railway template exists — [Railway: Deploy & Host WAHA](https://railway.com/deploy/waha-api).

**WPPConnect Server and wa-js**
- **Server:** self-hosted REST API built on the WPPConnect Node library, which controls WhatsApp Web.
  - Needs Chromium and Node 22.
  - Features: session tokens, webhooks, a Manager UI, Chatwoot, webhook URL allowlists and `/healthz`.
  - Docs: Swagger, Postman, and a Portuguese README.
  - Community: Discord, Telegram and YouTube, funded through Open Collective.
  - The README recommends a private random `SECRET_KEY`, a pinned `WPP_SERVER_TAG` and preserved named volumes.
  - The ecosystem includes "a browser-free Go server built on whatsmeow".
  - Source: [repo](https://github.com/wppconnect-team/wppconnect-server).
- **Server releases:** 10 releases from v2.10.101 (2026-11-29) to v2.10.110 (2026-12-13).
  - v2.10.105 updated the WPPConnect library to 2.4.8.
  - v2.10.109 "skip phone lookup for LID recipients".
  - Source: [release feed](https://github.com/wppconnect-team/wppconnect-server/releases.atom).
- **wa-js** (the injected WhatsApp Web layer):
  - v4.7.2 (10-23), v4.8.0 (11-13), v4.8.1 (11-17), v4.8.2 (11-18), v4.8.5 (11-26), v4.8.6 (12-01), nightly (12-15).
  - Fixes for a removed LID getter, login when `main_loaded` is missing, and QR expiry.
  - Source: [release feed](https://github.com/wppconnect-team/wa-js/releases.atom).

**Baileys**
- **Security notice (README):** "Versions 7.1.1 through 7.2.1 have a critical vulnerability (GHSA-gr39-hf76-ppfv); versions before 7.0.2 have several others; use 7.2.2 or later." — [repo](https://github.com/WhiskeySockets/Baileys).
- **Warnings and production advice (README):** "Do not spam people with this." The maintainers discourage bulk or automated messaging. The README recommends Polymorfa, a hosted service co-founded by the maintainers, "for production" — [repo](https://github.com/WhiskeySockets/Baileys).
- **December 2026 release run:** v7.0.0 (12-01), v7.0.2 (12-04, security release with six advisories), v7.1.0 "Baileys is back" (12-05), v7.2.0 (12-09: voice and video calls via `baileys-voip`, buttons and lists), v7.2.1 (12-11), v7.2.2 (12-14, security), v7.2.3 (12-15) — [releases](https://github.com/WhiskeySockets/Baileys/releases), [release feed](https://github.com/WhiskeySockets/Baileys/releases.atom).
- **Who pays for maintenance:** the release notes say two maintainers co-founded Polymorfa, which pays for the team's time on these releases — [releases](https://github.com/WhiskeySockets/Baileys/releases).
- **Near-shutdown in 2026:**
  - Before v7.0.0, maintenance slowed and the maintainers planned to sunset the project by 2028 (announced in August). That decision was "reversed indefinitely" — [status page](https://baileys.wiki/status), [v7.1.0 notes](https://baileys.wiki/migration/v7-1-0).
  - Community worry: "Is Baileys ending?" (April 2026, closed as not planned), "Is Baileys no longer maintained?" (October 2026), and a user claim that it is "gradually being phased out" — [#2515](https://github.com/WhiskeySockets/Baileys/issues/2515), [#2877](https://github.com/WhiskeySockets/Baileys/issues/2877), [#2871](https://github.com/WhiskeySockets/Baileys/issues/2871).

**whatsapp-web.js**
- **Type:** a library, "A WhatsApp client library for NodeJS that connects through the WhatsApp Web browser app", using Puppeteer. Node 18+.
- **Features:** buttons and lists are marked deprecated. Sending video needs Google Chrome.
- **Disclaimer:** "not guaranteed you will not be blocked".
- Source: [repo](https://github.com/pedroslopez/whatsapp-web.js).
- **Releases:** v1.34.3 (2025-12-13), v1.34.4 (2026-01-05), v1.34.5 and v1.34.6 (2026-01-30), v1.34.7 (2026-04-24), v1.34.8 (2026-11-12) — [release feed](https://github.com/pedroslopez/whatsapp-web.js/releases.atom).

**whatsmeow and wuzapi**
- **whatsmeow** (Go, MPL-2.0):
  - Supports sending and receiving text and media, groups, receipts and app state. Status messages are "experimental".
  - Does not support broadcast lists or calls.
  - Source: [repo](https://github.com/tulir/whatsmeow).
- **wuzapi** (Go, MIT):
  - "an implementation of the @tulir/whatsmeow library as a simple RESTful API service". It talks directly to WhatsApp's WebSocket servers, with no browser.
  - Features: multiple users with tokens, webhooks with optional HMAC-SHA256 signing, RabbitMQ, S3 media, per-user proxy, a `/dashboard`, and Swagger at `/api`.
  - Storage: SQLite by default, PostgreSQL optional.
  - The README warns that protocol changes can break connections and that misuse can get numbers banned.
  - Source: [repo](https://github.com/asternic/wuzapi).

**Documentation quality** (from what each project publishes)
- **Evolution:** Portuguese docs site with infrastructure and licensing guides — [docs](https://docs.evolutionfoundation.com.br/licensing).
- **WAHA:** docs with FAQ benchmarks and scaling guides — [WAHA FAQ](https://waha.devlike.pro/docs/overview/faq), [scaling post](https://waha.devlike.pro/blog/waha-scaling-how-to-handle-500-sessions/).
- **WPPConnect:** Swagger, Postman and a Portuguese README — [repo](https://github.com/wppconnect-team/wppconnect-server).
- **Baileys:** wiki with a v7 migration guide and a production checklist — [v7 migration](https://baileys.wiki/migration/v7), [repo](https://github.com/WhiskeySockets/Baileys).
- **wuzapi:** README, Swagger and dashboard — [repo](https://github.com/asternic/wuzapi).

### Inferences
- **What fits a barbershop that depends on one developer:** a ready server such as WAHA (GOWS or NOWEB engine), Evolution API 2.3.x, wuzapi or WPPConnect Server.
  - Building on Baileys, whatsapp-web.js or whatsmeow directly means the developer also owns session storage, reconnection logic and webhooks, which is more custom code to keep alive.
- **Socket-based engines are lighter and have fewer moving parts** than browser-based ones. Socket-based: Baileys, whatsmeow, WAHA NOWEB/GOWS, Evolution, wuzapi. Browser-based: whatsapp-web.js, WPPConnect, WAHA WEBJS/WPP.
- **Brazilian community:** Evolution's is by far the largest (Portuguese docs, many Brazilian hosts and tutorials). WPPConnect is the second Brazilian option.
- **Evolution's governance moved toward vendor control:**
  - brand conditions,
  - a mandatory activation call to a foundation server from 2.4 on, which shares the server IP,
  - telemetry and activation heartbeats in Evolution Go,
  - and an 11.5-month gap between stable releases.

  For a long-lived business setup, that is a dependency risk even though the license is free today.
- **Possible vulnerable Baileys inside Evolution's stable release:** Evolution v2.3.8 bundles a patched Baileys 7.0.0-rc.9, while the Baileys README says versions before 7.0.2 have "several" vulnerabilities. Unless Evolution backported those fixes (not verified), the current Evolution stable line may carry known Baileys issues. The developer should check this.
- **The library mapping inside WAHA is not verified this session.** WAHA's NOWEB engine is commonly described as Baileys-based and GOWS as whatsmeow-based. If correct, WAHA inherits fixes from both ecosystems but also their breakages.

### Gaps
- **Not reachable from this research session:** the GitHub REST API, `waha.devlike.pro` (WAHA docs and pricing) and Docker Hub. So there are no contributor counts, commit frequency or Docker pull counts. Stars come from rendered GitHub pages, and WAHA pricing and blog details come only from search extracts.
- The price of WAHA's optional "Community" subscription is unconfirmed. $5/month was reported by one secondary source only.
- Star count for wa-js was not captured.
- Evolution API "v3" and the official "Evolution API Cloud" could not be confirmed on official pages.
- Whether Evolution v2.3.8 includes the Baileys 7.0.2 security fixes is unknown.

## 2. How each project coped with WhatsApp changes in 2025–2026 (LID, usernames, forced logouts, protocol updates, ban waves)

### Takeaway
Every project broke at least once in 2025–2026. Fixes reached official releases anywhere from a few days to about four months later:
- **LID identifiers** (contacts appearing as `@lid` without a phone number) caused months of incremental fixes from mid-2025 onward.
- **Evolution API:** a "connected but deaf" bug in Nov 2026 silenced inbound messages for 5–21 hours per incident. A stable fix took about 19 days.
- **whatsapp-web.js:** an internal WhatsApp Web rename in July 2026 broke message IDs and media. A fix reached its npm release only on 2026-11-12.
- **whatsmeow-based servers:** hit a "client outdated (405)" rejection in early Nov 2026.
- **WAHA and WPPConnect:** shipped LID and connection fixes on a weekly or monthly rhythm.

Ban-wave claims for 2026 come mostly from vendors and have no official numbers behind them.

### Cited Findings

**LID transition (2025 → 2026)**
- **How it started:** libraries began receiving `@lid` in place of phone-based JIDs, first in groups and then in direct chats. Early reports said sending to groups crashed and sessions broke — [Baileys #1465](https://github.com/WhiskeySockets/Baileys/issues/1465), [#1737](https://github.com/WhiskeySockets/Baileys/issues/1737), [#1718 "@lid remoteJid not returning real WhatsApp number"](https://github.com/WhiskeySockets/Baileys/issues/1718).
- **Baileys v7 is LID-first:**
  - New Signal sessions are created in LID format and existing ones are migrated.
  - `onWhatsApp()` and USync can look up a LID from a phone number, but not the reverse.
  - `getPNForLID` works only for pairs already cached from inbound traffic.
  - Source: [Baileys v7 migration guide](https://baileys.wiki/migration/v7).
- **Ban reports after the upgrade:** users reported bans after upgrading to Baileys 7.0 and tied them to LID. These are anecdotes, with no confirmed cause — [Baileys #1869](https://github.com/WhiskeySockets/Baileys/issues/1869).
- **Evolution's LID fixes over time:**
  - v2.3.5 (2025-10-15): converts LIDs to phone numbers in group participants.
  - v2.3.6 (2025-10-21): PN/LID caching so the correct number is sent.
  - v2.3.7 (2025-12-05): LID routing for Typebot and Chatwoot, and instances that stopped receiving after reconnection.
  - 2.4.0-rc1 and rc2 (May 2026): LID-to-phone mapping, and `onWhatsApp` no longer rejecting `@lid`.
  - Source: [releases](https://github.com/evolution-foundation/evolution-api/releases).
- **WAHA:**
  - 2026.7.1 exposes `me.lid`.
  - 2026.8.1 fills phone numbers from the LID store, and the Lids API resolves unknown `@lid` through a server query.
  - 2026.10.1 fixes missing `@lid`→phone mappings.
  - 2026.11.1 adds `@lid` to the contacts endpoint.
  - Source: [release feed](https://github.com/devlikeapro/waha/releases.atom).
- **whatsapp-web.js:** v1.34.7 (2026-04-24) fixed LID handling in `getContact` and `getChatModel` — [release feed](https://github.com/pedroslopez/whatsapp-web.js/releases.atom).
- **WPPConnect:**
  - wa-js 4.8.0 and 4.8.2 (Nov 2026) tolerate a removed or nullable LID getter.
  - The nightly looks up LID chats by phone.
  - Server v2.10.109 skips phone lookup for LID recipients.
  - Source: [wa-js feed](https://github.com/wppconnect-team/wa-js/releases.atom), [server feed](https://github.com/wppconnect-team/wppconnect-server/releases.atom).

**Evolution API "connected but deaf" (Baileys `<status>` stanza), Nov 2026**
- **What happened:**
  - Issue opened 2026-11-04. The instance reports `open` and can send, but inbound messages and webhooks stop.
  - Root cause: Baileys #2858. WhatsApp's `<status>` stanzas were never acknowledged, so the server closed the stream about every 50 minutes and held new messages.
  - Users reported silent periods of about 5, 14, 17 and 21 hours. A new QR scan helped for only 1.5 to 2.5 hours.
  - Many users ran community patches (a custom Docker image or patch-package).
- **How it was fixed:** v2.3.8 shipped 2026-11-23. A maintainer confirmed it and closed the issue as completed on 2026-12-06 ("Fixed in v2.3.8").
- Sources: [Evolution #2778](https://github.com/evolution-foundation/evolution-api/issues/2778), [releases](https://github.com/evolution-foundation/evolution-api/releases).
- **Same symptom in Evolution Go:** a contact's media Status triggers `stream:error` and the instance drops again in a cycle of about 50 minutes — [Evolution Go #211](https://github.com/evolution-foundation/evolution-go/issues/211).

**whatsmeow "Client outdated (405)", Nov 2026**
- **What happened:** an Evolution Go PR reports that the v0.7.2 client version began failing around 2026-11-02. The fix is a whatsmeow bump (to a 2026-11-02 revision, requiring Go 1.26). Two PRs propose it, and their merge status is unconfirmed — [PR #226](https://github.com/evolution-foundation/evolution-go/pull/226), [PR #233](https://github.com/evolution-foundation/evolution-go/pull/233).
- **wuzapi:** its README warns that protocol changes can break connections and need library updates — [wuzapi](https://github.com/asternic/wuzapi).

**whatsapp-web.js internal rename, July → Nov 2026**
- **What broke:** from a July 2026 WhatsApp Web build, the message-key id moved from `_serialized` to `$1`.
  - This broke message IDs, `downloadMedia()`, ack tracking and quoted messages.
  - `sendMessage` could return `undefined` even when the message was delivered.
  - Sources: [PR #201832](https://github.com/wwebjs/whatsapp-web.js/pull/201832), [PR #201847](https://github.com/wwebjs/whatsapp-web.js/pull/201847), [PR #201901](https://github.com/wwebjs/whatsapp-web.js/pull/201901).
- **When the fix arrived:** the fallback fix reportedly landed on the main branch around 2026-09-26. The first npm release with "fallback for WhatsApp id._serialized renamed to id.$1" was v1.34.8 on 2026-11-12. Before that, the last release was v1.34.7 on 2026-04-24 — [release feed](https://github.com/pedroslopez/whatsapp-web.js/releases.atom).
- **Earlier 2026 adaptations:**
  - v1.34.4 (01-05): auth timeout fix.
  - v1.34.5 and v1.34.6 (01-30): Channels module change, and `sendSeen` → `markSeen`.
  - Source: [release feed](https://github.com/pedroslopez/whatsapp-web.js/releases.atom).

**WAHA stability fixes in 2026**
- 2026.7.1: a GOWS session silently stopped sending webhooks after a stream error.
- 2026.8.1: NOWEB detects the WhatsApp Web version automatically at start.
- 2026.11.1: GOWS session stuck in STARTING, and NOWEB group messages stuck at PENDING.
- Source: [release feed](https://github.com/devlikeapro/waha/releases.atom).

**Baileys maintenance gap**
- v7.0.0-rc14 is dated 29 July (year not shown, most likely 2026). The final v7.0.0 arrived 2026-12-01.
- An August sunset plan was later reversed, and a December "Baileys Advent" brought near-daily releases.
- Sources: [releases](https://github.com/WhiskeySockets/Baileys/releases), [status](https://baileys.wiki/status).

**Usernames (2026)**
- **What changes:** with usernames, people can message businesses without exposing a phone number. On the official Cloud API, the Business-Scoped User ID (BSUID) is the replacement identifier. A user who adopts a username has the number left out of webhooks, but businesses that already hold the number can still message it — [Meta: Business-scoped user IDs](https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids/).
- **Rollout dates conflict across sources:** beta from 2026-04-08, general availability on 2026-06-29, or a first wave on 2026-07-07 — [FIDUS FLO](https://fidusflo.com/news/whatsapp-usernames-bsuid-june-2026), [Woztell](https://woztell.com/whatsapp-api-2026-updates-pacing-limits-usernames/).
- **Unofficial projects:** among their release notes, only the wa-js nightly mentions usernames (validation of non-string usernames). Baileys' feed does not mention usernames — [wa-js feed](https://github.com/wppconnect-team/wa-js/releases.atom), [Baileys feed](https://github.com/WhiskeySockets/Baileys/releases.atom).

**Forced logouts**
- **14-day rule:** linked devices are logged out if the primary phone is unused for more than 14 days. A separate 30-day inactivity limit applies to the linked device itself — [WhatsApp Business FAQ on linked devices](https://faq.whatsapp.com/647349420360876), [Engadget](https://www.engadget.com/whatsapp-now-lets-you-use-your-account-on-multiple-phones-163158921.html), [Blueticks](https://blueticks.co/blog/whatsapp-web-keeps-logging-out-linked-device).
- **Logout loops:** these are reported in Evolution issues, for example "Loop connectando, connectado, desconectado" — [Evolution #765](https://github.com/EvolutionAPI/evolution-api/issues/765).

**Ban waves**
- **Claims:**
  - Brazilian blogs say that since January 2026 Meta blocks Baileys- and Evolution-type connections more strictly, with permanent bans instead of warnings.
  - A "40–60% suspended in Q1 2026" figure circulates with no identifiable source.
  - One article admits that Meta publishes no ban rate.
  - Sources: [Tecnois](https://tecnois.com.br/whatsapp-nao-oficial-evolution-api-banimento-2026/), [Automação Hoje](https://automacaohoje.com/guias/evolution-api-banimento-como-evitar/), [NexusAI](https://nexusai.com.br/whatsapp-nao-oficial-banimento-2026/), [Cubo Suite](https://www.cubosuite.com.br/blog/baileys-whatsapp-como-funciona-por-que-esta-sendo-bloqueado-e-o-que-usar).
  - Most of these sources sell official-API or managed alternatives.

### Inferences
- **The two engine families fail differently:**
  - Socket-based libraries (Baileys, whatsmeow) break on protocol-level changes: unacknowledged stanzas, client-version checks (405), LID.
  - Browser-based libraries (whatsapp-web.js, WPPConnect, WAHA WEBJS/WPP) break when WhatsApp Web renames its internal JavaScript.
  - Neither family is immune. Downtime depends on how fast the project ships and how fast the developer upgrades.
- **Observed fix times in 2026:**

  | Breakage | Project | Time to fix |
  |---|---|---|
  | "Connected but deaf" | Evolution | ~19 days from issue to stable release. Community patches within days |
  | `$1` rename | whatsapp-web.js | ~2.5 months to a main-branch fix, ~4 months to an npm release |
  | Various | WAHA, WPPConnect | Monthly or near-daily releases suggest fixes within days to weeks. Measured only by release cadence |

- **"Connected" does not mean "working".** Monitoring that only checks the connection status would have missed the Nov 2026 Evolution bug. An end-to-end check is needed, such as "did we receive anything in the last N hours?".
- **Practical impact of LIDs for a barbershop:** customers' replies ("SIM", "confirmo") may arrive as `@lid` without a phone number. The integration must resolve LID to phone (through the Evolution LID cache, the WAHA Lids API or similar) to match the reply to the right appointment. Sending to numbers the business already has keeps working, according to Meta's statement for the official API. Unofficial libraries follow the same identifier model, but this was not verified for usernames.

### Gaps
- When WhatsApp started sending the unacknowledged `<status>` stanzas (before 2026-11-04) is unknown, so the full exposure window of the "deaf" bug is unknown.
- Whether the Evolution Go 405 fix was merged and released, and whether wuzapi needed the same whatsmeow bump, is unconfirmed.
- No primary source (Meta) quantifies 2025–2026 ban waves. All numbers seen are unverifiable.
- How usernames show up in unofficial libraries (beyond LID) has no evidence.

## 3. Hosting: where it can run 24/7, recommended specs, current BRL prices, IP claims and managed offers in Brazil

### Takeaway
A QR-linked WhatsApp session is a long-lived outbound socket (plus a browser for some engines). It needs an always-on process: a VPS, or a container on a platform that keeps it running (Railway, Render background worker, Fly.io).

Vercel Functions and Supabase Edge Functions cannot hold it. Vercel's new WebSocket support (beta since June 2026) still closes connections at 300–800 s. Supabase caps functions at 150–400 s of wall-clock time.

A 1–2 vCPU / 2 GB VPS is plenty for one number at about 8,000 messages/month (~270/day). In Brazil that costs roughly R$ 16–43/month on promotional 24-month terms, rising at renewal (for example Hostinger KVM 2: R$ 42.99 → R$ 77.99). International options run about R$ 23–69/month.

Managed "Evolution/WAHA already installed" offers in Brazil cost about R$ 60–110/month. Claims that datacenter IPs cause bans come from proxy sellers and are unproven.

### Cited Findings

**Exchange rates used**
- **USD/BRL:** R$ 5.7733 at the 2026-12-14 close — [Reconecta News](https://reconectanews.com.br/dolar-hoje-cotacao-alta-cenario-fiscal/); R$ 5.77 — [TMC](https://tmc.com.br/economia/dolar-hoje-cotacao-14-12-2026/).
- **EUR/BRL:** R$ 6.1981 at the 2026-12-14 close — [Jovem Pan](https://jovempan.com.br/economia/euro-fecha-14-12-2026).

**Serverless cannot hold the session**
- **Vercel:** WebSocket support for Functions has been in public beta since 2026-06-22.
  - "Every WebSocket connection on Vercel closes when the function reaches its maximum duration".
  - Default duration is 300 s. The maximum is 300 s on Hobby and 800 s on Pro and Enterprise.
  - Sources: [Vercel WebSockets docs](https://vercel.com/docs/functions/websockets), [Vercel duration docs](https://vercel.com/docs/functions/configuring-functions/duration), [Vercel realtime guide](https://vercel.com/docs/solutions/realtime), [Vercel KB](https://vercel.com/kb/guide/do-vercel-serverless-functions-support-websocket-connections).
- **Supabase Edge Functions:**
  - Wall-clock limit of 150 s on Free and 400 s on Pro and above. A separate 150 s request idle timeout. 2 s of CPU per worker.
  - Workers can be retired early when idle, and the wall-clock limit also applies to WebSocket connections.
  - Sources: [Supabase limits](https://supabase.com/docs/guides/functions/limits), [worker timeouts and WebSocket drops](https://supabase.com/docs/guides/troubleshooting/edge-functions-worker-timeouts-and-websocket-drops), [shutdown reasons](https://supabase.com/docs/guides/troubleshooting/edge-function-shutdown-reasons-explained).

**Platforms that can run it 24/7**

| Platform | Pricing found | BRL equivalent | Notes | Sources |
|---|---|---|---|---|
| Railway | Hobby $5/month, including $5 of usage. RAM $10 per GB-month (VM rate $50 per GB-month) | R$ 28.85 for the base, R$ 57.70 per GB of RAM a month | WAHA one-click template exists | [Railway plans](https://docs.railway.com/pricing/plans), [Railway pricing](https://railway.com/pricing), [WAHA template](https://railway.com/deploy/waha-api) |
| Render | No free plan for background workers. Cheapest worker ≈ $7/month (third-party figure) | ≈ R$ 40.39 | Workers run continuously. Free web services spin down after 15 min idle, so they are unsuitable | [Render FAQ](https://render.com/docs/faq), [Render: sleep and cold starts](https://render.com/articles/do-render-apps-sleep-or-have-cold-starts), [Render pricing](https://render.com/pricing) |
| Fly.io | 2026 pricing update: shared-cpu-1x 256 MB $2.19/month. Extra RAM $6 per GB-month. shared-cpu-4x 1 GB $8.78/month (another Fly page says $7.78) | R$ 12.64 / R$ 34.62 per GB / R$ 50.66 (or R$ 44.89) | Volumes billed on provisioned capacity (rate not found). No proxy idle timeout for WebSockets | [Fly 2026 pricing update](https://fly.io/pricing-update/), [Fly pricing docs](https://fly.io/docs/about/pricing/), [Fly: WebSockets and workers](https://fly.io/learn/websockets-workers-cron/) |

**Specs and resource needs**
- **WAHA WEBJS:** about 400 MB RAM and about 30% CPU for one account (i7-10510U benchmark) — [WAHA FAQ](https://waha.devlike.pro/docs/overview/faq).
- **WAHA NOWEB and GOWS:** about 0.1 CPU and 200 MB per session (community copy of the docs) — [glama mirror](https://glama.ai/mcp/servers/@dudu1111685/waha-mcp/blob/8aad3dd276786ade2624e410cea8fb561eb4af5b/docs/01-overview.md), [WAHA scaling](https://dev.to/waha/waha-scaling-how-to-handle-500-whatsapp-sessions-3fie).
- **Evolution entry plans:**
  - Megadedicados sells a 2 GB plan with Evolution, PostgreSQL and HTTPS pre-installed — [Megadedicados](https://megadedicados.com.br/apps/evolution-api/).
  - Evolution's own HostGator guide lists 1 vCPU / 2 GB DDR5 / 50 GB NVMe as good for "até 20 instâncias" — [Evolution docs: HostGator](https://docs.evolutionfoundation.com.br/infraestrutura/hostgator-evolution-api).
  - A Hostinger KVM 2 is "enough for 3–5 instances" (USD 7–15/month) — [Striq Tech](https://striqtech.com/en/blog/evolution-api-whatsapp-self-hosted).
- **wuzapi:** described as much lighter than browser- or emulator-based tools. It defaults to SQLite — [wuzapi](https://github.com/asternic/wuzapi).

**Brazilian VPS prices (BRL)**
- **Hostinger:**
  - KVM 2: R$ 42.99/month on a 24-month promotional term, renewing at R$ 77.99/month.
  - The optional daily backup costs R$ 32.99/month on KVM 2 and R$ 16.99/month on KVM 1.
  - KVM 1: R$ 27.99–29.99/month on 24 months (R$ 719.76 paid upfront), renewing at R$ 59.99/month. Specs: 1 vCPU, 4 GB RAM, 50 GB NVMe.
  - The price dates cited are 2026-10-29 and 2026-11-28. Whether a São Paulo datacenter is offered is conflicting between sources.
  - In USD, KVM 2 is $8.79–8.99 at entry and $14.99 at renewal.
  - Sources: [Agência Miranda](https://agenciamktmiranda.com.br/blog/hostinger-vps), [DEV: 4-year cost](https://dev.to/sinalaberto/custo-de-4-anos-dos-vps-kvm-1-2-e-4-da-hostinger-a-conta-em-python-14ln), [DEV: R$ 29.99 vs R$ 59.99](https://dev.to/sinalaberto/r-2999-na-vitrine-r-5999-na-renovacao-a-conta-do-vps-da-hostinger-1bnd), [HostAdvice BR](https://br.hostadvice.com/hosting-company/hostinger-reviews/vps-pricing/), [HostingPickers](https://hostingpickers.com/blog/hostinger-vps-plans).
- **Locaweb:**
  - Official page: VPS 1 GB Linux (2 vCPU) R$ 15.90, 2 GB R$ 21.90, 4 GB R$ 32.90 and 8 GB R$ 63.90 per month, monthly equivalent on a 24-month contract.
  - Locaweb's own article (October 2026 values) says 1 GB renews at R$ 23.92 and that plans include SSD, unlimited transfer, one free snapshot and a static IP.
  - Comparison sites say the entry plan has only 512 MB / 20 GB (a conflict).
  - Sources: [Locaweb VPS](https://www.locaweb.com.br/servidor-vps/), [Locaweb blog](https://www.locaweb.com.br/blog/temas/codigo-aberto/o-que-e-servidor-vps-providers/), [Tudo sobre Hospedagem](https://tudosobrehospedagemdesites.com.br/melhor-vps/).
- **Magalu Cloud:**
  - BV1-1-10 (1 vCPU, 1 GB, 10 GB NVMe): R$ 0.0479/hour, R$ 34.99/month on a 730-hour basis, Sudeste (SE1) region — [Magalu prices](https://magalu.cloud/precos/virtual-machines/), [Magalu docs](https://docs.magalu.cloud/docs/computing/virtual-machine/instance-types-and-pricing/pricing).
  - An aggregator gives the Balanced Value line at R$ 34.99–569.99 (as of 2026-11-25) — [Lumvard](https://lumvard.com/providers/magalu-cloud/).
- **HostGator Brazil:** VPS NVMe 2 (1 vCPU, 2 GB, 50 GB) with Evolution API pre-installed, R$ 19.99/month — [Evolution docs: HostGator](https://docs.evolutionfoundation.com.br/infraestrutura/hostgator-evolution-api).

**International VPS prices**
- **Hetzner** (2026 price rises):
  - Prices rose twice in 2026 (1 April and 15 June).
  - CX23 (2 vCPU, 4 GB, 40 GB) went €2.99 → €3.99 → €5.49. CAX11 went €3.29 → €4.49 → €5.99.
  - A primary IPv4 address adds €0.50/month. Totals: CX23 ≈ €5.99 (R$ 37.13), CAX11 ≈ €6.49 (R$ 40.23), net of VAT.
  - Whether these are still orderable is conflicting between sources.
  - Sources: [CloudTally](https://cloudtally.eu/blog/hetzner-april-2026-price-increase), [Northflank](https://northflank.com/blog/hetzner-cloud-server-price-increases), [Sideship](https://sideship.moritarot.com/blogs/hetzner-price-rise-2026), [Bitdoze](https://www.bitdoze.com/hetzner-cloud-cost-optimized-plans/).
- **Contabo** Cloud VPS 10 (3–4 vCPU, 8 GB, 75 GB NVMe):
  - $4.95/month (≈ R$ 28.56), or €4.50 (≈ R$ 27.89), or $3.96 on a 12-month term (≈ R$ 22.85).
  - Region lists found do not include Brazil.
  - Sources: [cheapvps.store](https://cheapvps.store/en/plans/contabo-cloud-vps-10), [HostAdvice](https://hostadvice.com/hosting-company/contabo-reviews/contabo-vps-hosting-review/), [Experte](https://www.experte.com/server/contabo).
- **DigitalOcean:**
  - From $4/month for 512 MiB (≈ R$ 23.08). The 2 GiB Basic is $12/month (≈ R$ 69.24, third-party figure).
  - Billing has been per second since 2026-01-01, with the monthly price as a cap.
  - Sources: [DO droplet pricing](https://www.digitalocean.com/pricing/droplets), [Activepieces](https://www.activepieces.com/blog/digitalocean-pricing-plans-and-real-costs-in-2026.md), [DO blog](https://www.digitalocean.com/blog/dropletplans-persecbilling-byoip-natgateway).
- **Oracle Cloud Always Free:**
  - The Arm A1 allowance was cut to 2 OCPU / 12 GB in 2026 (June or 18 August, depending on the source).
  - Idle reclamation applies when 95th-percentile CPU and network (and memory on A1) stay under 20% over 7 days.
  - Accounts idle 30+ days may be treated as abandoned. Users report sudden account bans.
  - Sources: [Epifive](https://www.epifive.com/blog/oracle-cloud-always-free-tier-what-you-get), [Hanoo](https://hanoo.io/blog/free-vps-hosting-oracle-always-free), [StartupCredits](https://startupcredits.fyi/blog/oracle-cloud-free-tier/).

**Datacenter vs residential IPs and ban risk**
- **For:** proxy sellers claim WhatsApp distinguishes datacenter IPs (AWS, Google Cloud, Azure, DigitalOcean, Hetzner, Oracle are labelled "non-residential") from residential ones. They recommend one fixed Brazilian residential IP per session — [Proxy Brasil](https://www.proxybrasil.com/blog/proxy-para-whatsapp-apis), [Primeira Hora](https://primeirahora.com.br/8-melhores-proxies-para-apis-nao-oficiais-do-whatsapp-em-2026/).
- **Against:** other sellers say bans come from account behavior (mass sending, unofficial app), and that a proxy neither prevents nor undoes a ban — [Allan Proxys](https://allanproxys.com/blog/whatsapp-banido-o-que-fazer), [ProxyADS](https://proxyads.com/blog/proxy-para-whatsapp/).
- **No independent evidence was found** (no Meta document, no study).
- **Proxy support in the projects:** Evolution (SOCKS, v2.3.2), WAHA (SOCKS5 and proxy health checks, 2026.11.1) and wuzapi (per-user proxy) all support proxies — [Evolution releases](https://github.com/evolution-foundation/evolution-api/releases), [WAHA feed](https://github.com/devlikeapro/waha/releases.atom), [wuzapi](https://github.com/asternic/wuzapi).

**Managed / "hosted Evolution or WAHA" offers sold in Brazil** (prices as advertised. Dates vary, so confirm with each seller.)

| Offer | Price | BRL | Notes | Source |
|---|---|---|---|---|
| Megadedicados Evolution VPS | R$ 69.90/month (2 GB, Evolution + PostgreSQL + HTTPS installed). R$ 99.90 (4 GB) | same | — | [Megadedicados](https://megadedicados.com.br/apps/evolution-api/) |
| Masterdaweb Evolution API VPS | from R$ 59.90/month. 4 GB R$ 89.90 | same | — | [Masterdaweb](https://masterdaweb.com/en/marketplace/evolution-api) |
| Masterdaweb WAHA VPS | from R$ 59.90/month | same | Server in Belo Horizonte | [Masterdaweb WAHA](https://masterdaweb.com/es/marketplace/waha) |
| YouSecure | São Paulo VPS with one-click Evolution deploy, R$ 69 | same | — | [YouSecure](https://yousecure.io/blog/evolution-api-guia-completo-pratico-implementacao) |
| HostGator Brazil | VPS NVMe 2 with Evolution pre-installed, R$ 19.99 | same | — | [Evolution docs](https://docs.evolutionfoundation.com.br/infraestrutura/hostgator-evolution-api) |
| Painel Evo | R$ 90/month, 1 number, unlimited messages. +R$ 40 per extra number | same | Subscription, not a VPS | [Painel Evo](https://painelevo.conversaoautomatica.com.br/) |
| Elest.io managed Evolution API | from $16/month | ≈ R$ 92.32 | — | [Elest.io](https://elest.io/open-source/evolution-api) |
| "Evolution API Cloud" (official hosted) | from about US$ 19/month | ≈ R$ 109.63 | Article from March 2026, may be outdated | [Organizabot](https://blog.organizabot.com/2026/03/evolution-api.html) |
| Wafly | R$ 59.90/month (R$ 39.90 above 10 instances on partner accounts) | same | Managed API positioned as a WAHA alternative, not a WAHA host | [Wafly](https://wafly.com.br/comparativos/alternativa-waha/) |
| Whazap Cloud | R$ 14.90–99/month depending on connections | same | Access to uazapi and WAHA | [Whazap Cloud](https://whazap.cloud/planos) |
| Flaz Cloud | WAHA containers at $0.99–2.99/month | — | Hosting only (international) | [Flaz](https://flaz.id/en/cloud-apps/waha-plus) |

### Inferences
- **Recommended spec for one number:**
  - 1–2 vCPU, 2 GB RAM and 20–50 GB disk covers Evolution API (with PostgreSQL and Redis) or any WAHA engine.
  - 1 GB is enough for wuzapi or WAHA GOWS/NOWEB without a heavy database.
  - Browser engines (whatsapp-web.js, WPPConnect, WAHA WEBJS/WPP) want 2 GB or more.
  - About 270 messages/day is a trivial load for any of them.
- **Cheapest Brazilian choices:**
  - Locaweb 2 GB (R$ 21.90) and HostGator VPS NVMe 2 (R$ 19.99) are the cheapest found. Both are promotional, 24-month-style prices. Locaweb's 2 GB renewal price was not found.
  - Hostinger KVM 2 is the most common in Brazilian tutorials: R$ 42.99 → R$ 77.99 at renewal, plus R$ 32.99 if daily backup is wanted. A 24-month prepayment at the promo price is about R$ 1,031.76 (my calculation: 24 × R$ 42.99).
- **Hosting in Brazil is not technically required.** It helps with latency to the admin panel and with comfort under LGPD.
- **Oracle Always Free is a poor fit.** A single-number socket uses little CPU and network, so it could trip the under-20% idle rule. Users also report sudden account bans. A free server that disappears is worse than a R$ 20 one.
- **On a PaaS, the session data must live on a persistent volume or in a database.** Otherwise every redeploy or restart forces a new QR scan. Costs are similar to a small VPS (about R$ 30–60) but harder to predict, because billing is usage-based.
- **IP type:** the sources do not support paying for residential proxies at about 270 messages/day to known customers. Behavior (opt-in, low volume, no spam) is the controllable factor. This is a judgment from weak evidence.

### Gaps
- Official pricing pages of Hostinger, Hetzner and Contabo could not be fetched from this session (blocked). Their prices come from late-2026 third-party extracts and should be confirmed at checkout.
- Not found:
  - Magalu Cloud's 2 GB price;
  - Locaweb's 2 GB renewal price;
  - Render's disk and Postgres prices;
  - Fly.io's per-GB volume price;
  - whether Hostinger and Contabo offer São Paulo;
  - Hostinger KVM 2 specs.
- IOF on foreign card charges (international providers) was not researched.

## 4. Operations: what keeps it running, developer hours, common failure modes and security risk

### Takeaway
Self-hosting means somebody must:
- keep the container and its database alive (auto-restart, persistent volumes, backups);
- apply releases quickly, both for WhatsApp changes and for security fixes;
- watch for silent failures;
- re-link the number by QR when WhatsApp logs it out, which needs the owner's phone in hand;
- protect an API key that is effectively the key to every business chat.

Seller-written Brazilian estimates range from 1–2 hours/month (calm months: updates, backup, security) to 8–15 hours/month (agencies, including debugging). Incident months like Nov 2026 cost more.

The 2026 record includes:
- a medium-severity authentication bypass in Evolution's `/metrics` (CVE-2026-91997);
- six Baileys advisories plus a critical one;
- a Node.js RCE patched in WAHA.

These show why updates cannot be skipped.

### Cited Findings

**Routine tasks named by the projects**
- **Keep deployments repeatable:** pin the image tag, use a private random `SECRET_KEY` and preserve named volumes — [WPPConnect Server](https://github.com/wppconnect-team/wppconnect-server).
- **Evolution 2.4 upgrades need extra steps:** a database migration (`db:deploy`) and license activation — [Evolution releases](https://github.com/evolution-foundation/evolution-api/releases).
- **Monitoring hooks available:**
  - Evolution added a Prometheus `/metrics` endpoint in v2.3.3 — [Evolution releases](https://github.com/evolution-foundation/evolution-api/releases).
  - WPPConnect exposes `/healthz` — [WPPConnect Server](https://github.com/wppconnect-team/wppconnect-server).
  - wuzapi signs webhooks with HMAC-SHA256 — [wuzapi](https://github.com/asternic/wuzapi).
  - WAHA added scoped session keys and redacts `x-api-key` from websocket logs (2026.7.1 and 2026.10.1) — [WAHA feed](https://github.com/devlikeapro/waha/releases.atom).
- **Pairing without a QR code:** Baileys 7.2.2 added resumable phone-code pairing — [Baileys releases](https://github.com/WhiskeySockets/Baileys/releases).

**Security record in 2026**
- **CVE-2026-91997 (Evolution API):**
  - Versions through 2.3.7 let anyone reach `/metrics` without authentication. The IP-allowlist check fails open.
  - It exposes the server version, database client, configured server URL and WhatsApp instance details.
  - Severity: CVSS 5.3, or 6.9 under CVSS v4.
  - Recommended mitigation: keep the service behind authenticated ingress.
  - The publication date conflicts: NVD and vendors say 2026-09-15, one blog says 2026-11-04.
  - One source says 2.4.0 fixes it. That is unconfirmed, and 2.4.0 is still a release candidate.
  - Sources: [OSV](https://osv.dev/vulnerability/CVE-2026-91997), [Strix](https://www.strix.ai/cve/CVE-2026-91997), [OpenCVE](https://app.opencve.io/cve/CVE-2026-91997), [SentinelOne](https://www.sentinelone.com/vulnerability-database/cve-2026-91997/).
- **Evolution, 2025:** v2.3.3 (September 2025) fixed a critical path traversal in `/assets` — [Evolution releases](https://github.com/evolution-foundation/evolution-api/releases).
- **Baileys:**
  - 7.0.2 fixed six advisories: certificate verification, retry receipts, media and malformed-stanza crashes, media host and MAC checks, link-preview SSRF, and auth file paths.
  - 7.1.1–7.2.1 have a critical vulnerability fixed in 7.2.2.
  - Sources: [Baileys releases](https://github.com/WhiskeySockets/Baileys/releases), [Baileys README](https://github.com/WhiskeySockets/Baileys).
  - A seller blog also cites a "CVE-2026-48063" against Baileys. Unverified — [Wafly](https://wafly.com.br/comparativos/preco-evolution-api/).
- **WAHA 2026.10.1:** updated Node.js for a Brotli decoder RCE and patched CVEs in `file-type`, `shell-quote` and `sharp` — [WAHA feed](https://github.com/devlikeapro/waha/releases.atom).
- **Data shared with third parties:**
  - Evolution's license activation sends the Evolution version and the server IP to the foundation — [Licensing docs](https://docs.evolutionfoundation.com.br/licensing).
  - Evolution Go has telemetry on — [Evolution Go](https://github.com/evolution-foundation/evolution-go).
- **What a linked device can see:** a linked device can read the account's messages. Consumer guidance tells users to check linked devices for exactly this reason — [Gulf News](https://gulfnews.com/lifestyle/your-whatsapp-could-still-be-linked-to-a-device-you-dont-use-or-dont-own-heres-how-to-check-1.500694345). Evolution 2.4.0-rc1 adds a `messaging-history.set` event for synced history — [Evolution releases](https://github.com/evolution-foundation/evolution-api/releases).

**Common failure modes seen in 2025–2026** (details in section 2)
1. **Session "open" but not receiving**, for hours — [Evolution #2778](https://github.com/evolution-foundation/evolution-api/issues/2778).
2. **Connect / disconnect loops** — [Evolution #765](https://github.com/EvolutionAPI/evolution-api/issues/765).
3. **Client version rejected (405)** after a WhatsApp update — [Evolution Go PR #226](https://github.com/evolution-foundation/evolution-go/pull/226).
4. **WhatsApp Web internal renames** breaking browser libraries — [whatsapp-web.js PR #201832](https://github.com/wwebjs/whatsapp-web.js/pull/201832).
5. **LID contacts without phone numbers** — [Baileys #1718](https://github.com/WhiskeySockets/Baileys/issues/1718).
6. **Logout after 14 days of phone inactivity** — [WhatsApp Business FAQ](https://faq.whatsapp.com/647349420360876).
7. **Bans.** Anecdotal — [Baileys #1869](https://github.com/WhiskeySockets/Baileys/issues/1869).
8. **License-server dependency** (Evolution 2.4+ and Evolution Go): HTTP 503 until activated, plus heartbeats — [Evolution releases](https://github.com/evolution-foundation/evolution-api/releases), [Evolution Go](https://github.com/evolution-foundation/evolution-go).

**Developer hours and costs** (mostly from sellers of managed alternatives, so possibly inflated)
- Rough figures in Brazilian 2026 articles:
  - 8–15 hours/month of "manutenção, updates, debug e onboarding de cliente" at R$ 50/hour, or R$ 400–750 (agency context).
  - Rule of thumb: above 3–4 hours/month of someone costing R$ 80/hour, "free" costs as much as a paid API.
  - 1–2 hours/month for backup, security and VPS updates.
  - Initial setup of R$ 500–2,000+, or 4–8 technical hours.
  - R$ 700–1,500/month at scale.
  - Suggested method: sum the last quarter's hours × hourly rate ÷ 3.
  - The search extracts did not attribute each figure to one article, so these are cited as a cluster: [Wafly: Evolution é grátis?](https://wafly.com.br/comparativos/preco-evolution-api/), [Wafly: Evolution gerenciada](https://wafly.com.br/comparativos/evolution-api-gerenciada/), [Cubo Suite: custo real](https://blog.cubosuite.com.br/evolution-api-preco-custo-real), [Organizabot](https://blog.organizabot.com/2026/03/evolution-api.html), [Wafly: Z-API vs Evolution](https://wafly.com.br/comparativos/z-api-vs-evolution-api/).
- **No solid measured data** on hours per month was found — [search summary of the same sources](https://wafly.com.br/comparativos/preco-evolution-api/).

### Inferences
- **Minimum hardening checklist** for the developer:
  1. Docker with `restart: unless-stopped` (or systemd) and persistent volumes for session files and the database.
  2. HTTPS reverse proxy (Caddy or Nginx with Let's Encrypt), with the firewall open only on 443 (and SSH restricted).
  3. A long random global API key, and webhook signatures where available.
  4. Manager, `/metrics` and Swagger not exposed to the internet.
  5. A nightly database and session backup copied off the server.
  6. Pinned image versions, with updates within days of security releases.
  7. An external uptime and "message heartbeat" alert: send a test message to a control number daily and alert if no inbound or outbound activity for N hours.
  8. Unattended OS security updates.
- **Who must be available when the number is logged out:** re-linking needs the owner's phone, by QR or pairing code. The 14-day rule means the owner's phone must stay in regular use.
- **Realistic effort for one number:**
  - About 1–2 hours/month in calm months.
  - About 4–8 hours in incident months (diagnosis, upgrade, re-link, checking that reminders went out). In 2026 such events came roughly every few months per project.
  - Average about 2–3 hours/month, so R$ 100–300/month at R$ 50–100/hour.
  - One-off setup and integration of R$ 500–2,000.
- **The security exposure is high:**
  - Whoever holds the API key, or breaks into the server, can read every customer conversation and send messages as the barbershop.
  - A leak would involve customers' personal data under LGPD.
  - Self-hosting puts that responsibility on the owner and the developer. Managed gateways carry the same risk on their side, plus vendor trust.
- **Silent failures are the main business risk:** reminders and billing notices not going out while everything "looks connected". Monitoring is therefore not optional.

### Gaps
- No independent survey or time-tracking data on maintenance hours. All figures come from sellers of competing services.
- The LGPD obligations specific to self-hosting chat data were not researched (outside this scope).
- Whether Evolution v2.3.8 patches CVE-2026-91997 is unconfirmed.

## 5. Total monthly cost for one number (about 8,000 messages/month, ~270/day) vs paid Brazilian gateways

### Takeaway
All the open-source software is free today. WAHA Plus has been folded into the free image since June 2026, and Evolution's 2.4 license is free. QR-linked connections pay no per-message fee to Meta, so 8,000 messages cost the same as 800.

The real monthly cost is the server plus developer time:
- **Server:** R$ 20–80/month (Brazilian promo VPS up to Hostinger KVM 2 with backup), or about R$ 60–110/month for a managed "Evolution/WAHA pre-installed" offer.
- **Developer:** R$ 100–300/month averaged.
- **Total:** roughly R$ 120–400/month, plus R$ 500–2,000 setup.

Paid Brazilian QR gateways cost R$ 19.90–99.99 per number per month, and the vendor handles the socket and updates. For a single number with a non-technical owner, self-hosting is cheaper only if the developer's upkeep time is nearly free.

### Cited Findings
- **No per-message fees on QR connections:**
  - Z-API charges a fixed fee per connected instance, "sem cobrança por mensagem" — [Z-API blog](https://z-api.io/blog/cobranca-por-mensagem-no-whatsapp-como-se-preparar-para-outubro-de-2026/), [Cubo Suite: Z-API preço](https://www.cubosuite.com.br/blog/z-api-preco-planos).
  - Meta's per-message charges introduced in October 2026 apply to the official API, not to the WhatsApp app or QR connections. One source cites R$ 0.035 for utility and service messages in Brazil — [Opa! Suite](https://www.opasuite.com.br/blog/cobranca-mensagens-servico-whatsapp-2026), [Z-API blog](https://z-api.io/blog/cobranca-por-mensagem-no-whatsapp-como-se-preparar-para-outubro-de-2026/).
- **Software cost:**
  - WAHA: R$ 0 since 2026.6.1 — [WAHA 2026.6.1](https://github.com/devlikeapro/waha/releases/tag/2026.6.1). Before that, Plus was about $19/month (≈ R$ 109.63) — [WAHA pricing (search extract)](https://waha.devlike.pro/pricing).
  - Evolution community license: R$ 0 — [Licensing FAQ](https://docs.evolutionfoundation.com.br/licensing/faq).
- **Paid Brazilian QR gateways, for comparison:**
  - Z-API Ultimate: R$ 99.99 per instance/month. Partner plans from R$ 89.99 for 10+ instances. A 2–3 day free trial — [Cubo Suite](https://www.cubosuite.com.br/blog/z-api-preco-planos), [Tudo pra Whats](https://tudoprawhats.com.br/z-api).
  - uazapi: R$ 38/month for 2 devices (R$ 19 per device). Server LITE R$ 138, PRO R$ 195 — [uazapi](https://uazapi.dev/).
  - W-API: LITE from R$ 19.90/month, PRO R$ 29.90 (lowest published plans, September 2026) — [Qual API do WhatsApp](https://qualapi.com.br/).
  - Broader comparison pages — [Wafly: quanto custa](https://wafly.com.br/comparativos/quanto-custa-api-whatsapp/).
- **Developer rates cited in Brazilian articles:** R$ 50/hour and R$ 80/hour — [Wafly](https://wafly.com.br/comparativos/preco-evolution-api/), [Cubo Suite](https://blog.cubosuite.com.br/evolution-api-preco-custo-real).
- **Hosting figures:** see section 3, including the Hostinger KVM 2 price and renewal — [Agência Miranda](https://agenciamktmiranda.com.br/blog/hostinger-vps).

**Scenario table (monthly, BRL, December 2026).** These are my calculations from the figures above, at R$ 5.77/USD and R$ 6.1981/EUR.

| Scenario | Infra + software | Developer upkeep (avg 1–3 h at R$ 50–100) | Estimated total/month | Notes |
|---|---|---|---|---|
| A. Self-host on a Brazilian promo VPS (Locaweb 2 GB R$ 21.90 / HostGator R$ 19.99 / Hostinger KVM 2 R$ 42.99, + optional backup R$ 0–32.99) | R$ 20–76 | R$ 50–300 | ≈ R$ 70–375 | Renewal raises Hostinger to R$ 77.99. 24-month commitment |
| B. Self-host on an international VPS (Contabo ≈ R$ 23–29 / Hetzner CX23 ≈ R$ 37 / DigitalOcean 2 GiB ≈ R$ 69) | R$ 23–69 + IOF | R$ 50–300 | ≈ R$ 75–370 | No Brazilian datacenter. Hetzner raised prices twice in 2026 |
| C. PaaS container (Railway ≈ R$ 29–58 / Render ≈ R$ 40 + DB / Fly ≈ R$ 45–51 + volume) | R$ 29–60+ | R$ 50–300 | ≈ R$ 80–360 | Session needs a persistent volume or DB. Usage-based bills |
| D. Brazilian VPS with Evolution or WAHA pre-installed (Masterdaweb R$ 59.90 / YouSecure R$ 69 / Megadedicados R$ 69.90) | R$ 60–100 | R$ 50–200 (integration and updates still needed) | ≈ R$ 110–300 | Who applies updates and monitors is not clear from the offers |
| E. Hosted Evolution-style service (Painel Evo R$ 90 / Elest.io ≈ R$ 92 / "Evolution Cloud" ≈ R$ 110) | R$ 90–110 | occasional | ≈ R$ 90–150 | Vendor runs the server |
| F. Paid Brazilian QR gateway (W-API R$ 19.90–29.90 / uazapi R$ 19–38 / Z-API R$ 89.99–99.99) | R$ 20–100 | occasional | ≈ R$ 20–150 | Vendor handles the socket and updates. Same ban risk as self-hosting |

One-off costs are not included: setup and integration of about R$ 500–2,000 for scenarios A–D. Integration work with the scheduling system is needed in every scenario.

### Inferences
- **Volume does not drive cost.** For QR-based options, about 8,000 messages/month (~270/day) changes neither price nor hardware. It matters only for ban risk, which is the same for self-hosted and gateway QR connections because both use the same linked-device mechanism.
- **Server alone vs total:**
  - The server alone is cheap: about R$ 20–45/month in Brazil on promo terms.
  - Once even 1–2 developer hours a month are counted, a self-hosted setup costs about the same as or more than a paid gateway at R$ 20–100.
  - Self-hosting only wins if the developer already maintains the barbershop's system on a retainer and can absorb WhatsApp upkeep at little extra cost.
- **For a non-technical owner the deciding factors are:**
  - who notices when reminders silently stop;
  - how fast it gets fixed (2026 examples: hours to about 4 months depending on the project);
  - who holds the keys to all customer chats.
- **If self-hosting is chosen:**
  - Prefer WAHA (GOWS or NOWEB engine; monthly releases; no paid tier) or Evolution API 2.3.x pinned to v2.3.8.
  - Run it on a 2 GB Brazilian VPS with backups and an end-to-end message heartbeat alert.
  - Budget about R$ 150–300/month all-in.
  - Avoid Oracle's free tier and serverless platforms.

### Gaps
- Managed offers do not state whether updates, monitoring and QR re-link support are included. This affects scenario D/E effort.
- Gateway prices come from comparison sites and seller pages dated August–November 2026. Confirm before contracting.
- Developer hourly rates and hours are rough, seller-sourced figures. No independent benchmark was found.
- Renewal prices for Locaweb 2 GB and HostGator R$ 19.99 were not found, so long-term costs for scenario A may be understated.
