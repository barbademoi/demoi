# Paid QR-code ("WhatsApp Web"-style, unofficial) WhatsApp API gateways in Brazil — comparison as of 2026-12-15

Method note: the official provider sites (z-api.io, w-api.app, uazapi.com, megaapi.com.br) could not be fetched directly from this research session (DNS blocked by the session's network allow-list). Every provider fact below comes from search-engine extracts of the providers' own domains (z-api.io, developer.z-api.io, w-api.app, docs.w-api.app, uazapi.dev, docs.uazapi.com, orkesio.com, megaapi.io, apibrasil.io, whapi.cloud) or from third-party pages. Prices should be re-checked on the live pricing page before buying. Use case assumed throughout: one number, about 8,000 messages/month (~270/day), transactional only (confirmations, reminders, monthly billing notices to the business's own opted-in customers), customer replies received into the business's own system.

## 1. Prices, plans and commercial terms (BRL per connected number, trial, limits, extra fees, payment, nota fiscal, cancellation)

### Takeaway
All the Brazilian QR-code gateways charge a flat monthly fee per connected number with unlimited messages (no per-message fee), so for one number the cost ranges from about R$ 20 to R$ 100/month: W-API (R$ 19,90 LITE / R$ 29,90 PRO) and uazapi/Orkesio (R$ 38 for up to 2 devices) are the cheapest. MegaAPI costs R$ 69,90–99,90 and Z-API R$ 99,99; Z-API is the best-known brand but has the worst complaint record. APIBrasil's R$ 12,90 headline hides a R$ 69,90 minimum subscription and a documented 1,000/month limit. Whapi.Cloud is priced in USD (≈ R$ 167–202/month). Free trials run from 1 hour (Orkesio) to 10 days (MegaAPI). Payment methods and nota fiscal issuance are almost never documented publicly.

### Cited Findings

#### Z-API (z-api.io)
- "Ultimate" plan: R$ 99,99/month per instance (one connected number), fixed price, no message limit and no per-send fee. Free trial: 2 days, no credit card. — [Z-API blog, 2026 guide](https://z-api.io/blog/melhores-apis-para-whatsapp-em-2026-guia-definitivo-para-a-escolha-certa/); the independent comparator QualAPI (prices checked September 2026) also lists Z-API at R$ 99,99 (Ultimate, 1 instance, unlimited messages) — [QualAPI](https://qualapi.com.br/)
- A competitor's 2026 comparison quotes Z-API at "R$ 55 to R$ 99"/month. This is probably older or volume pricing, and a Z-API blog post also uses that range. Treat R$ 99,99 as the list price for a single number. — [Zapster 2026 comparison](https://zapsterapi.com/blog/melhores-api-para-whatsapp-2026-comparativo-completo)
- "Partner" conditions apply from 10 instances up (volume price, priority support). This is not relevant for one number. — [Z-API partner page](https://z-api.io/en/become-a-partner)
- "Phoneless" product (connects by token, with no QR code and no phone): R$ 189,99/month, with discounts for multiple instances. — [Z-API Phoneless](https://z-api.io/blog/phoneless/); [Z-API features post](https://z-api.io/blog/botoes-via-api-phoneless-e-status-no-whatsapp-as-novas-funcionalidades-do-z-api/)
- The international "Z-API Omni" product is sold in USD: US$ 29/number/month, 2 free days. An English page shows US$ 19,99/month per channel for an "Omni Plan". This is a different multi-channel product, not the Brazilian instance plan. — [omni.z-api.io](https://omni.z-api.io/en/); [z-api.io/en](https://z-api.io/en)
- Terms of use: the agreement has a minimum duration "if any" set in the adhesion term or commercial proposal. A client who terminates early pays a penalty of 25% of the monthly fees for the remaining term. Termination does not release payment for services already provided. One search extract of the same terms also mentioned 30 days' written notice after the minimum term, but a second extract did not find that clause (unconfirmed). — [Z-API Terms of Use](https://z-api.io/en/terms-of-use)

#### W-API (w-api.app)
- LITE instance: R$ 19,90/month (basic route set: text, image, audio, documents, location, webhooks; no polls). PRO instance: R$ 29,90/month (all routes; PRO is the minimum for buttons and group administration). Packages from 10 PRO instances are quoted on request with progressive discounts. — [W-API site](https://www.w-api.app/); [W-API docs, LITE vs PRO](https://docs.w-api.app/lite-vs-pro/__intro__)
- The official page carried an index age of about 442 days (≈ Sept/Oct 2025), but QualAPI still listed "W-API Lite R$ 19,90" in September 2026. — [QualAPI](https://qualapi.com.br/)
- 7-day free trial, no credit card required (page dated ≈ 2025). Instance packages are "sem fidelidade" (no lock-in). — [W-API site](https://www.w-api.app/)
- A separate domain, w-api.io, advertises R$ 9,90 (basic) and R$ 19,90 (premium) plans with a 3-day trial. Its relationship to w-api.app is unclear (it may be an old or unrelated site). — [w-api.io](https://www.w-api.io/)

#### uazapi, being renamed Orkesio (uazapi.dev / orkesio.com)
- Entry plan R$ 38/month for up to 2 devices (R$ 19/device), with unlimited messages, group management and webhook included. "Servidor LITE" costs R$ 138/month (up to 100 devices) and "Servidor PRO" R$ 195/month (up to 300 devices). — [uazapi.dev](https://uazapi.dev/); same tiers on [Orkesio](https://orkesio.com/); QualAPI lists uazapi from R$ 38 — [QualAPI](https://qualapi.com.br/)
- "The API you know as uazapi is now called Orkesio". Old routes, tokens and inbox keep working during the transition. — [Orkesio, sobre](https://orkesio.com/sobre/); [Orkesio docs](https://docs.orkesio.com/)
- Orkesio advertises a 1-hour free trial. Its "Orkesio Web" interface (in beta) is part of the API plan at no extra cost. — [Orkesio](https://orkesio.com/); [Orkesio Web](https://orkesio.com/orkesio-web/)
- Third parties quote "from R$ 29" for uazapi. This is unverified and likely outdated. — [Zapclaw price comparison](https://zapclaw.app/whatsapp-api-pricing-compared.html); [Wafly comparativos](https://wafly.com.br/comparativos/)

#### MegaAPI (now megaapi.io; docs also at doc.mega-api.app.br)
- "Start" plan: R$ 69,90/month for 1 instance (or R$ 99,90 with 3 instances), 32 basic endpoints, webhook, standard support, unlimited messages. "Business" plan: R$ 99,90/month for 1 instance (or R$ 139,90 with 2), 118 endpoints, groups, priority support. No lock-in ("sem fidelidade"). The page's figures are internally inconsistent in places. — [MegaAPI](https://megaapi.io/); [Endpoints por plano](https://megaapi.io/endpoints?plan=start); QualAPI lists MegaAPI Start at R$ 69,90 — [QualAPI](https://qualapi.com.br/)
- 10-day free trial with no credit card. There is also a "NoCode" product. — [MegaAPI](https://megaapi.io/); [MegaAPI NoCode](https://nocode.megaapi.io/)

#### APIBrasil (apibrasil.io / apigratis.com.br)
- WhatsApp is sold per connection: "Baileys" engine R$ 12,90/connection/month, "WhatsMeow" engine R$ 19,90/connection/month, and an official Meta WABA connection at R$ 39,90/connection/month. The **minimum subscription is R$ 69,90/month**, and the fee is charged whether the number is connected or not. — [APIBrasil pricing](https://www.apibrasil.io/en/pricing); [APIBrasil WhatsApp](https://www.apibrasil.io/en/whatsapp); same figures on [apigratis.com.br/precos](https://www.apigratis.com.br/precos)
- The Baileys plan page in the technical docs lists "Limit: 1,000 per month". It is not stated whether this counts messages or requests, or what happens on overage. — [APIBrasil docs, Baileys plan](https://doc.apibrasil.io/apis/planos/fd253842-bc08-11ef-bacf-000c298680d9.md)

#### Whapi.Cloud (international, USD)
- US$ 35/month per channel (1 connected number) on monthly billing, or US$ 29/month on annual billing. Volume tiers: US$ 30 (6–20 channels) and US$ 25 (21–50). No per-message, per-conversation or per-request fees. The FAQ mentions "special conditions for customers from Brazil" without details. — [Whapi pricing FAQ](https://support.whapi.cloud/help-desk/getting-started/pricing); [whapi.cloud/price](https://whapi.cloud/price)
- Free "Sandbox" with no time limit and no card, capped at 5 active conversations, 150 messages/day and 1,000 API requests/month. — [Whapi](https://whapi.cloud/); [whapi.cloud/price](https://whapi.cloud/price)
- No BRL price and no Pix option were found. Blog posts cite other figures (US$ 49 "Professional", US$ 65 "Pro"), which are likely outdated. — [whapi.cloud/price](https://whapi.cloud/price)
- Exchange rate used: the BCB PTAX on 14/12/2026 was ≈ R$ 5,7686/US$; the commercial dollar closed at R$ 5,7733 that day. On 11/12/2026 the PTAX was R$ 5,7407. — [Agência Brasil, 14/12/2026](https://agenciabrasil.ebc.com.br/economia/noticia/2026-12/dolar-sobe-040-e-fecha-r-577-com-pressao-externa); [Notícias Agrícolas, PTAX](https://www.noticiasagricolas.com.br/cotacoes/mercado-financeiro/cambio-ptax). At R$ 5,7686: US$ 35 ≈ R$ 201,90/month; US$ 29 ≈ R$ 167,29/month (≈ R$ 2.007,47/year paid upfront).

#### Managed or hosted alternatives (Evolution-style and others) with Brazilian presence
- Wafly: R$ 59,90/number/month for up to 10 numbers (R$ 39,90 each from the 11th in partner accounts), or R$ 599/instance/year prepaid. 3-day trial with no card. Payment by Pix or card. Full refund in the first 7 days. It claims to include the server, engine updates and on-call help "quando a sessão cai" (vendor claims). — [Wafly](https://wafly.com.br/); [Wafly vs Z-API](https://wafly.com.br/comparativos/alternativa-z-api/); [Wafly, Evolution gerenciada](https://wafly.com.br/comparativos/evolution-api-gerenciada/)
- Whats Evolution: R$ 29,90/instance/month (management platform; its plugin is free if you use your own Evolution API). Seen only in a search summary; verify. — [Whats Evolution](https://www.whatsevolution.com.br/)
- QualAPI's table (19 unofficial APIs, prices checked September 2026): WAME API R$ 28,99 (Basic, text only); Zapster API R$ 47 (Essential, per instance); ZAP-API R$ 49 (first instance); ChatPro R$ 199 (1 number) **plus per-send credits from R$ 0,04**. International entries: WaSenderAPI (from US$ 6), Green API, Maytapi, Whapi.Cloud, Ultramsg. Open source: Evolution API, WPPConnect, WAHA. — [QualAPI](https://qualapi.com.br/)
- Self-hosted Evolution API: the software is free (Apache 2.0 plus logo/notice conditions). From v2.4.0, each instance must be activated against the Evolution Foundation licensing server (community tiers are free, with no instance or message limits), and this broke automated deployments (GitHub issue #2534). — [Evolution licensing docs](https://docs.evolutionfoundation.com.br/licensing); [GitHub issue #2534](https://github.com/evolution-foundation/evolution-api/issues/2534). VPS cost estimates in 2026 blogs range from about R$ 50 to R$ 300/month, plus maintenance time. — [Cubo Suite, Evolution cost](https://blog.cubosuite.com.br/evolution-api-preco-custo-real); [Hora de Codar](https://horadecodar.com.br/custo-atendimento-ia-whatsapp/); [YouSecure, 1-click VPS R$ 69](https://yousecure.io/blog/evolution-api-guia-completo-pratico-implementacao)

### Inferences
- For one number, the price spread (R$ 20–100) matters less than reliability, support and the cancellation and billing experience. Every option is cheap compared with the cost of losing the business's main WhatsApp number.
- Z-API (Z-API TECNOLOGIA DA INFORMACAO LTDA) and MegaAPI (Script7 Sistemas) are Brazilian legal entities, so they should be able to issue NFS-e; ask before paying. uazapi/Orkesio had no active CNPJ located by Reclame Aqui's detector (Section 4), so nota fiscal issuance is doubtful until confirmed. Whapi.Cloud is foreign, so expect no Brazilian nota fiscal and IOF/spread on international card charges (not verified here).
- uazapi's entry plan covers 2 devices, so the business pays for a second number it may not need. It could serve as a spare or backup number.
- APIBrasil's 1,000/month limit, if it applies to messages, makes its R$ 69,90 Baileys plan unsuitable for about 8,000 messages/month without a custom deal.

### Gaps
- Payment methods were not found for Z-API, W-API, uazapi/Orkesio, MegaAPI or APIBrasil. Only Wafly states "Pix ou cartão". Search snippets mention BRL billing ("faturamento nacional") in a Z-API blog post, but the exact page was not pinned down.
- No provider's public pages stated whether it issues a nota fiscal.
- No annual-plan discounts were found for Z-API, W-API, uazapi or MegaAPI.
- Refund policies were not found except Wafly's (7 days). The Z-API minimum-term and 30-day-notice details depend on the signed adhesion term.
- The current live prices could not be confirmed directly because the official sites were unreachable from this session.

## 2. Features that matter for appointment reminders (text/media/links, buttons and lists, webhooks, reconnection, webhook auth, docs, rate limits and queues)

### Takeaway
All the core providers can send text, media, documents and links. They push incoming messages, delivery/read statuses and connection events to a webhook, which is enough to send reminders and receive replies into the business's own system. Z-API documents the message lifecycle most completely (delivery, then RECEIVED, then READ, a disconnect webhook, an offline queue and configurable delays). uazapi has an async queue and a typing delay. W-API LITE covers reminders, but buttons need PRO. Interactive buttons and lists are **not dependable** on unofficial APIs in 2026, so reminders should be designed text-first ("Responda 1 para confirmar, 2 para remarcar"). None of the core providers documents signed (HMAC) webhooks or IP allow-listing.

### Cited Findings

#### Z-API
- Between messages, Z-API waits a random 1–3 s by default. `delayMessage` raises this to 1–15 s. `delayTyping` shows "Digitando…" for 1–15 s before sending; on the send-link endpoint its default is 0. The docs warn that short intervals and bulk sending raise the risk of blocking or banning. — [Z-API, send text](https://developer.z-api.io/en/message/send-text); [Z-API, send link](https://developer.z-api.io/en/message/send-message-link)
- Offline queue: messages are held when the phone is unstable or offline and sent after reconnection. Up to 1,000 messages are held for a disconnected phone before new ones are rejected. Z-API recommends checking pending messages before reconnecting because "they may no longer make sense". The GET-queue endpoint is marked deprecated. — [Z-API queue intro](https://developer.z-api.io/queue/introduction); [Z-API "Fila (Depreciada)"](https://developer.z-api.io/queue/get-queue)
- Webhooks: a delivery webhook fires when a message is processed (sent or failed), then a message-status webhook fires with RECEIVED and READ. Webhook filters can switch off the disconnection and status callbacks. — [Z-API queue intro](https://developer.z-api.io/queue/introduction); [Z-API webhook filters](https://developer.z-api.io/en/webhooks/update-filters)
- A disconnect webhook fires whenever Z-API detects a loss of communication, whether between the phone and WhatsApp or between the phone and Z-API. There is also a "connected" webhook. — [Z-API, on disconnect](https://developer.z-api.io/webhooks/on-whatsapp-disconnected); [Z-API, on connect](https://developer.z-api.io/webhooks/on-webhook-connected)
- Reconnection: restarting an instance does not require reading the QR code. After an explicit "disconnect", all methods become unavailable and a QR scan is needed. A pairing-code option ("conectar com telefone") avoids scanning the QR. The status endpoint can return "You need to restore the session" and shows whether the phone is online. — [Z-API restart](https://developer.z-api.io/instance/restart); [Z-API disconnect](https://developer.z-api.io/instance/disconnect); [Z-API phone code](https://developer.z-api.io/instance/phone-code); [Z-API status](https://developer.z-api.io/instance/status)
- Interactive messages: endpoints exist for action buttons (link, call, reply), reply-with-buttons, an OTP copy button and polls. — [Z-API action buttons](https://developer.z-api.io/message/send-button-actions); [Z-API reply button](https://developer.z-api.io/message/reply-button); [Z-API OTP button](https://developer.z-api.io/message/send-button-otp); [Z-API poll](https://developer.z-api.io/message/send-poll)
- Z-API's own "Funcionamento dos Botões" page (undated) says button messages "have been suffering instability in recent weeks", that this is not exclusive to Z-API, and that option lists in normal chats work. — [Z-API, button status](https://developer.z-api.io/tips/button-status)
- API security: an optional account "Client-Token" header; once enabled, instances accept only requests that carry it. The instance ID and token must never be shared, and calls should come from a server, never the front end. — [Z-API client token](https://developer.z-api.io/security/client-token); [Z-API ID and token](https://developer.z-api.io/en/security/introduction)
- The documentation is in Portuguese and English, with a machine-readable full dump (llms-full.txt). — [Z-API llms-full.txt](https://developer.z-api.io/llms-full.txt)

#### uazapi / Orkesio
- `delay` (in ms) shows "Digitando..." or "Gravando áudio..." during the delay. `async` sends through an internal queue: HTTP 200 only means "queued", and failures appear later via `/message/find?status=failed`. — [uazapi docs, Enviar Mensagem](https://docs.uazapi.com/tag/Enviar%20Mensagem)
- Webhook events include `messages`, `messages_update` (statuses) and `connection`. A `wasSentByApi` filter prevents automation loops. — [uazapi getting started](https://docs.uazapi.com/docs/getting-started)
- Instance states are disconnected, connecting, connected and hibernated. The docs advise checking `/instance/status` before sending and following the `connection` webhook rather than polling. — [uazapi instances](https://docs.uazapi.com/docs/instances)
- An interactive "menu" endpoint covers buttons, carousel, list and poll, with `button` as the current format and `button_legacy` only for the old reply-button format. There is also a dedicated **PIX button** endpoint, relevant for billing notices. — [uazapi send/menu](https://docs.uazapi.com/endpoint/post/send~menu); [uazapi PIX button](https://docs.uazapi.com/endpoint/post/send~pix-button); [uazapi carousel](https://docs.uazapi.com/endpoint/post/send~carousel)
- Authentication uses a per-instance token plus an `admintoken` for administrative routes. — [uazapi instances](https://docs.uazapi.com/docs/instances); [Orkesio docs](https://docs.orkesio.com/)
- A community n8n node exposes 90+ endpoints. — [npm n8n-nodes-uazapi-api](https://www.npmjs.com/package/n8n-nodes-uazapi-api)

#### W-API
- Lifecycle: the message is queued and a message ID returned, then a delivery webhook reports sent or failed, then "received", then "read". The send queue is automatic, so the integration does not need manual delays. Complete webhook logs are available. — [W-API docs](https://docs.w-api.app/); [W-API LITE vs PRO](https://docs.w-api.app/lite-vs-pro/__intro__)
- PRO is required for buttons and group administration; LITE has no polls. A Pix-charge message feature is advertised. — [W-API docs, LITE vs PRO](https://docs.w-api.app/lite-vs-pro/__intro__); [W-API site](https://www.w-api.app/)

#### MegaAPI
- Real-time webhooks for messages and delivery/read status, to any URL. Once an instance is disconnected, all methods are inaccessible and webhooks stop, except the disconnection payload (and QR-code payloads if a new QR is generated). A status response without a `{user}` key means not connected. — [MegaAPI docs (Start)](https://megaapi.io/documentacao/start/); [MegaAPI](https://megaapi.io/)
- Each instance has an Instance Key and a Token. There is an option-list endpoint and an n8n component. — [MegaAPI docs](https://megaapi.io/documentacao/start/); [MegaAPI list](https://doc.mega-api.app.br/api-10974918); [MegaAPI n8n](https://doc.mega-api.app.br/doc-844896)

#### APIBrasil
- Authentication is a Bearer token plus a DeviceToken header. The job that relays Baileys webhooks is killed at 30 s, so the receiving endpoint must answer within 30 s. — [APIBrasil Baileys plan doc](https://doc.apibrasil.io/apis/planos/fd253842-bc08-11ef-bacf-000c298680d9.md); [APIBrasil Baileys webhook doc](https://doc.apibrasil.io/webhooks/api-whatsapp-baileys.md)

#### Buttons and lists on unofficial APIs in 2026 (third-party evidence)
- WAME API says the recipient's WhatsApp does not render buttons or lists in the **first message of a new conversation**; opening with plain text fixes it. — [WAME blog](https://wame.api.br/blog/criar-bot-whatsapp-api-nao-oficial)
- Ozia's documentation says that on unofficial-API accounts, options appear as a numbered list the customer must type. — [Ozia docs](https://docs.ozia.app/documentacao/5-contrutor-de-chatbots/blocos/inputs/botao/botoes-interativos-no-whatsapp)
- Maytapi claims buttons and lists work via WhatsApp Web without template review (a commercial claim). — [Maytapi](https://maytapi.com/pt/features/whatsapp-interactive-messages-api)

#### Webhook authentication
- No documentation of HMAC-signed webhooks or IP allow-lists was found for Z-API, uazapi or Whapi.Cloud. By contrast, the open-source WAHA engine supports per-session HMAC webhook signatures (relevant if buying a hosted WAHA). — [Hookdeck, verify WAHA webhooks](https://hookdeck.com/webhooks/waha/verify)

### Inferences
- About 270 messages/day is trivial for every provider. Even at Z-API's maximum 15 s spacing, a day's batch finishes in about 67 minutes (270 × 15 s), so delay settings do not limit this use case.
- Reminders should be plain text with "reply 1/2" instructions and the booking link in the text. Buttons, lists or the uazapi PIX button can be an optional extra after testing on Android and iPhone, never the only way to confirm.
- The offline queue is a double-edged feature. If the session drops overnight and reconnects late, yesterday's reminders may be delivered after the appointment. The business's system should track each reminder's validity and cancel stale ones (Z-API explicitly recommends checking the queue before reconnecting).
- Because no provider signs webhooks, the receiving endpoint should use HTTPS plus a long secret in the URL, and check that the instance ID in the payload is the expected one.
- To receive replies, the system must handle `messages` webhooks and match the sender to the customer. See the LID issue in Section 3, which can hide the phone number.

### Gaps
- No independent 2026 test was found showing whether buttons, lists or the PIX button render reliably on current Android, iOS and WhatsApp Web.
- Webhook retry policies (how many retries, backoff) were not found for any provider.
- Whapi.Cloud's webhook and status features were only confirmed at headline level (features page: groups, channels, webhooks). — [Whapi features](https://whapi.cloud/features)
- Documentation quality was judged only by its structure (Z-API's is the most extensive, with Portuguese and English and an llms.txt; uazapi's has getting-started, instances and reliability pages). No hands-on evaluation was done (read-only research).

## 3. Reliability (SLA/uptime, status pages, session drops, phone offline, protocol changes, 2025–2026 incidents)

### Takeaway
None of the core providers publishes an uptime SLA or a public status page that could be found. uazapi publishes only a support-response SLA, and session stability ultimately depends on WhatsApp, not on the vendor. WhatsApp logs out linked devices if the phone is not used for 14 days. Protocol changes knock sessions offline across all vendors at once. Messages can show as "sent" yet silently fail during instability. 2026 brought:

- a passkey step in device linking that broke open-source engines (June–July 2026)
- the "LID" identifier rollout, which can strip phone numbers from incoming webhooks
- vendor-reported but unverified "ban waves"
- WhatsApp's test (announced October 2025) of a monthly cap on unanswered messages.

### Cited Findings
- No official Z-API status page or 2026 incident report turned up. Z-API's monitoring tool is the disconnect webhook. — [Z-API, on disconnect](https://developer.z-api.io/webhooks/on-whatsapp-disconnected)
- An independent guide says that when Meta changes the protocol, sessions drop en masse at every vendor in the category. During instability, messages can leave your system marked "sent" and never arrive, with no visible error. The stability Z-API sells is that of its own infrastructure, which "to a large extent it delivers", not of the link to WhatsApp. — [Cubo Suite, Z-API guide 2026](https://blog.cubosuite.com.br/z-api-guia-completo/); [Cubo Suite, Z-API problems](https://www.cubosuite.com.br/blog/z-api-problemas-limitacoes)
- WhatsApp official FAQ: linked devices work without the phone online but "will log out if you haven't used your primary device in 14 days". A separate rule disconnects linked devices after 30 days of inactivity. The same applies to the WhatsApp Business app. — [WhatsApp FAQ, linked devices](https://faq.whatsapp.com/378279804439436/?cms_platform=android); [WhatsApp Business FAQ, linked devices](https://faq.whatsapp.com/647349420360876)
- MegaAPI states it is "mandatory" for the connected phone (or multi-device session) to be active with stable internet; MegaAPI "mirrors" the connection. — [MegaAPI docs](https://megaapi.io/documentacao/start/)
- uazapi support is Monday–Friday 9h–17h. First response within 4 business hours; resolution within 72 business hours when the issue is fixable internally. The SLA counts only business hours. — [uazapi.dev](https://uazapi.dev/); [Orkesio, sobre](https://orkesio.com/sobre/)
- W-API advertises "entrega garantida" (a marketing claim, not an SLA). — [W-API site](https://www.w-api.app/)

#### Passkey incident (mid-2026)
- Evolution API issue #2618, "WhatsApp accounts requiring Passkey can no longer connect". User comments in July 2026 say WhatsApp stopped requesting the passkey on some accounts. — [GitHub, evolution-api #2618](https://github.com/evolution-foundation/evolution-api/issues/2618)
- Baileys issue #2691: new-device pairing consistently fails with 428 (connectionClosed), possibly due to an additional WhatsApp-side restriction. — [GitHub, Baileys #2691](https://github.com/WhiskeySockets/Baileys/issues/2691)
- A comparison site reports that on 30 June 2026 the issue trackers of Baileys, WAHA, Evolution API, whatsapp-web.js and whatsmeow received the same passkey report. Per the same source, Baileys and whatsapp-web.js still had no fix as of 19 October 2026, and the latest stable Baileys dates from December 2025 (v7 is still a release candidate). — [Whasp.ai comparison](https://whasp.ai/blog/unofficial-whatsapp-api-comparison); see also [Whapi.Cloud passkey article](https://whapi.cloud/blog/understanding-whatsapp-new-passkey-security-webauthn-explained)
- A Brazilian course provider's help center has a "Conexão com Passkey — APIs não oficiais" page offering a Chrome extension workaround. The page dates the change "30/06/2025", inconsistent with the other sources (likely 2026). — [ZDG help center](https://ajuda.zdg.com.br/central-do-assinante/atualizacoes-e-status-do-z-pro/conexao-com-passkey-apis-nao-oficiais)
- A whatsmeow-based project's issue refers to "handling the whatsmeow passkey events", suggesting the Go library exposes the passkey step. — [GitHub, whatsapp-mcp #647](https://github.com/Tauri-EPO/whatsapp-mcp/issues/647)

#### LID rollout (2025–2026)
- WhatsApp's "LID" (Linked ID) is a private identifier representing users without exposing their number. The rollout is gradual and inconsistent. Webhooks can arrive with an `@lid` sender and no phone number, and resolving an LID to a phone number fails when the number is hidden. — [CRM Zap, LID](https://crmzap.com.br/lid-no-whatsapp-o-que-e-como-funciona-e-o-impacto-na-sua-operacao/); [Maytapi, LID to phone](https://maytapi.com/features/whatsapp-lid-to-phone-number-api)
- A developer's public pull request reports that "Z-API delivers the webhook phone as …@lid", and that messages were previously being silently dropped by their system. — [GitHub PR](https://github.com/bnigno/trive/pull/85). Z-API published guidance on what LID changes for integrations. — [Z-API blog, LID](https://z-api.io/blog/lid-no-whatsapp-e-como-funciona/)

#### Claimed 2026 "ban waves" (low-quality evidence)
- Several Brazilian blogs, mostly from vendors of the official API, claim Meta deployed automated detection of QR-code connections from early 2026 (January or April waves). They cite "40–60% of accounts banned in Q1", an unsourced claim that "53% of SMBs migrated", and an unsourced ANPD fine. No official Meta statement or count was found. — [Cubo Suite, "Meta banindo… 2026"](https://www.cubosuite.com.br/blog/meta-banindo-whatsapp-nao-oficial-em-2026-o-que-mudou-e-o-que-fazer); [Wehsoft](https://wehsoft.com/blog/banimentos-whatsapp-2026); [SocialHub](https://www.socialhub.pro/blog/onda-banimentos-whatsapp-2026-apis-nao-oficiais-proteger/); [Tecnois](https://tecnois.com.br/whatsapp-nao-oficial-evolution-api-banimento-2026/)

#### Unanswered-message cap (test since October 2025)
- WhatsApp told TechCrunch (17 Oct 2025) it would test a monthly limit on messages sent to people who have not replied, for both individuals and businesses, with different limits in different countries. A reply removes those messages from the count, and users are warned near the cap. No 2026 wide rollout or Brazil-specific threshold was found. — [Gadget Hacks](https://smartphones.gadgethacks.com/news/whatsapp-tests-monthly-caps-on-unanswered-messages/); [TechJuice](https://www.techjuice.pk/whatsapp-targets-spam-with-new-unanswered-message-limits/); [WavesFlo](https://www.wavesflo.com/blog/whatsapp-unanswered-message-limit)

#### Other reliability notes
- Evolution API v2.4.0's mandatory license activation broke automated and self-hosted deployments until someone activated it in the Manager. Pinned v2.3.7 templates avoid it. — [GitHub issue #2534](https://github.com/evolution-foundation/evolution-api/issues/2534); [Evolution licensing docs](https://docs.evolutionfoundation.com.br/licensing)

### Inferences
- In practical terms for a barbershop owner: expect occasional disconnections that need someone to open WhatsApp on the phone or rescan a QR code, sometimes at all vendors at once. The phone holding the business number must be opened at least every few days, and well within 14 days.
- The business's system should alert the owner, by e-mail, panel banner or SMS, when the disconnect webhook fires. Otherwise reminders silently stop.
- The LID change directly threatens "receive customer replies in my own system". If a reply arrives with only an `@lid` sender, the system cannot match it to a customer by phone number unless it stored the LID earlier, for example from the delivery or status webhook of the outgoing reminder. Ask each vendor whether webhooks still include the phone number (fields like `senderPn`/`remoteJidAlt`), and test during the trial.
- The passkey issue mainly affects the first link of a device. During the trial, the first test is simply whether the business's own number can be linked at all.
- Billing notices to customers who do not reply are the messages most exposed to a future unanswered-message cap. Confirmation and reminder messages usually get replies, which reset the count.

### Gaps
- No provider publishes uptime history or incident post-mortems. No public status pages were found for Z-API, W-API, uazapi/Orkesio or MegaAPI. Whether commercial providers (Z-API, uazapi, W-API, MegaAPI) were affected by the June–July 2026 passkey issue, and how they resolved it, was not found.
- How often sessions actually drop per month was not found for any vendor; there is no independent measurement.
- A Z-API blog post titled "WhatsApp bloqueia contas ao redor do mundo: o que houve" exists, but its date and details were not retrieved.

## 4. Company and reputation (age, CNPJ, support channels and hours, Reclame Aqui, community feedback)

### Takeaway
Z-API is the most established and transparent company (LTDA in Maringá-PR, CNPJ since 2017), but on Reclame Aqui it is rated "Não Recomendada", mainly for charges after cancellation and poor support follow-up. MegaAPI has an identifiable CNPJ (Script7 Sistemas, GO) and no Reclame Aqui record. uazapi (now Orkesio) has no CNPJ found by Reclame Aqui's detector and no complaint history. W-API discloses no CNPJ that could be found. None of the smaller players has enough public reviews to judge.

### Cited Findings

#### Z-API
- Legal entity Z-API TECNOLOGIA DA INFORMACAO LTDA (trade name "Z-API PARA NEGOCIOS"), CNPJ 29.249.718/0001-06, opened 12/12/2017 and active. Based in Maringá (PR); microempresa with capital of R$ 300.000. The CNPJ appears in Z-API's own privacy policy. — [Serasa Experian](https://empresas.serasaexperian.com.br/consulta-gratis/Z-API-TECNOLOGIA-DA-INFORMACAO-LTDA-ME-29249718000106); [CNPJ Check](https://cnpjcheck.com.br/empresa/z-api-tecnologia-da-informacao-ltda-z-api-para-negocios-29249718000106); [Monitor CNPJ](https://monitorcnpj.com.br/cnpj/29249718000106/); [Z-API privacy policy](https://z-api.io/blog/politica-de-privacidade/)
- Z-API claims "80 mil operações" in 2026 (self-reported). — [Z-API blog](https://z-api.io/blog/z-api-em-2026-por-que-mais-de-80-mil-operacoes-confiam-na-plataforma/)
- Support hours conflict. Marketing pages say "Suporte funciona 24h por dia, 7 dias por semana", but the Terms of Use say technical support runs Monday–Friday during headquarters business hours, except holidays, and the partner docs also say business hours. — [Z-API (en)](https://z-api.io/en); [Z-API Terms](https://z-api.io/en/terms-of-use); [Z-API partner docs](https://developer.z-api.io/partner/introduction)
- **Reclame Aqui**, last 12 months as of December 2026: "Não Recomendada", average score 3,9/10, company not verified. 51 complaints, 80,4% answered, 33,3% resolved, 22,2% would do business again, consumer score 2,67, average response time about 12 days. — [Reclame Aqui, Z-API](https://www.reclameaqui.com.br/empresa/z-api/)
  - Complaint themes: recurring charges after the customer says they cancelled; no protocol number or confirmation e-mail for cancellation, with different dates given for the same cancellation; refund requests; and numbers banned after using Z-API. In the ban case, the customer blamed the lack of dynamic IP rotation, and Z-API replied that blocking is WhatsApp's exclusive decision. In older replies Z-API admitted it had not been monitoring Reclame Aqui closely. — [complaint: charge after cancellation](https://www.reclameaqui.com.br/z-api/cobranca-indevida-apos-cancelamento-sistema-sem-comprovante-atendente-forneceu-3-datas-diferentes-para-a-mesma-acao_5jBKnLXr-x0J7Y9U/); [complaint: bans](https://www.reclameaqui.com.br/z-api/banimento-de-numeros-whatsapp-apos-uso-do-z-api-e-alegacao-de-falta-de-rodi_2h4r2HHfyFJ9Jh_t/); [complaint: recurring charge](https://www.reclameaqui.com.br/z-api/cobranca-recorrente-de-assinatura-ja-cancelada_xvKHSzM5sCbeiw9S/)
  - Reclame Aqui's site-detector page for z-api.io shows a different scope (31 complaints, 77,4% answered, average 4,5, "pouca informação"). — [RA detector z-api.io](https://www.reclameaqui.com.br/detector-site-confiavel/z-api.io)

#### uazapi / Orkesio
- Not listed as a company on Reclame Aqui. The site detector rates uazapi.dev "pouca confiança" (2 of 5 shields): no signs of scam, but **no active CNPJ found at Receita Federal**, no reputation and no verification seal (last analysis 05/11/2026). — [RA detector uazapi.dev](https://www.reclameaqui.com.br/detector-site-confiavel/uazapi.dev)
- Being renamed Orkesio. Human support Monday–Friday 9h–17h. — [Orkesio, sobre](https://orkesio.com/sobre/); [uazapi.dev](https://uazapi.dev/)
- Community presence: a thread in the ZDG developer community promotes uazapi ("API de WhatsApp com botões, PIX e muito mais"), and there is a community n8n node. — [Comunidade ZDG](https://comunidade.zdg.com.br/geral/api-uazapi/); [npm n8n-nodes-uazapi-api](https://www.npmjs.com/package/n8n-nodes-uazapi-api)

#### W-API
- No Reclame Aqui page and no CNPJ found. The site says it is unofficial with "no link to META", and offers "suporte técnico 100% brasileiro". The privacy policy gives a WhatsApp number as the contact channel (number omitted here). — [W-API site](https://www.w-api.app/); [W-API privacy policy](https://www.w-api.app/politica-de-privacidade.html)

#### MegaAPI
- "MEGA-API é uma empresa Script7 Sistemas", CNPJ 32.329.917/0001-20, Águas Lindas de Goiás (GO). The same CNPJ is attributed to "Script7 Mídias Sociais Projetos", owner of the older domain mega-api.app.br. — [MegaAPI](https://megaapi.io/); [Site Confiável](https://www.siteconfiavel.com.br/site/mega--api-app-br)
- No Reclame Aqui page found (only similarly named companies such as MegaZap and MegaWhats, which are unrelated). It advertises "24h" support any day and an "active community" (claims). — [MegaAPI](https://megaapi.io/)

#### Others
- APIBrasil sells 600+ data APIs (CNPJ, CPF, CEP, FIPE) plus WhatsApp, under apibrasil.io and apigratis.com.br. — [APIBrasil](https://www.apibrasil.io/en)
- Whapi.Cloud: no Trustpilot page found. A Shopify app named "Whapi: WhatsApp API Automation" has 4,9 stars from 32 reviews, with 2026 reviews praising support; that it is the same operator is unconfirmed. — [Shopify app reviews](https://apps.shopify.com/reviews/2258646)
- Community and independent views of Z-API: it is easy to set up and good for small projects, but no vendor in the category can guarantee stability of the WhatsApp link. — [Cubo Suite guide](https://blog.cubosuite.com.br/z-api-guia-completo/); [Empresa 1P, "Z-API vale a pena?"](https://empresa1p.com.br/z-api-vale-a-pena-guia-completo-para-escolher-sua-api-de-whatsapp/); [RMChat comparison](https://rmchat.com.br/whatsapp-para-empresas/api-oficial-vs-evolution-api/)
- QualAPI is an independent comparator listing 19 unofficial APIs, with prices checked in September 2026. — [QualAPI](https://qualapi.com.br/)

### Inferences
- With Z-API, the practical risk is the billing and cancellation experience rather than the technology. Cancel in writing, keep the protocol, and remove the saved card.
- With uazapi/Orkesio, the risk is counterparty opacity: no CNPJ found, a rename in progress and support limited to business hours. It is cheap, but weaker if something goes wrong (refund, nota fiscal, LGPD request).
- W-API and MegaAPI are low-cost middle grounds. MegaAPI is more identifiable (CNPJ). W-API is cheaper but its legal entity could not be identified.

### Gaps
- Founding years and CNPJs for W-API, Orkesio/uazapi and APIBrasil were not found.
- No YouTube reviews or Discord discussions dated 2025–2026 that compare these providers could be retrieved. The search tool surfaced mostly vendor blogs.
- No independent market-share data exists; "80 mil operações" is Z-API's own claim.

## 5. Data handling and security (storage location, retention, message content, LGPD, DPA, token security, IP allow-listing)

### Takeaway
Z-API has the most complete public privacy policy:

- TLS in transit and AES at rest
- LGPD legal bases
- message bodies deleted from the queue after sending
- received media deleted after 30 days.

W-API, MegaAPI and Whapi.Cloud state they do not store message content. uazapi/Orkesio's API exposes stored message records (retention unknown). No provider states the country where data is stored, and none publishes a data processing agreement (contrato de operador) or IP allow-listing.

### Cited Findings
- Z-API privacy policy:
  - security: TLS in transit, AES at rest, access controls, 2FA and least-privilege access by authorized staff
  - LGPD legal bases per data type (art. 7º V, contract execution; art. 7º IX, legitimate interest), and partners and suppliers must comply with LGPD
  - retention: data kept only as long as needed for the purpose, fiscal documents for 5 years
  - no statement of server location or international transfers.

  The policy appeared to have been updated about 140 days before this research (≈ July–August 2026). — [Z-API privacy policy](https://z-api.io/politica-de-privacidade/)
- Z-API messages sent to the API go to a messaging queue and are deleted after sending, so history must be kept in the client's own system. Files received via webhook expire after 30 days and are deleted from storage. — [Z-API queue intro](https://developer.z-api.io/queue/introduction); [Z-API file expiration](https://developer.z-api.io/tips/file-expiration)
- Z-API token security: the ID and token must never be shared (whoever holds them can send as the account), calls must come from a server, and an optional Client-Token header can be required on all requests. — [Z-API ID and token](https://developer.z-api.io/en/security/introduction); [Z-API client token](https://developer.z-api.io/security/client-token)
- W-API's docs state message content is not stored and is removed after sending. — [W-API docs](https://docs.w-api.app/)
- MegaAPI "não armazena nenhuma das mensagens que são trafegadas", so the user must keep their own database. The footer links Privacy, Cookies, Terms and LGPD pages (content not retrieved). — [MegaAPI docs (Business)](https://megaapi.io/documentacao/business/); [MegaAPI](https://megaapi.io/)
- uazapi's docs include a message schema (internal ID, chat ID, timestamps, status, raw content) and a `/message/find` endpoint for querying sent messages, including failed ones. Retention and location are not stated. — [uazapi docs, Enviar Mensagem](https://docs.uazapi.com/tag/Enviar%20Mensagem); [uazapi overview](https://docs.uazapi.com/)
- Whapi.Cloud "does not permanently store your message content". Data may sit in short-lived technical caches while a channel is active, and nothing is retained once a channel is disconnected. Media sent through the API is kept for 30 days. — [Whapi docs](https://whapi.cloud/docs); [Whapi file expiration](https://support.whapi.cloud/help-desk/receiving/file-expiration-period)
- APIBrasil uses a Bearer token plus a per-device DeviceToken. — [APIBrasil Baileys plan doc](https://doc.apibrasil.io/apis/planos/fd253842-bc08-11ef-bacf-000c298680d9.md)

### Inferences
- Under LGPD the barbershop is the controller and the gateway is an operator (processor). Since no provider publishes a DPA, the business should at least keep the provider's terms and privacy policy on file and ask for a written data-processing clause. Z-API is the most likely to have one, as it is an established LTDA whose policy already imposes LGPD duties on its suppliers.
- Providers that do not keep message content (Z-API, W-API, MegaAPI, Whapi) reduce exposure. The business's own system becomes the record of messages, so it must protect that data itself.
- Whapi.Cloud is foreign, so customer phone numbers and message content would leave Brazil. Under LGPD that requires an international-transfer basis (inference; Whapi's server country is unknown).
- Since IP allow-listing is not offered or documented, the API tokens are the only barrier. Keep them only on the server, rotate them if leaked, and enable Z-API's Client-Token if using Z-API.

### Gaps
- No provider states the country or cloud provider where sessions and messages are stored.
- No data processing agreement (contrato de operador) template was found for any provider.
- IP allow-listing was not found for any provider.
- The texts of uazapi/Orkesio's and W-API's terms and privacy policy were not retrieved, nor MegaAPI's LGPD page.
- Search extracts flagged that at least one Z-API marketing article uses "end-to-end encryption" language, which is inconsistent with the policy's TLS and AES description; that page was not pinned down.

## 6. Terms on bans and responsibility, and built-in features to reduce ban risk

### Takeaway
Every provider places ban risk entirely on the customer. Their stated position is that only WhatsApp decides; they cannot prevent, guarantee against or reverse a ban; and the service may stop if Meta changes the rules. Built-in mitigation is limited to message spacing, "typing…" simulation and send queues (Z-API, uazapi, W-API), plus, at Z-API, an individual IP per instance. No provider offers number "warm-up" for this use case or compensation for a banned number.

### Cited Findings
- Z-API's position: it is not intended for spam; it cannot guarantee a number will never be blocked nor reverse a ban; WhatsApp has the final word; blocks can happen even when its recommendations are followed. — [Z-API docs, Bloqueios e Banimentos](https://developer.z-api.io/tips/blockednumber); [Z-API blog, banimento 2026](https://z-api.io/blog/o-que-e-banimento-no-whatsapp-e-como-proteger-a-operacao-da-sua-empresa-em-2026/)
- For some banned numbers WhatsApp issues no "appealToken", and then Z-API cannot even file an unban request. — [Z-API, verificar disponibilidade](https://developer.z-api.io/en/mobile/registration-available); [Z-API, solicitar desbanimento](https://developer.z-api.io/mobile/request-unbanning)
- Z-API's protections are individual IPs and message queues, which "don't help if the user ignores WhatsApp's rules or spams". Bans can also happen on the official API. — [Z-API vs API Oficial](https://developer.z-api.io/en/tips/Z-APIvsAPI-OFICIAL)
- Z-API's 2026 ban guide says bans are driven mainly by recipient count and message content, and WhatsApp publishes no criteria. A "shadowban" is a temporary WhatsApp Web restriction that usually clears with time. — [Z-API, Blocks and Bans (2026)](https://developer.z-api.io/en/tips/blockednumbernew); [Z-API ban guide PDF, Nov 2025](https://z-api.io/blog/wp-content/uploads/2025/11/Guia-Banimento-ZAPI.pdf)
- Z-API marketing claims a ban rate "below 0,3%" of its base; no methodology was published. — [Z-API blog, banimento 2026](https://z-api.io/blog/o-que-e-banimento-no-whatsapp-e-como-proteger-a-operacao-da-sua-empresa-em-2026/)
- Z-API anti-ban tooling: `delayMessage` (1–15 s, default random 1–3 s), `delayTyping` (1–15 s), and the queue. The docs warn that short intervals and bulk sending raise ban risk. — [Z-API send text](https://developer.z-api.io/en/message/send-text)
- W-API is unofficial with "no link to META". It "does not set sending limits" but asks customers to respect natural interaction patterns and WhatsApp's guidelines. Its send queue is automatic. — [W-API site](https://www.w-api.app/); [W-API LITE vs PRO](https://docs.w-api.app/lite-vs-pro/__intro__)
- MegaAPI warns that mass sending can be read by WhatsApp as spam and "significantly increases" the risk of a ban or restriction, and it strongly recommends moderating frequency and volume. One instance is one number, and blocks on one instance do not affect others. An older MegaAPI Postman doc says the API follows WhatsApp's terms and the user is responsible for its use. — [MegaAPI docs (Business)](https://megaapi.io/documentacao/business/); [MegaAPI Postman doc](https://documenter.getpostman.com/view/7432615/UzBvHP2Q)
- uazapi/Orkesio's own terms were not retrieved. Its features include a `delay` with "Digitando…" simulation and an async queue. — [uazapi docs, Enviar Mensagem](https://docs.uazapi.com/tag/Enviar%20Mensagem)
- Platforms that resell uazapi put the risk on their customers. One says its uazapi-based service can be terminated without notice if Meta changes policy, and that uazapi.dev is not liable for resulting losses. Another assigns the risk of a Meta ban to the merchant. — [NicoChat terms](https://nicochat.com/en/terms-of-use); [WhatssPlace terms](https://www.whatssplace.com.br/termos)
- Context on WhatsApp's own rules and folklore:
  - Unofficial APIs simulate a user session and so breach WhatsApp's Terms of Use. — [Cubo Suite, uazapi/WAHA](https://blog.cubosuite.com.br/waha-e-uazapi-apis-nao-oficiais-de-whatsapp-na-pratica-e-o-risco/)
  - WhatsApp's Business Messaging Policy allows restricting accounts that send unauthorized bulk messages. — [AllService study](https://allservice.ai/estudos/api-nao-oficial-do-whatsapp/)
  - The often-quoted "50–200 messages/day is safe" figure comes from operators, not from WhatsApp. — [AI Hub Brasil](https://botaihub.com.br/guias/api-oficial-whatsapp-vs-nao-oficial/)

### Inferences
- The business's profile lowers the risk compared with marketing blasts but does not remove it: about 270/day, only to its own customers who gave their number, mostly expected messages that get replies. The biggest exposure is the business losing its main WhatsApp number and chat history, with no recourse against any vendor.
- Practical mitigations the business controls:
  - personalized text (name, date, time), with no identical mass text
  - spacing of a few seconds
  - sending only during business hours
  - honoring "PARE"/opt-out replies
  - not sending to numbers that never replied (also protects against the unanswered-message cap)
  - keeping the phone in active normal use
  - having a fallback channel ready.

### Gaps
- The full terms of W-API, uazapi/Orkesio, MegaAPI and Whapi.Cloud regarding liability, termination and bans were not retrieved.
- No provider's own ban statistics have been independently verified.
- Whether any provider offers "warm-up" or other ban-reduction features beyond delays and queues was not confirmed.

## 7. Estimated total monthly cost for one number sending about 8,000 messages/month (~270/day)

### Takeaway
Because every Brazilian QR-code gateway charges a flat fee per number with unlimited messages, the volume of about 8,000 messages/month does not change the bill. The realistic monthly cost for one number is R$ 19,90–29,90 (W-API), R$ 38 (uazapi/Orkesio), R$ 59,90 (Wafly), R$ 69,90–99,90 (MegaAPI) and R$ 99,99 (Z-API). Whapi.Cloud costs ≈ R$ 167–202 in USD. APIBrasil (R$ 69,90 minimum, but a documented 1,000/month limit) and ChatPro (subscription plus per-send credits) are the exceptions where volume could raise the cost. In every case the larger costs are integration and monitoring effort and the risk to the number, not the subscription.

### Cited Findings
- The flat-fee, unlimited-message models are cited in Section 1 for: Z-API R$ 99,99; W-API R$ 19,90 / R$ 29,90; uazapi R$ 38; MegaAPI R$ 69,90 / R$ 99,90; Wafly R$ 59,90 or R$ 599/year; Whapi US$ 35 or US$ 29 annual. — [QualAPI](https://qualapi.com.br/); [W-API](https://www.w-api.app/); [uazapi.dev](https://uazapi.dev/); [MegaAPI](https://megaapi.io/); [Wafly](https://wafly.com.br/); [Whapi pricing FAQ](https://support.whapi.cloud/help-desk/getting-started/pricing)
- QualAPI notes that unofficial APIs generally charge a fixed monthly fee per connected number with no per-message charge. It warns that entry prices can come with limits or minimum device counts and can change without notice. — [QualAPI](https://qualapi.com.br/)
- APIBrasil: R$ 12,90/connection, minimum subscription R$ 69,90/month, and "Limit: 1,000 per month" on the Baileys plan. — [APIBrasil pricing](https://www.apibrasil.io/en/pricing); [APIBrasil Baileys doc](https://doc.apibrasil.io/apis/planos/fd253842-bc08-11ef-bacf-000c298680d9.md)
- ChatPro: R$ 199 per number plus credits per send from R$ 0,04. — [QualAPI](https://qualapi.com.br/)
- Exchange rate: PTAX 14/12/2026 ≈ R$ 5,7686. — [Agência Brasil](https://agenciabrasil.ebc.com.br/economia/noticia/2026-12/dolar-sobe-040-e-fecha-r-577-com-pressao-externa); [Notícias Agrícolas PTAX](https://www.noticiasagricolas.com.br/cotacoes/mercado-financeiro/cambio-ptax)

### Inferences
The table below is computed from the cited list prices for one number, about 8,000 messages/month. It excludes the business's own hosting and developer time, and IOF on foreign charges.

| Provider / plan | Monthly cost (BRL) | Per message at 8,000/month | 12 months | Notes |
|---|---|---|---|---|
| W-API LITE | R$ 19,90 | ≈ R$ 0,0025 | R$ 238,80 | No buttons or polls; enough for text reminders |
| W-API PRO | R$ 29,90 | ≈ R$ 0,0037 | R$ 358,80 | Buttons and all routes |
| uazapi / Orkesio (up to 2 devices) | R$ 38,00 | ≈ R$ 0,0048 | R$ 456,00 | Second device included; no CNPJ found |
| Wafly (managed) | R$ 59,90 (or R$ 599/yr ≈ R$ 49,92/mo) | ≈ R$ 0,0075 | R$ 599–718,80 | Pix or card; 7-day refund |
| MegaAPI Start (1 instance) | R$ 69,90 | ≈ R$ 0,0087 | R$ 838,80 | Business plan: R$ 99,90 |
| APIBrasil Baileys | R$ 69,90 minimum | ≈ R$ 0,0087 | R$ 838,80 | **1,000/month limit may block this volume** |
| Z-API Ultimate | R$ 99,99 | ≈ R$ 0,0125 | R$ 1.199,88 | Phoneless: R$ 189,99 |
| Whapi.Cloud, monthly | ≈ R$ 201,90 (US$ 35) | ≈ R$ 0,025 | ≈ R$ 2.422,80 | Plus IOF/spread; USD exposure |
| Whapi.Cloud, annual | ≈ R$ 167,29/mo (US$ 29) | ≈ R$ 0,021 | ≈ R$ 2.007,47 upfront | Plus IOF/spread |
| ChatPro | R$ 199 + up to R$ 320 in credits | up to ≈ R$ 0,065 | up to ≈ R$ 6.228 | Only if every send consumes a R$ 0,04 credit (unclear) |
| Self-hosted Evolution API | ≈ R$ 50–300 VPS | n/a | n/a | Plus maintenance and license activation (v2.4+) |

- Hidden or indirect costs for all options:
  - the webhook receiver in the business's own system (already planned)
  - a few hours of integration and testing
  - someone available to rescan or reconnect when the session drops
  - the phone with the business number must stay in use, at least every 14 days
  - a fallback channel if the number is restricted.
- The subscription is under 1% of the cost of a lost number in lost bookings, so the cheapest plan should not be chosen on price alone.

### Gaps
- Live December 2026 prices could not be verified directly on the official sites (blocked hosts). The W-API page dates from about 2025, and QualAPI's figures from September 2026.
- What APIBrasil's 1,000/month limit counts, and whether ChatPro's credits apply on top of the subscription, are unclear.
- IOF and spread on Whapi.Cloud's USD card charges were not researched. Whether Whapi's "special conditions for customers from Brazil" lower the price is unknown.
- Hosted WAHA offerings in Brazil with BRL prices were not found.
- A claim seen in one search summary, of a critical Baileys vulnerability "CVE-2026-48063", could not be verified and is not used here.
