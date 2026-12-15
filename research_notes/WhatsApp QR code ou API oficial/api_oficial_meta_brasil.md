# Official WhatsApp Business Platform (Cloud API) for a small business in Brazil: coexistence, December 2026 pricing, templates and providers

*Research date: 2026-12-15. Use case: one barbershop sending about 8,000 messages/month (~270/day): appointment confirmations and reminders plus monthly billing notices for subscription-club members, only to its own customers who gave their number. It wants to keep its existing number and receive replies in its own system.*

*Method caveat for the writer: opening web pages was blocked in this session for every host tried (developers.facebook.com, business.whatsapp.com, tabnews.com.br, hablla.com and x-apps.com.br all failed DNS resolution). Those hosts would have to be allowed in the session's network settings to re-check the figures against the full pages. Everything below therefore comes from search-engine result summaries of the cited pages, many of which are Meta's own documentation pages. I did not read any page in full. Figures that come only from third-party blogs are flagged as such. Exchange rates used: US$1 = R$5.7733 (commercial dollar close on 14 Dec 2026, Reuters as carried by [Terra](https://www.terra.com.br/economia/dolar-acompanha-exterior-e-fecha-sessao-em-alta-ante-o-real,d9f50f6384353921d6070932937a9df5868bz923.html) and [Diário do Comércio](https://diariodocomercio.com.br/financas/dolar-fecha-sessao-em-alta)); €1 ≈ R$6.20 (a headline from the same period, [Blog do Elias Hacker](https://eliashacker.com.br/noticia/48487/dolar-fecha-a-rs-5-77-e-euro-encerra-cotado-a-rs-6-20.html); its exact date is not verified).*

## 1. Coexistence: keeping the same number on the WhatsApp Business app while using the Cloud API

### Takeaway
Coexistence lets the business keep its current number and keep using the WhatsApp Business app on the phone while its own system sends and receives through the official Cloud API, and several 2026 sources say it works for Brazilian numbers. It must be set up through the Embedded Signup of a Meta Solution Partner or Tech Provider and costs some app features: broadcast lists, disappearing messages, view-once and live location are switched off, groups are not synced to the API, the phone app must be opened at least every ~13–14 days, and sending is capped at 20 messages per second.

### Cited Findings
**What it is**
- Meta documents the feature as "Onboard WhatsApp Business app users". A business that already uses the WhatsApp Business app connects the same number to Cloud API through Embedded Signup and keeps using the app — [Meta: Onboard WhatsApp Business app users](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)
- Brazilian vendor guides describe the usual setup: staff keep answering on the phone while a system or AI agent handles messages through the API. With the traditional API (no coexistence), the number is dedicated to the platform and stops working in the app — [Clint (2026)](https://www.clint.digital/blog/como-usar-api-whatsapp-no-celular/); [Underchat](https://underchat.com.br/api-oficial-via-coexistencia/); [Zapifine](https://zapifine.com/guias/coexistencia-whatsapp-business-api/)

**Availability for Brazilian numbers (December 2026)**
- Meta's changelog announces newly supported countries and regions for coexistence in Embedded Signup: Australia, Japan, the UK and the EU/EEA. This suggests the original exclusion list has been shrinking. I could not read Meta's full current country list — [Meta changelog](https://developers.facebook.com/documentation/business-messaging/whatsapp/changelog); [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)
- Several 2026 guides list Brazil as supported. One says the feature became globally available in 2026, Brazil included — [WhAutomate](https://whautomate.com/whatsapp-coexistence); [Seasalt.ai](https://seasalt.ai/blog/whatsapp-coexistence-technical-architecture-enterprise-use-and-the-future-of-hybrid-messaging/)
- Brazilian vendors are selling coexistence for Brazilian numbers in 2026. Examples are Z-API Omni and Brazilian comparison and guide sites — [ZapClaw on Z-API Omni](https://zapclaw.app/zapclaw-vs-z-api.html); [Cubo Suite (2026)](https://blog.cubosuite.com.br/z-api-ou-api-oficial-coexistencia/); [Underchat](https://underchat.com.br/api-oficial-via-coexistencia/)
- One vendor guide in the same search reported that Brazil-to-Brazil numbers work but some cross-border combinations involving Brazil fail with error 130497. That search also returned [Voltade](https://voltade.com/resources/whatsapp/whatsapp-coexistence-limitations), [Timelines.ai](https://timelines.ai/whatsapp-coexistence-account-setup-guide) and [respond.io](https://respond.io/help/whatsapp/whatsapp-coexistence), and I could not tell which of them made the claim. The guide's table was ambiguous, so treat this as unconfirmed.

**Requirements**
- The WhatsApp Business app must be version 2.24.17 or higher — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/); [Chakra](https://chakrahq.com/article/issues-whatsapp-coexistence-onboarding-setup)
- The integrating party "must already be a Solution Partner or Tech Provider" and "must know how to use Cloud API". It must use Embedded Signup with session logging, and its webhook must reliably accept payloads — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)
- **Minimum time using the app:** most vendor sources say about 7 days of real activity on the WhatsApp Business app. One guide says Meta publishes no exact threshold and recommends 30–60 days for a smoother approval — [360dialog docs](https://docs.360dialog.com/docs/resources/phone-numbers/coexistence); [WATI](https://www.wati.io/en/blog/use-whatsapp-business-app-and-api-together/); [Cosend](https://cosend.app/guides/whatsapp-coexistence-guide)
- Gupshup relays that Meta generally recommends coexistence for businesses already using the app consistently, not for brand-new app accounts — [Gupshup docs](https://bizgate-docs.gupshup.io/docs/what-is-coexistence)
- Other preconditions that vendors cite:
  - a number that was previously on the API may need a 1–2-month cooldown;
  - the app's own "marketing messages" feature must be disabled;
  - the number must not be connected to the Meta Business Suite inbox.

  Sources: [Chakra](https://chakrahq.com/article/issues-whatsapp-coexistence-onboarding-setup); [360dialog docs](https://docs.360dialog.com/docs/resources/phone-numbers/coexistence)
- **Business portfolio:** onboarding links the number to a Meta business portfolio. Infobip notes that one portfolio can contain at most 4 coexistence WhatsApp Business Accounts (WABAs) — [Infobip docs](https://www.infobip.com/docs/whatsapp/manage-integration/coexistence)
- **Business verification:** none of the sources found say verification is required for coexistence. It does matter for messaging limits (see section 3).

**Onboarding flow (Embedded Signup through a provider, then a QR code)**
- In Embedded Signup v4, the coexistence flow starts automatically when the business enters a phone number that is already in use with the WhatsApp Business app. Embedded Signup v2 was scheduled for deprecation on 15 Oct 2026. Meta's changelog notes a rollout in which some customers still see the older screen order — [Meta ES v4](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/version-4-public-preview.md); [Meta ES v2](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/version-2-public-preview/); [Meta changelog](https://developers.facebook.com/documentation/business-messaging/whatsapp/changelog)
- Provider docs describe the QR step:
  - the signup shows a QR code;
  - in the WhatsApp Business app, the owner opens a message from the official Facebook Business account and scans the code;
  - if that message does not appear, check Account > Business Platform in the app settings;
  - the QR codes expire quickly.

  Sources: [360dialog coexistence onboarding](https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence/coexistence-onboarding); [WATI help](https://support.wati.io/en/articles/11822421-onboarding-to-whatsapp-coexistence-coex-via-wati); [EngageLab](https://www.engagelab.com/docs/whatsapp/quick-access/whatsapp-business-app-coexistence)
- **Chat-history sync:**
  - It covers up to the most recent 6 months of 1:1 chats. Group messages are excluded.
  - The partner has 24 hours after onboarding to sync the history. Otherwise the customer must be offboarded and go through the flow again — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)
  - Sharing the history is optional; one provider says it is on by default. If the business skips it and wants it later, it must offboard the number and repeat the whole onboarding — [360dialog](https://docs.360dialog.com/docs/hub/embedded-signup/whatsapp-coexistence/coexistence-onboarding); [WATI help](https://support.wati.io/en/articles/11822421-onboarding-to-whatsapp-coexistence-coex-via-wati)
- By default a partner can onboard up to 10 new business customers in a rolling 7-day window, or 200 after verification and app review. This limit applies to the partner, not to the business — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)

**Limitations while coexisting**
- Changes to the app at onboarding — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/):
  - group chats are not synchronized to the API (they stay in the app);
  - disappearing messages are turned off for all 1:1 chats;
  - view-once messages are disabled;
  - live-location messages are disabled;
  - broadcast lists are disabled: no new lists can be created and existing ones become read-only;
  - calls, catalogs, quick replies and business-profile settings stay in the app but are not supported through Cloud API.
- All companion devices are unlinked at onboarding. Supported companions can be re-linked, except WhatsApp for Windows and WhatsApp for WearOS — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)
- **Keep-alive rule:** vendor guides say the WhatsApp Business app on the primary phone must be opened at least once every 14 days, or the API link breaks. Some say about 13 days, and others 13–14. A companion device that is inactive for 30 days is a separate trigger. If the link is lost, the number has to be reconnected as a new coexistence channel — [Timelines.ai](https://timelines.ai/whatsapp-coexistence-account-setup-guide); [respond.io](https://respond.io/help/whatsapp/whatsapp-coexistence); [Seasalt.ai](https://seasalt.ai/blog/whatsapp-coexistence-technical-architecture-enterprise-use-and-the-future-of-hybrid-messaging/); [GitHub COEXISTENCE.md reference](https://github.com/bellopushon/whatsapp-cloud-api/blob/main/skills/whatsapp-cloud-api/references/COEXISTENCE.md). Meta has a page on reconnecting offboarded coexistence clients — [Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/reconnect-offboarded-coexistence-clients/)
- **Throughput:** numbers used with both the app and Cloud API have a fixed 20 messages per second. Normal Cloud API numbers default to 80 per second — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/); [Meta Throughput](https://developers.facebook.com/documentation/business-messaging/whatsapp/throughput/)
- The Deregister API cannot be used on a number that is active on both Cloud API and the app — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)
- In 2026 a Tech Provider opened a thread titled "MASSIVE Coexistence Portfolio Restrictions" on Meta's developer forum. I could not read its content — [Meta developer forum](https://developers.facebook.com/community/threads/891379180714484/)

**Pricing and the customer service window under coexistence**
- Messages the business sends from the WhatsApp Business app "will continue to be free". Messages sent through Cloud API follow Cloud API pricing — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)
- Messages sent from the app are not subject to the customer service window. They do not create, extend or affect Cloud API windows or pricing. A window opens only when the user messages after the business is on Cloud API — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)

**Provider support for coexistence (details in section 4)**
- Documented by the provider itself:
  - 360dialog — [docs](https://docs.360dialog.com/docs/resources/phone-numbers/coexistence)
  - Gupshup — [docs](https://bizgate-docs.gupshup.io/docs/what-is-coexistence)
  - Infobip — [docs](https://www.infobip.com/docs/whatsapp/manage-integration/coexistence)
  - WATI — [help](https://support.wati.io/en/articles/11822421-onboarding-to-whatsapp-coexistence-coex-via-wati)
  - Z-API Omni, as reported by a third party — [ZapClaw](https://zapclaw.app/zapclaw-vs-z-api.html)
- **Twilio is unconfirmed:**
  - A competitor's article says "Twilio & Gupshup don't support WhatsApp Coexistence". Gupshup's own docs contradict that claim for Gupshup — [Chakra](https://chakrahq.com/article/whatsapp-coexistence-chakra-twilio-migrate-change)
  - Twilio's sender-registration guidance, as summarized by search, says a number registered on WhatsApp or the WhatsApp Business app must have that account deleted before it can be used with Twilio. That is the classic migration, not coexistence — [Twilio Self Sign-up](https://www.twilio.com/docs/whatsapp/guided-onboarding)

### Inferences
- Coexistence is the official route that matches the owner's wish: keep the same number and keep the phone app (manual chats and history) while the barbershop's own system sends the automated messages. Staff can keep typing replies on the phone at no Meta cost.
- Practical risks for a non-technical owner:
  1. **The phone app must be opened at least every ~13 days.** Plan for the shortest interval reported. If this lapses, the API link can break and automated reminders and billing notices stop until someone reconnects it. A weekly habit or alarm on the main phone is a simple safeguard.
  2. **Broadcast lists stop working.** Existing lists become read-only. Any future promotional blast would have to be a paid marketing template at about R$0.32 each (section 2).
  3. **Some features are lost on 1:1 chats.** Disappearing messages, view-once and live location are turned off.
  4. **WhatsApp for Windows** can no longer be used as a linked device. Other companions can be re-linked.
- "Direct with Meta, no provider" plus coexistence is not simple. Meta requires the onboarding party to be a Solution Partner or Tech Provider. So either the barbershop's developer registers as a Tech Provider, which likely involves a Meta app, business verification and app review (not verified in this session), or the barbershop uses a provider's coexistence signup.
- The 20 messages-per-second cap is irrelevant at ~270 messages/day.
- An existing, actively used number should meet the "about 7 days of use" expectation. It must not currently be linked to the Meta Business Suite inbox or use the app's paid marketing-messages feature.

### Gaps
- I could not read Meta's coexistence page or its current country list. Brazil's availability rests on several consistent third-party 2026 sources, not on the primary source.
- I found no official minimum usage period, and the exact keep-alive rule (13 or 14 days) was not confirmed from Meta's own text.
- I could not confirm whether business verification is required for coexistence, or how the display name is reviewed or kept. One provider only advises keeping the existing business name.
- The content of the 2026 forum thread on "coexistence portfolio restrictions" is unknown. So is the meaning of the cross-border error 130497 report.
- Coexistence support by Twilio, Blip, Zenvia and Sinch is unconfirmed.

## 2. Pricing in Brazil as of December 2026 and the monthly Meta cost for about 8,000 messages/month (~270/day)

### Takeaway
Since 1 Oct 2026, Meta charges about R$0.035 (US$0.0068) per utility, authentication or service message in Brazil and R$0.3217 (US$0.0625) per marketing message (BRL billing optional since 1 Jul 2026); utility templates are no longer free inside the 24-hour window, and only the first 1,000 free-form service messages per number per month are free. About 8,000 messages/month as utility templates therefore cost about R$280 (about R$314 if billed in USD), and a mix with about 10% marketing about R$509 (about R$571 if billed in USD).

### Cited Findings
**Pricing model and the 2026 changes (Meta official documentation)**
- The older conversation-based pricing is marked "Deprecated". Pricing is now per message — [Meta: Conversation-based pricing (Deprecated)](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/conversation-based-pricing.md)
- **Changes from 1 Oct 2026:**
  - Service messages (free-form replies inside the 24-hour customer service window, free since November 2024) become billable. Each business phone number gets a free tier of 1,000 service messages per month. Businesses with no payment method on file lose delivery once the free tier is used up — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)
  - Utility template messages sent inside an open customer service window had been free since 1 Jul 2025. They become chargeable again — [Meta: Upcoming pricing updates for Meta Business Agent, service and utility messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/non-template-messages)
  - Service-message rates equal each market's utility/authentication rate, and service messages have no volume tiers — [Meta non-template messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/non-template-messages.md)
  - The October rate card updated 40 rates, mostly by moving markets to standalone pricing. Utility and authentication rates changed in 12 markets (8 increases, 4 decreases) — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)
  - Exemptions: eligible government and non-profit organizations keep free service messages beyond the free tier. AI Providers are excluded and have their own pricing policy — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/); [Meta AI Providers pricing policy](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers.md)
  - The same logic applies to the Groups API — [Meta Groups API pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/pricing/)
  - A "max price" setting for marketing messages entered open beta on 1 Oct 2026 — [Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/marketing-messages/pricing)
- **Change from 1 Jul 2026:** marketing rates changed in 4 markets (3 increases, 1 decrease) — [Meta changelog](https://developers.facebook.com/documentation/business-messaging/whatsapp/changelog)
- Developers objected on Meta's forum to charging for in-window replies — [Meta developer forum](https://developers.facebook.com/community/threads/1328420532772816/)

**BRL billing**
- BRL rate cards launched on 1 Jul 2026, with BRL list rates and BRL volume tiers published as CSV and PDF downloads — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)
- Who can open a BRL messaging account: Solution Providers and directly integrated businesses whose Sold-To country in Billing Hub is Brazil — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)
- Charges from a BRL account are invoiced in BRL by Meta's Brazilian entity, Facebook Brasil — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)
- A Currency Migration API can clone an existing WABA into a new WABA with a different currency or payment method — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)
- Other BRL items: the Calling API has a BRL rate card effective 1 Jul 2026. In Brazil the Meta Business Agent account is BRL-only (billed in BRL when paid by card, in USD when invoiced) — [Meta Calling API pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/calling/pricing); [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)

**Brazil per-message rates**
- Meta's own example uses a utility and authentication rate of 0.68 US cents (US$0.0068) per message delivered to users in Brazil, "as of July 1, 2026". The search summary did not say which Meta pricing page the example is on — [Meta: non-template messages](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/non-template-messages); [Meta: AI Providers pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers.md)
- Rates in BRL, effective 1 Oct 2026, from third-party sources. One source says the BRL table was already in force from July. The figures are consistent across sources:

  | Category | BRL | USD |
  |---|---|---|
  | Marketing | R$0.3217 | US$0.0625 |
  | Utility | R$0.0350 | US$0.0068 |
  | Authentication | R$0.0350 | US$0.0068 |
  | Service, after 1,000 free per month | R$0.0350 | US$0.0068 |

  Sources: [ACP-24 KB](https://kb.acp-24.com/pt/whatsapp-business-api-precos-2026/); [Agilize (post on the 01/10/2026 changes)](https://agilize.app/blog/whatsapp-business-api-oficial-em-2026-precos-por-mensagem-regras-e-como-funciona-a-partir-de-01-10-2026); [Wizebot](https://wizebot.com.br/custo-por-mensagens); [ConnectWeek](https://www.connectweek.com.br/artigo/custo-whatsapp-business-api-2026); [Cubo Suite](https://blog.cubosuite.com.br/z-api-custo-por-mensagem-vs-api-oficial/)
- A 47-market study says a marketing message in Brazil costs 9.2 times a utility message (R$0.3217 vs R$0.035) — [PinkApp](https://www.pinkapp.com/estudos/custo-whatsapp-api-por-pais)
- An older USD snapshot shows marketing US$0.0625, utility US$0.0068 and service US$0. The service figure is outdated since 1 Oct 2026 — [MarTechCost](https://martechcost.com/whatsapp-pricing/brazil)
- Some BRL figures do not match the October 2026 card and look outdated:
  - R$0.35 marketing and R$0.21 utility — [GeekAcademy](https://blog.geekacademy.site/blog/whatsapp-business-api-custo-brasil)
  - R$0.31–0.38 marketing — [Nicechat](https://www.nicechat.com.br/blog/custo-whatsapp-business-api-quanto-custa)
  - R$0.04–0.05 utility — [MessageCentral](https://www.messagecentral.com/en-in/blog/whatsapp-business-api-pricing-brazil)

**Volume tiers**
- Meta says tiers are specific to each market and category, and it publishes BRL volume tiers alongside the rate card — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)
- The sources conflict on Brazil:
  - [Chat2Desk](https://chat2desk.com.br/preco-whatsapp-business-api/) says utility and authentication discounts run from 5% to 25%, starting above 250,000 utility messages (or 500,000 authentication messages) a month.
  - [WhAutomate](https://whautomate.com/whatsapp-business-api-pricing-brazil) says Brazil has no volume tiers.
  - Another guide in the results says the rate falls to R$0.0263 at the top tier, which is about 25% off R$0.035.
  - None of the sources give a volume discount for marketing.

**Exchange rate**
- The dollar closed at R$5.7733 on 14 Dec 2026, up 0.40% on the day and 5.18% for the year — [Terra](https://www.terra.com.br/economia/dolar-acompanha-exterior-e-fecha-sessao-em-alta-ante-o-real,d9f50f6384353921d6070932937a9df5868bz923.html); [Diário do Comércio](https://diariodocomercio.com.br/financas/dolar-fecha-sessao-em-alta)

### Inferences
**Monthly Meta cost (my calculations from the cited rates; Meta fees only, no provider fees)**

| Scenario | Messages/month | Meta cost with the BRL card | Meta cost with the USD card at R$5.7733 |
|---|---|---|---|
| A. All utility templates (confirmations, reminders, billing notices) | about 8,000 utility | 8,000 × R$0.035 = **R$280.00** | 8,000 × US$0.0068 = US$54.40 ≈ **R$314.07** |
| B. About 10% marketing | 7,200 utility + 800 marketing | R$252.00 + R$257.36 = **R$509.36** | US$48.96 + US$50.00 = US$98.96 ≈ **R$571.33** |
| C. Risk case: all templates reclassified as marketing | 8,000 marketing | **R$2,573.60** | US$500.00 ≈ R$2,886.65 |
| Extra service (free-form) replies beyond the free 1,000 | per 1,000 extra | R$35.00 | US$6.80 ≈ R$39.26 |

- **The BRL card is about 11% cheaper at today's exchange rate.** Both BRL figures imply about R$5.147 per dollar (0.3217 ÷ 0.0625 and 0.035 ÷ 0.0068). At the market rate of R$5.7733, paying in BRL is about 11% cheaper than paying the USD card, but only if the account (or the provider's credit line) is billed in BRL.
- **How many messages can fall inside free windows (after 1 Oct 2026):**
  - **Utility templates inside the 24-hour window:** no longer free, so there is no saving.
  - **Free-form service messages inside an open window:** the first 1,000 per number per month are free. A confirmation sent within 24 hours of the customer messaging on WhatsApp could be sent free-form instead of as a template. So at most about 1,000 of the 8,000 could be free, a maximum saving of about R$35/month.
  - **In practice the free 1,000 will mostly go to the system's replies** after customers tap buttons, for example offering new time slots after "Remarcar".
  - **Reminders and billing notices are normally always paid templates.** Reminders sent a day or a few hours before, and monthly billing notices, usually go out when no window is open.
  - **Replies typed by hand in the WhatsApp Business app** (under coexistence) cost nothing.
  - **Realistic Meta bill:**
    - Scenario A: about R$280–330/month, i.e. R$280 for the templates plus roughly R$0–50 for automated service replies beyond the free 1,000. The extra depends on how many customers interact.
    - Scenario B: about R$510–560/month.
- **Volume discounts:** if Brazil has utility tiers, they start far above this volume (250,000+ a month), so they are irrelevant here.
- **Biggest cost risk: reclassification.** If a "billing notice" or "reminder" template contains anything promotional, Meta treats it as marketing at about 9.2 times the price (scenario C).
- **Older articles are outdated on this point.** Any article written before October 2026 that says "utility inside the window is free" or "service messages are free" is out of date.

### Gaps
- I could not open Meta's official BRL CSV or PDF. The BRL per-message figures come from several consistent third-party Brazilian sources and agree with Meta's own US$0.0068 example. One source dates the BRL card from July rather than October, but both give the same values.
- Not researched:
  - whether Facebook Brasil's BRL invoices include or add Brazilian taxes;
  - whether paying the USD card with a card incurs IOF (Brazil's financial-transactions tax) or bank spreads.
- Unknown: whether each provider bills Meta fees in BRL or in USD/EUR, and at what exchange rate.
- The exact Brazil utility volume tiers are unconfirmed, though they are irrelevant at this volume.
- I found no source on free entry points (for example, conversations started from click-to-WhatsApp ads) under the 2026 rules.

## 3. Templates, buttons, webhooks, messaging limits, quality, verification and the 2026 identity changes (usernames and business-scoped user IDs)

### Takeaway
The use case fits strictly non-promotional "utility" templates (appointment confirmations and reminders, payment-due notices) with Confirmar / Remarcar / Cancelar quick-reply buttons and a payment-link URL button; anything promotional gets approved or reclassified as marketing at about 9 times the price. A new business portfolio can only message 250 unique users in 24 hours, so business verification (which raises the limit to 2,000) is in practice needed for ~270/day, and since April 2026 webhooks carry business-scoped user IDs (BSUIDs) that the system should store alongside the phone number, which can be missing for customers who adopt a username.

### Cited Findings
**Template categories, approval and reclassification**
- A utility template must be non-promotional and either tied to a user request or transaction, or essential to the user. Templates with mixed content, such as an order update that includes a promotion, count as marketing — [Meta: Template categorization](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization)
- Since 9 Apr 2025, a template submitted as utility but judged to be marketing is approved as MARKETING — [Meta: Template categorization](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization)
- Approved templates can be recategorized later. Meta gives 1 day's notice before changing a template to marketing, and the change is instant for accounts that have received a misuse warning — [Meta: Template categorization](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization)
- The `template_category_update` webhook reports these category changes — [Meta webhook reference](https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/template_category_update/)
- Enforcement for misuse comes in tiers — [Meta: Template categorization](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-categorization); [Meta changelog](https://developers.facebook.com/documentation/business-messaging/whatsapp/changelog):
  - rate limiting of utility volume;
  - a "utility restriction" that recategorizes all of the account's approved utility templates as marketing;
  - a restriction at business-portfolio level;
  - API error 131064 when an account exceeds its limit because of classification violations.

**Buttons and template components**
- There are two kinds of predefined buttons. Call-to-Action buttons call a phone number or open a website. Quick Reply buttons let the customer "return a simple text message" — [Meta: Interactive message templates](https://developers.facebook.com/docs/whatsapp/api/messages/message-templates/interactive-message-templates)
- Quick-reply and URL button labels can have at most 25 characters. A URL button can end in a variable, for example `.../{{1}}`, filled with a different value for each message. Meta's custom marketing template docs say quick-reply labels use alphanumeric characters only — [Meta: Template components](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/components.md); [Meta: Custom marketing templates](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/marketing-templates/custom-marketing-templates/)
- Button types can be mixed. A documented example has an image header, a body with 3 named parameters, a footer and 3 buttons (URL, phone number and quick reply) — [Meta: Template components](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/components.md)
- Template time-to-live can be configured — [Meta: Configure message time-to-live](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/time-to-live)
- Meta keeps a Template Library page; its contents were not checked — [Meta: Template Library](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-library.md)

**Quality rating**
- Each template has a quality score: GREEN, YELLOW, RED or UNKNOWN — [Meta Graph API: message_templates](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)
- Moving up a messaging-limit level requires high-quality messages across all numbers and templates (see below). The automatic throughput upgrade requires a quality rating of Medium or higher — [Meta: Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits.md); [Meta: Throughput](https://developers.facebook.com/documentation/business-messaging/whatsapp/throughput/)

**Messaging limits for new numbers and how they increase**
- Limits apply to the whole business portfolio, not to each phone number. If a portfolio has several numbers, one of them can use up the portfolio's entire capacity — [Meta: Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits.md)
- **Starting level:** a new portfolio has a limit of 250. It rises to 2,000 when the business is verified, or after sending to 2,000 unique users within 30 days with high-quality templates — [Meta: Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits.md)
- **Higher levels:** 10,000, then 100,000, then unlimited. Each step requires high-quality messages and having used at least half of the current limit in the last 7 days — [Meta: Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits.md)
- The 3 Apr 2026 changelog entry made limits portfolio-based and set the first increase to 2,000 instead of 1,000. The old `messaging_limit_tier` field is deprecated in favour of `whatsapp_business_manager_messaging_limit` — [Meta changelog](https://developers.facebook.com/documentation/business-messaging/whatsapp/changelog); [Meta: Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits.md)
- **Throughput:** 80 messages per second by default, up to 1,000 with an automatic upgrade. A separate "pair" limit allows 1 message every 6 seconds to the same user — [Meta: Throughput](https://developers.facebook.com/documentation/business-messaging/whatsapp/throughput/)
- An account-model update rolled out from 23 Sep 2026 and reached all businesses by mid-October 2026. Limits stay at portfolio level under it — [Meta: Updates to WhatsApp Business accounts](https://developers.facebook.com/documentation/business-messaging/whatsapp/account-model-evolution)

**Business verification and display name**
- Business verification raises the messaging limit from 250 to 2,000 — [Meta: Messaging limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/messaging-limits.md)
- Sources on the display name were thin. For coexistence onboarding, one provider advises keeping the existing business account name — [WATI help](https://support.wati.io/en/articles/11822421-onboarding-to-whatsapp-coexistence-coex-via-wati)

**Usernames and business-scoped user IDs (2026)**
- Since early April 2026, Cloud API webhooks have included a business-scoped user ID (BSUID) — [360dialog: Usernames & BSUID](https://docs.360dialog.com/docs/resources/phone-numbers/usernames-and-bsuid); [Infobip](https://www.infobip.com/docs/whatsapp/manage-integration/usernames-and-user-ids)
  - It is scoped to a business portfolio, so the same person has a different BSUID for each portfolio. The format is a country code, a dot and an ID, e.g. "IN.13491208655302741918".
  - It appears in the fields `user_id`, `from_user_id` and `recipient_user_id`, on every inbound message.
- Vendors say coexistence setups also receive BSUIDs and can send to them — vendor docs in the same result set ([360dialog](https://docs.360dialog.com/docs/resources/phone-numbers/usernames-and-bsuid); [Dualhook](https://dualhook.com/docs/contacts-bsuid))
- **When the phone number disappears:** per one vendor source, once a user enables a username, their phone number is left out of webhooks. The exceptions are when the business and the user messaged or called each other in the last 30 days, or when the number is in the business's contact book — vendor docs in the same result set ([Dualhook](https://dualhook.com/docs/contacts-bsuid); [360dialog](https://docs.360dialog.com/docs/resources/phone-numbers/usernames-and-bsuid); [Infobip](https://www.infobip.com/docs/whatsapp/manage-integration/usernames-and-user-ids))
- **Sending:** since July 2026 the API accepts a BSUID instead of a phone number as the recipient — vendor sources above
- **Timeline:** the sources differ — [Twilio changelog](https://www.twilio.com/en-us/changelog/whatsapp-usernames--new-business-scoped-user-id--bsuid--field-re); [ChatMitra](https://chatmitra.com/blog/whatsapp-username/); [Meseji](https://meseji.app/blog/whatsapp-usernames-for-business-2026-discovery-bsuids-the-crm-checklist):
  - Twilio says the BSUID field is required starting June 2026;
  - one source says businesses could reserve usernames from 29 Jun 2026;
  - another says the global rollout went country by country from July to September 2026.
- A user who changes their number gets a new BSUID. Meta then sends a system webhook that carries both the new and the previous ID — vendor docs ([360dialog](https://docs.360dialog.com/docs/resources/phone-numbers/usernames-and-bsuid); [DEV Community](https://dev.to/wapgrowai_org/whatsapp-usernames-will-break-your-phone-keyed-contacts-migrating-to-business-scoped-user-ids-11cp))

### Inferences
**Illustrative utility template drafts in PT-BR.** These are my own drafts, not Meta-approved. Variables are shown as {{n}}, and every button label is 25 characters or fewer. The text avoids promotional words such as "promoção", "desconto", "aproveite" and "novidade", so the templates are less likely to be judged marketing:
1. `confirmacao_agendamento` (utility): "Olá, {{1}}! Seu horário está marcado para {{2}} às {{3}} com {{4}}. Toque em uma opção abaixo." Quick replies: **Confirmar** / **Remarcar** / **Cancelar**.
2. `lembrete_agendamento` (utility): "Lembrete: {{1}}, seu horário é amanhã, {{2}}, às {{3}}. Você confirma sua presença?" Quick replies: **Confirmar** / **Remarcar** / **Cancelar**.
3. `aviso_vencimento_plano` (utility): "Olá, {{1}}. A mensalidade do seu plano {{2}}, no valor de R$ {{3}}, vence em {{4}}. Para pagar, toque no botão abaixo." URL button **Pagar agora** → `https://<site-da-barbearia>/pagar/{{1}}` (dynamic suffix = payment/charge ID).
4. `mensalidade_em_atraso` (utility): "Olá, {{1}}. Não identificamos o pagamento da mensalidade do plano {{2}} (R$ {{3}}), vencida em {{4}}. Se já pagou, desconsidere esta mensagem." URL button **Pagar agora**, plus quick reply **Falar com a barbearia**. Whether a utility template may mix URL and quick-reply buttons is not verified; Meta's documented example mixes them.

**How replies reach the system.** When a customer taps a quick reply, the tap reaches the system as an inbound message on the messages webhook and opens a 24-hour window. Any automatic follow-up, such as available times after "Remarcar", is then a service message: free up to 1,000 a month, then R$0.035 each. Standard Cloud API behaviour is that delivery statuses (sent, delivered, read, failed) also arrive on the webhook, so the system can mark who received or read a reminder. I could not re-check the webhook reference in this session.

**Messaging limit.** About 270 messages a day is above the 250 unique-users-per-24-hours limit of a new, unverified portfolio. Some days would be capped. Business verification, which uses the company's CNPJ (Brazilian company registration) documents, should be done before launch. It gives 2,000 a day, about 7 times the need. The organic path (2,000 unique users within 30 days with good quality) also works but is slower.

**Identifying customers.** Keep the phone number as the main key, because the business starts each conversation from a number the customer gave, and replies usually come within 30 days, so the number will normally be present. Also store the BSUID and handle inbound messages that arrive without a phone number, for example from customers who adopt a username or after a long gap.

**Quality.** Send only to customers who expect these messages and keep each message relevant, for example no repeated reminders. Low quality can block moving up the limit levels and, through misuse enforcement, push the templates into marketing pricing.

### Gaps
- I could not confirm the current display-name rules or the review process.
- Business verification steps and timelines for Brazilian companies (CNPJ) were not found.
- No source gave template approval times.
- The maximum number of buttons per template, and whether quick-reply and URL buttons can be mixed in utility templates, are not confirmed.
- Meta's own guidance on whether "payment due" notices with a payment link are always classed as utility was not retrieved. The general rule ("non-promotional and essential or requested") supports utility.
- I could not read the webhook payload and status reference.
- I could not confirm whether coexistence numbers simply share the portfolio's messaging limit.

## 4. Providers: Meta's Cloud API directly vs BSPs and Tech Providers active in Brazil

### Takeaway
Meta's Cloud API used directly is the cheapest route (only Meta's fees, about R$280/month for about 8,000 utility messages), but coexistence onboarding has to go through a Tech Provider or Solution Partner; API-first providers that document coexistence add little (Gupshup about US$0.001 per message ≈ R$46/month; 360dialog about €49 per number per month ≈ R$304), while Twilio adds about US$0.005 per message, inbound and outbound, and its coexistence support is unconfirmed. Brazilian omnichannel platforms (Zenvia, Blip) charge R$0.47–0.69 per sent message, which puts this volume in the thousands of reais per month.

### Cited Findings
**Meta's Cloud API directly (no provider)**
- Directly integrated businesses whose Sold-To country is Brazil can open BRL messaging accounts, invoiced by Facebook Brasil — [Meta pricing](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/)
- Coexistence onboarding must be done by a Solution Partner or Tech Provider through Embedded Signup — [Meta coexistence doc](https://developers.facebook.com/documentation/business-messaging/whatsapp/embedded-signup/onboarding-business-app-users/)
- ISVs (software vendors building on the platform) join Meta's Tech Provider program and onboard customers through Embedded Signup, as described in Twilio's guide — [Twilio: Tech Provider program](https://www.twilio.com/docs/whatsapp/isv/tech-provider-program); [Twilio integration guide](https://www.twilio.com/docs/whatsapp/isv/tech-provider-program/integration-guide)

**360dialog (Germany; API-first BSP)**
- **Fees:** a flat monthly fee per number, with Meta's fees passed through on top.
  - Entry plan: €49 per number per month in one source, US$59 in another — [Mark360](https://mark360.ai/blog/whatsapp-api-pricing-comparison-providers-2026); [Auto-Act](https://auto-act.com/whatsapp-api-provider-pricing/)
  - Higher tiers conflict between sources: Premium €99; Scale €500 or Advanced €249; Premium US$119; High Throughput US$299 — [Software Advice](https://www.softwareadvice.com/conversational-marketing/360dialog-profile/); [WABulkSend](https://wabulksend.com/360dialog-pricing); [apio.sh](https://apio.sh/apis/360dialog)
  - Each plan is priced per number — [WhatSetter](https://www.whatsetter.com/blog/whatsapp-api-providers-compared)
- **Markup:** sources say there is no markup on Meta's rates — [Spun](https://spun.com/alternatives/360dialog/); 360dialog's own blog argues for flat fees over markups — [360dialog blog](https://360dialog.com/blog/whatsapp-business-api-pricing-why-markup-on-messages-often-costs-you-more/). One source reports a 7% surcharge on marketing messages sent through the /messages endpoint instead of the Marketing Messages API; this is unconfirmed — [apio.sh](https://apio.sh/apis/360dialog)
- **Coexistence and API:** coexistence is documented, and webhook/BSUID documentation shows raw API access — [360dialog coexistence](https://docs.360dialog.com/docs/resources/phone-numbers/coexistence); [360dialog BSUID](https://docs.360dialog.com/docs/resources/phone-numbers/usernames-and-bsuid)

**Gupshup**
- **Fees:** US$0.001 per message on the self-serve plan, with Meta's fees billed at cost — [SetSmart](https://setsmart.io/blog/whatsapp-business-api-pricing)
- **Coexistence:** documented — [Gupshup docs](https://bizgate-docs.gupshup.io/docs/what-is-coexistence)
- **Comparison:** a 1,000-message test to Brazil cost about US$7.80 through Gupshup and about US$11.80 through Twilio, using older Meta rates (service then US$0) — [PingMyUsers](https://pingmyusers.com/blog/whatsapp-business-api-pricing)

**Twilio**
- **Fees:** US$0.005 per message, inbound or outbound, plus Meta's template fees, plus US$0.001 for each failed message — [Kanal](https://getkanal.com/blog/whatsapp-business-api-providers-compared)
- **Coexistence:** unconfirmed. A competitor says Twilio does not support it — [Chakra](https://chakrahq.com/article/whatsapp-coexistence-chakra-twilio-migrate-change). Twilio's guidance, as summarized, says the WhatsApp account must be deleted for a number already on WhatsApp or the WhatsApp Business app — [Twilio Self Sign-up](https://www.twilio.com/docs/whatsapp/guided-onboarding)
- **API:** raw API and webhooks, including the June 2026 BSUID webhook field — [Twilio changelog](https://www.twilio.com/en-us/changelog/whatsapp-usernames--new-business-scoped-user-id--bsuid--field-re); [Twilio Senders API GA](https://www.twilio.com/en-us/blog/products/launches/launch-whatsapp-faster-with-twilio--senders-api-ga--plus-typing-)

**WATI**
- **Fees:** WATI uses its own per-message rate card above Meta's list rates. Plans start at €59/month billed annually — [SetSmart](https://setsmart.io/blog/whatsapp-business-api-pricing). For Brazil, one source lists R$369/month plus US$0.00918 per utility message — [PingMyUsers](https://pingmyusers.com/blog/whatsapp-business-api-pricing)
- **Coexistence:** supported, with onboarding and troubleshooting articles — [WATI onboarding](https://support.wati.io/en/articles/11822421-onboarding-to-whatsapp-coexistence-coex-via-wati); [WATI troubleshooting](https://support.wati.io/en/articles/11875544-troubleshooting-whatsapp-coexistence-signup-process-common-issues-and-how-to-resolve-them)

**Infobip**
- **Fees:** prices per message by category and country, quoted through sales — [Visito](https://www.visitoai.com/blog/twilio-whatsapp-alternatives)
- **Coexistence and API:** coexistence is documented (at most 4 coexistence WABAs per portfolio), as is BSUID handling — [Infobip coexistence](https://www.infobip.com/docs/whatsapp/manage-integration/coexistence); [Infobip BSUID](https://www.infobip.com/docs/whatsapp/manage-integration/usernames-and-user-ids)

**Sinch**
- **Fees:** not published, according to most sources. One lists Sinch Engage from US$99/month with 1,000 messages included, then US$0.05 per message — [TechCognate](https://www.techcognate.com/best-whatsapp-business-api-providers/); listed as unpublished by [PingMyUsers](https://pingmyusers.com/blog/whatsapp-business-api-pricing)

**Zenvia (Brazil), from third-party summaries**
- **Software plans** priced per user — [Nação Digital](https://nacao.digital/blog/whatsapp-business-api/); [ModoFluxo](https://modofluxo.com.br/blog/preco-da-api-do-whatsapp-em-6-provedores-custo-real-de-1000-mensagens):
  - Starter R$0 (1 user);
  - Specialist R$600/month (10 users);
  - Expert R$1,800/month (30 users);
  - Professional R$3,900/month (50 users).
- **Channel package:** from R$100/month.
- **Template messages:** R$0.55–0.47 each, depending on the package.
- **Service messages:** R$0.069–0.056 each, with the first 1,000 a month free.
- **Activation fee:** R$649 (Starter with WhatsApp, or Specialist), R$1,999 (Expert) or R$3,999 (Professional).
- A Specialist promotion at R$480 expired on 31 Oct 2026.
- One 2026 Brazilian guide in the results says Zenvia charges utility at the same price as marketing: 15,000 templates at R$0.47 ≈ R$7,050. The result set included [Flipdesk](https://www.flipdesk.com.br/blog/whatsapp-api-precos-tarifas-brasil-2026) and [RushCRM](https://rushcrm.com.br/blog/quanto-custa-api-oficial-whatsapp); attribution is uncertain.
- The summaries are ambiguous on whether Zenvia's per-message price includes Meta's fee or comes on top of it.

**Blip (Brazil), from third-party summaries**
- The official site does not publish plan prices; quotes come through sales — [Acionista](https://acionista.com.br/melhores-chatbots-de-whatsapp-para-envio-demensagens-em-massa-no-brasil-em-2026/); [Nação Digital](https://nacao.digital/blog/whatsapp-business-api/)
- Reported figures:
  - Blip Go Essencial: R$299/month with 100 sends, or R$389/month with R$0.69 per extra send in another source;
  - Plus plan: R$1.40 per extra conversation;
  - Meta's fee is said to be included.

**Z-API (Brazil)**
- **Classic Z-API is unofficial.** It connects by QR code like WhatsApp Web, and Z-API's own documentation calls this an unofficial connection — [ZapClaw](https://zapclaw.app/zapclaw-vs-z-api.html). Prices:
  - Ultimate: R$99.99 per instance per month;
  - Partner: from R$89.99 per instance for 10 or more instances;
  - no per-message fee.

  Sources: [TudoPraWhats](https://tudoprawhats.com.br/z-api); [Wafly](https://wafly.com.br/comparativos/); [Z-API blog](https://z-api.io/blog/en/official-whatsapp-api-vs-z-api-differences-costs-and-risks-in-2026/)
- **Z-API Omni is official.** It uses Meta's official API with coexistence and is billed per channel. I found no price — [ZapClaw](https://zapclaw.app/zapclaw-vs-z-api.html)

### Inferences
**Estimated total monthly cost by option (my calculations)**

Meta's fees come from section 2. Unless noted, the BRL card is used; the USD alternative uses R$5.7733/US$ and €1 = R$6.20. Developer and hosting costs for the webhook receiver are not included.

| Option | Provider fee used | A: about 8,000 utility/month | B: 7,200 utility + 800 marketing | Coexistence | Raw API + webhooks for its own system |
|---|---|---|---|---|---|
| Meta Cloud API direct (BRL account) | none | **≈ R$280** | **≈ R$509** | Only through a Tech Provider or Partner signup | Yes (it is the API) |
| Gupshup self-serve | US$0.001/msg ≈ R$46 | ≈ R$326 (BRL Meta) to R$360 (USD Meta) | ≈ R$556–618 | Yes (docs) | Yes (API product; specifics not re-verified) |
| 360dialog entry plan | €49 ≈ R$304/month (or US$59 ≈ R$341) | ≈ R$584–655 | ≈ R$813–912 | Yes (docs) | Yes (API-first; webhook docs) |
| Twilio | US$0.005 per message, in and out | ≈ R$545 (outbound only) to R$603 (with about 2,000 inbound replies, my assumption) | ≈ R$802–860 | Unconfirmed / contested | Yes |
| WATI (Brazil plan per one source) | R$369 + US$0.00918 per utility message (WATI's own rate) | ≈ R$793 | Not computable (WATI's Brazil marketing rate not found) | Yes | Not verified |
| Sinch Engage (one source) | US$99 incl. 1,000 msgs + US$0.05 each after | ≈ R$2,592 (unverified) | about the same | Unknown | Not verified |
| Zenvia | R$0–600 plan + R$100 channels + R$0.47–0.55 per template | ≈ R$3,860–5,100, plus R$649 activation | about the same (same template price) | Unknown | Not verified |
| Blip Go | R$299–389 + R$0.69 per extra send | ≈ R$5,750–5,840 (unverified; sales quote likely) | about the same | Unknown | Not verified |
| Infobip | sales quote | ? | ? | Yes (docs) | Yes |
| Z-API classic (**not the official API**) | R$99.99/instance | R$99.99 (no per-message fee) | R$99.99 | Not applicable (unofficial QR/Web session) | Yes, but unofficial, with a ban risk |

- **Fit for this use case.** Own system, mostly utility templates, about 8,000/month: direct Cloud API, Gupshup or 360dialog keep the total around R$300–650/month. Brazilian omnichannel platforms charge 13–20 times Meta's utility rate per message, which costs thousands per month at this volume. They make sense only if the owner wants their ready-made inbox and chatbot tools instead of a custom system.
- **Getting coexistence when going direct.** The barbershop needs a partner-run Embedded Signup or must have its developer become a Tech Provider. A low-fee API-first provider that documents coexistence (Gupshup, 360dialog, Infobip) is the simplest compliant path for keeping the number.
- **Currency.** Whether the provider bills Meta's fees in BRL or in USD/EUR moves the Meta part by about 11% at today's exchange rate.

### Gaps
- I could not open any official provider price page. All provider prices come from third-party comparisons, sometimes with conflicting tiers, and must be confirmed with the vendor before contracting.
- Coexistence support by Twilio, Blip, Zenvia and Sinch is unconfirmed.
- Unknown: whether 360dialog, Gupshup or the others pass Meta's fees through in BRL, and at what exchange rate.
- Unknown: whether Gupshup's US$0.001 self-serve plan is open to Brazilian businesses and has any minimum monthly fee.
- WATI's Brazil marketing rate and API access level were not found.
- Z-API Omni prices were not found.
- The cost of hosting a webhook endpoint for the barbershop's system was not researched.

## 5. Restrictions relevant later: Meta's 2026 AI-chatbot policy and marketing-message frequency caps

### Takeaway
Meta's 2026 Business API terms bar general-purpose AI-chatbot providers, but Brazil (+55) is carved out under a preventive measure by CADE (Brazil's competition authority), upheld by its tribunal on 4 Mar 2026 with the final ruling still pending, and a business's own booking or billing assistant is not the target of the ban. Marketing templates are subject to undisclosed per-user frequency caps (error 131049) that do not apply to utility templates.

### Cited Findings
**AI-chatbot policy**
- In October 2025, WhatsApp changed its Business Solution terms to bar general-purpose AI chatbots (e.g., ChatGPT, Perplexity, Copilot) from the Business API, effective in 2026 — [TechCrunch, 18 Oct 2025](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform); [Gulf News](https://gulfnews.com/technology/no-more-chatgpt-and-perplexity-on-whatsapp-meta-bans-major-ai-chatbots-from-2026-1.500316016); [TechRadar](https://www.techradar.com/ai-platforms-assistants/apple-intelligence/meta-is-kicking-chatgpt-and-copilot-out-of-whatsapp-and-forcing-everyone-to-use-its-unpopular-ai-chatbot-instead)
- In January 2026, CADE ordered Meta to suspend the policy and opened an investigation into whether it is anticompetitive — [TechCrunch, 13 Jan 2026](https://techcrunch.com/2026/01/13/brazil-orders-meta-to-suspend-policy-banning-third-party-ai-chatbots-from-whatsapp)
- Meta then told developers they did not have to notify users with Brazilian numbers or stop serving them, so Brazil was excluded from the ban, as Italy had been — [TechCrunch, 15 Jan 2026](https://techcrunch.com/2026/01/15/after-italy-whatsapp-excludes-brazil-from-rival-chatbot-ban)
- A court suspended CADE's measure days later. On 4 Mar 2026, CADE's Tribunal unanimously rejected Meta's appeal and upheld the preventive measure. This suspends the new terms in Brazil until the final judgment; Meta had 5 calendar days to comply — [Viva/Broadcast](https://viva.com.br/tecnologia/cade-mantem-decisao-que-obriga-meta-a-liberar-chatbots-de-ia-no-whatsapp.html)
- CADE's General Superintendence issued an infraction notice, finding that Meta's separate pricing policy for AI providers reproduced the exclusionary effects of the ban — [Viva/Broadcast](https://viva.com.br/tecnologia/cade-mantem-decisao-que-obriga-meta-a-liberar-chatbots-de-ia-no-whatsapp.html); [Guia de TI](https://guiadeti.com.br/noticias/cade-abre-processo-meta-restricoes-ias-whatsapp/); [Meta: AI Providers pricing policy](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing/ai-providers.md)
- Status in December 2026: no final decision. The General Superintendence will recommend a sanction or closure, then the Tribunal decides. The EU and Italy also opened investigations — [Painel Político (Dec 2026)](https://painelpolitico.com/whatsapp-fecha-para-ias-rivais-menos-no-brasil); [Guia de TI](https://guiadeti.com.br/noticias/cade-abre-processo-meta-restricoes-ias-whatsapp/)
- Meta says that where it is legally required to make AI chatbots available through the API, it is updating its terms and pricing. Meta also argues that WhatsApp is not a distribution channel for chatbots — [Painel Político](https://painelpolitico.com/whatsapp-fecha-para-ias-rivais-menos-no-brasil)

**Marketing frequency caps**
- Error 131049 ("not delivered to maintain healthy ecosystem engagement") is Meta's per-user marketing template limit, also called frequency capping — [Meta: Per-user marketing template message limits](https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/marketing-templates/per-user-limits/); [DEV Community](https://dev.to/duochatio/whatsapp-error-131049-explained-538a)
- **What counts:** each delivered marketing template counts toward the limit. Utility templates are not affected. Marketing messages sent while the customer has an open 24-hour window (because they replied) do not count — [DEV Community](https://dev.to/duochatio/whatsapp-error-131049-explained-538a); [Klaviyo](https://help.klaviyo.com/hc/en-us/articles/46890922548507)
- **Retries:** Meta's guidance is to wait at least 24 hours before resending. Klaviyo notes that repeated retries within 24 hours can block further attempts to that user for up to 24 hours — [Klaviyo](https://help.klaviyo.com/hc/en-us/articles/46890922548507)
- **Size of the limit:** the sources conflict. Klaviyo says it adapts to engagement over time. Vonage describes a fixed allowance of "one additional" marketing template per user — [Klaviyo](https://help.klaviyo.com/hc/en-us/articles/46890922548507); [Vonage](https://api.support.vonage.com/hc/en-us/articles/17270698783516-WhatsApp-Per-User-Marketing-Template-Messaging-Limits)
- A "max price" control for marketing messages entered open beta on 1 Oct 2026 — [Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/marketing-messages/pricing)

### Inferences
- An appointment and billing assistant for the barbershop's own customers is a business using automation or AI for its own service, not a "general-purpose AI provider". So the 2026 ban, and the separate AI-provider pricing, should not apply, even if an AI assistant is added later. Check the terms again if an LLM-based assistant is introduced. Brazil's carve-out rests on a provisional CADE measure, so the rules for AI providers could change after the final ruling.
- If the barbershop starts marketing later, some promotional messages will silently not be delivered because of per-user caps. Utility reminders and billing notices are unaffected, which is another reason not to mix promotions into them.

### Gaps
- I did not read the exact definitions and effective date in Meta's AI-provider terms, or the text of the Meta AI Providers pricing page. Reports describe the ban as taking effect in January 2026.
- The timing of CADE's final ruling is unknown.
- Meta does not publish the size of the per-user marketing limits, and sources conflict on it. I found no 2026-specific change to the caps.
