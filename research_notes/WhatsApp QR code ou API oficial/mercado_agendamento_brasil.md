# Market practice: how Brazilian booking platforms for barbershops and salons send automated WhatsApp messages (QR code on the shop's own number vs official API vs platform-owned number), as of December 2026

Method note (read first): research done on 2026-12-15 using web search only. Fetching full pages was blocked in this sandbox: ajuda.trinks.com, negocios.trinks.com and agendali.com.br failed DNS, and per the tool's instruction no further sites were fetched. To verify vendor pages directly, those hosts must be allowed in the session's network settings. Every finding below comes from the search engine's extracts and summaries of the cited pages, not from reading each page in full. Quotes are as the search tool surfaced them and may be partial or paraphrased. Vendor pages are marketing claims unless noted. No accounts, trials, logins or vendor contacts were used. Company phone numbers and emails that appeared in results are left out on purpose, and so are customer subdomains that carry a person's name.

## 1. Agenda Serviço: what its public pages say about WhatsApp (QR code, features, technology, bans, phone online, price)

### Takeaway
Agenda Serviço's public pages say reminders go out automatically "through your company's own WhatsApp", with a lead time the shop sets. An indexed admin-panel page shows a QR-code pairing flow ("your WhatsApp is connected, wait a few moments to finish syncing"), which means the shop's own number is linked the way WhatsApp Web is. No public statement turned up on the technology or provider behind it, ban risk, disconnections, or whether the phone must stay online. WhatsApp reminders appear as a feature of the paid plan with no per-message fee: R$99.90/month for one professional, on a page the search index dates to around early 2025.

### Cited Findings
- The site says the system integrates with the business's own WhatsApp number, so clients receive the messages "through your company's WhatsApp". It describes automatic reminders to cut no-shows, and an "activation" step after which messages start going out. The search index dates the page about 629 days before 2026-12-15, so around March 2025, and it is not confirmed as current. — [Agenda Serviço (agendaservico.link)](https://agendaservico.link/)
- A second Agenda Serviço site ("Site - Agenda Serviço") says the system "integrates with WhatsApp and sends the reminder automatically, with the advance time set by the user". It also lists subscription reports, commission splits and cash flow. The search index dates these pages about 630–680 days old, so roughly Feb–Mar 2025. — [Site - Agenda Serviço (aspay.com.br)](https://aspay.com.br/)
- An indexed admin-panel page of Agenda Serviço describes the connection step. The user brings the phone's reader close to the QR code until all corners fit, then sees a status that the WhatsApp is connected and should wait a few moments to finish syncing (search-summary paraphrase, not the exact Portuguese text). — Source: indexed page at `https://<customer-subdomain>.agendaservico.com/painel-adm/public/pages/agenda/agenda.php`. The subdomain is withheld because it is a private person's name.
- Price: R$99.90/month for one professional with no long-term contract, or R$815.18/year (about R$67.93/month) on the annual plan. The paid monthly plan lists "automatic WhatsApp reminders" as a feature. The page is about 629 days old and may be outdated. The exact page could not be confirmed, because the results mixed agendaservico.link and aspay.com.br. — [Agenda Serviço (agendaservico.link)](https://agendaservico.link/)
- The "QR code" in Agenda Serviço's booking terms is a **Pix payment QR**, not the WhatsApp connection. Customers must pay by the QR code, link or key generated at booking, and a booking awaiting payment is held as pending for 5 minutes and then cancelled automatically. — [Agenda Serviço terms page (agendaservico.com/setordedocumentos)](https://agendaservico.com/setordedocumentos)
- A competitor names Agenda Serviço among the existing booking pages salons and barbershops use, alongside Trinks, Booksy and AppBarber. This is evidence that it is a recognized market player. — [Fio (agendafio.app)](https://agendafio.app/)

### Inferences
- The flow is: scan a QR code shown in the panel with the phone, then wait for "syncing". That is the linked-device (WhatsApp Web) pattern that other vendors call "unofficial" (see S2 Agenda, Agende-me and Gendo in section 2). The plan also charges no per-message fee, which fits that model, because the official API bills per template message. Agenda Serviço most likely runs an unofficial QR-session gateway on the shop's own number. This is inferred and the vendor has not confirmed it.
- If so, the shop's phone has to keep WhatsApp active. WhatsApp requires opening the app on the primary phone at least every 14 days to keep linked devices (section 5). A dropped session would stop reminders without warning until someone re-scans. This comes from WhatsApp's rule and other vendors' docs (section 3), not from Agenda Serviço's own pages.
- The only WhatsApp use the public pages show is **appointment reminders** with a configurable lead time. Nothing public shows that Agenda Serviço uses WhatsApp for confirm-by-reply, subscription ("Assinatura") billing notices, birthday messages or marketing.

### Gaps
- No Agenda Serviço help page, FAQ, YouTube tutorial or terms text was found that names the technology or provider (Z-API, Evolution API, Baileys and so on), warns about bans, describes disconnections, or says the phone must stay online. The pages could not be read in full because fetching was blocked, so such text may exist.
- It is not confirmed whether the QR flow is an unofficial WhatsApp-Web session or Meta's official "coexistence" onboarding. To my knowledge, coexistence also has the business scan a QR code with the WhatsApp Business app, but that was not verified in this session. The "syncing" status and the lack of per-message fees point to the unofficial session.
- December 2026 prices are not confirmed, and it is unknown whether WhatsApp sending is unlimited or capped.
- No public evidence found on whether Agenda Serviço sends subscription billing reminders by WhatsApp.
- No Reclame Aqui page, Google Play or App Store listing, or user reviews for Agenda Serviço turned up in search. Searches for its name plus "reclamação", "termos" or "bloqueio" returned only other companies.

## 2. Other platforms: QR code (unofficial) vs official API vs platform-owned number; extra cost; confirm-by-reply; ban disclaimers

### Takeaway
The market splits three ways:
- **(a) Platform-owned number with paid credits.** The large platforms send from their own officially accredited number and sell credits: Trinks and AppBarber. Navalha says it uses a "managed WhatsApp", and Simples Agenda uses its own number for staff reminders.
- **(b) QR code on the shop's own number.** Smaller or cheaper systems link the shop's number by QR code. Sending is usually included in the plan or metered by a quota, and ban risk is often pushed onto the shop through terms or disclaimers. Examples: Agenda Serviço, Gendo ("Gendo Zap"), Simples Agenda (client confirmations), Agende-me, Agenda123, S2 Agenda, modo Gestor and Simplifica Agenda.
- **(c) Official Meta API sold as a safety feature.** A few sell the official API as protection against bans: Belasis (Oct 2026, WhatsApp Cloud API) and Agendos (via Twilio).

Booksy sends no automated WhatsApp reminders (SMS or push only, per its help center). Avec and BestBarbers do not publicly say how they send.

### Cited Findings

#### Summary table (details and sources in the bullets below)
| Platform | Automated WhatsApp method | Sender number | Extra cost for WhatsApp | Confirm by reply? | Risk statements found |
|---|---|---|---|---|---|
| Agenda Serviço | QR-code pairing (section 1) | Shop's own | Bundled in plan (R$99.90/mo, 1 professional, ~2025 page) | Not found | None found |
| Trinks | Official, "credenciado" WhatsApp Business number | **Trinks's own** | Paid add-on, credits (1 credit per client per day); price not public | Blog: "won't come" reply cancels the booking | Accreditation said to avoid spam classification |
| AppBarber | Automatic: central number "homologado na operadora". Manual: click-to-chat | **AppBarber/AppBeleza central** (auto); shop's (manual) | Prepaid WhatsApp credits, not in plan; unit price not public | Confirmation **link** (parameter 32) | Standard, non-editable templates |
| Simples Agenda | Client confirmations: QR code. Staff reminders: own number | Shop's (clients); Simples Agenda's (staff) | Plans from R$39.90/mo; WhatsApp add-on price not found | **Yes** (CONFIRMAR / CANCELAR) | Must accept a "termo de responsabilidade" |
| Gendo | "Gendo Zap" robot paired by QR in "Aparelhos conectados" | Shop's own | Monthly quota per plan plus paid packs (e.g., 200 msgs R$59/mo; 400 msgs R$80/mo) | Not confirmed | FAQ: stops when disconnected or over quota |
| Belasis | Official Meta WhatsApp Cloud API | Not stated | Not found | AI agent handles booking | Says QR and alternative WhatsApp Web connections expose numbers to blocking |
| Booksy | No automated WhatsApp found; SMS 24h before or push | n/a | Reminders free (SMS) | n/a | n/a |
| Avec | "Automatic confirmations straight to the client's WhatsApp"; Avec IA | Not disclosed | Not disclosed | AI reschedules or cancels | None found |
| BestBarbers | Push, SMS and WhatsApp reminders; WhatsApp AI agent | Not disclosed | AI agent sold separately; base plan from R$299/mo | Not found | Blog: keep bulk sends from shop number to ~20–30/day |

#### Trinks (platform-owned, accredited number; credits)
- The FAQ says sending happens "exclusivamente pelo número de WhatsApp da Trinks, que passou por todo o processo de credenciamento para evitar classificação como spam" (credenciado no WhatsApp Business). The Trinks WhatsApp only sends automatically; clients cannot book through it. Clients who opted out can opt back in by messaging "Voltar" to that number. — [Trinks Help: FAQ Rotina de Mensagens](https://ajuda.trinks.com/faq-rotina-de-mensagens-central-de-ajuda-do-trinks); [Trinks Help: WhatsApp na Trinks](https://ajuda.trinks.com/whatsapp-na-trinks)
- Consumption: one "automation" covers three messages (confirmation, reminder, review request) sent within 24 hours. It costs **1 credit per client per day** however many messages go out in that cycle. Credits come as a one-off pack or a monthly plan with a balance that renews each month. — [Trinks Help: Rotina de mensagens via WhatsApp](https://ajuda.trinks.com/rotina-de-mensagens-via-whatsapp); [Trinks Help: FAQ](https://ajuda.trinks.com/faq-rotina-de-mensagens-central-de-ajuda-do-trinks)
- The plans page shows the WhatsApp routine as an "Item adicional" (paid add-on) on every tier. Base plan figures in the extract were R$76 and R$110 for 1–2 professionals, unclear which is which. — [Trinks: Planos e Preços](https://negocios.trinks.com/planos/)
- A competitor's comparison with "preços de 11/11/2026" says the add-on's price does not appear on Trinks's plans page. — [ControleVC vs Trinks](https://controlevc.com.br/comparativos/trinks). Other comparisons give conflicting base prices: R$110/month for 1–2 professionals, versus from R$89/month (R$65/month annual). — [osite.dev: Tamarca ou Trinks](https://osite.dev/tamarca/tamarca-ou-trinks/); [Pronto vs Trinks](https://trypronto.app/pt/vs/trinks)
- Behavior described in the help center:
  - when enabled, the confirmation goes out 24h before the appointment;
  - bookings made after that window get no confirmation;
  - confirmation statuses are not visible in the app.
  
  A Trinks blog post claims that if the client replies they won't come, the system cancels the booking automatically. That claim appears only in marketing. — [Trinks Help: FAQ](https://ajuda.trinks.com/faq-rotina-de-mensagens-central-de-ajuda-do-trinks); [Blog Trinks: WhatsApp inteligente](https://blog.trinks.com/whatsapp-inteligente-o-segredo-para-mais-agendamentos-em-seu-negocio-de-beleza/) (which of Trinks's "WhatsApp inteligente" posts carries the auto-cancel claim is not verified)

#### AppBarber (central platform number; prepaid credits)
- Automatic sends go out from a central AppBarber/AppBeleza number "homologado na operadora", not from the barbershop's number. The help center calls the credits a limitation imposed by WhatsApp itself; they are bought in Perfil > Conta > aba WhatsApp. "Parameter 47" turns on automatic WhatsApp reminders and works only with a credit balance. "Parameter 32" adds a time-confirmation **link** to the reminder. Automatic messages use standard layouts that cannot be customized. — [AppBarber Help: Como compro créditos WhatsApp?](https://appbarber-appbeleza.zendesk.com/hc/pt-br/articles/5536479999373-Como-compro-cr%C3%A9ditos-WhatsApp-E-como-uso-essa-fun%C3%A7%C3%A3o-no-sistema)
- A separate, older article describes **manual** WhatsApp reminders at no extra cost. The user presses a button on the appointment, which opens the shop's WhatsApp Web in the browser (click-to-chat). The send is blocked if the client's number is wrong. — [AppBarber Help: Lembretes via WhatsApp](https://appbarber-appbeleza.zendesk.com/hc/pt-br/articles/360016638871-Lembretes-via-WhatsApp); [AppBarber Help: Mensagem de lembrete](https://appbarber-appbeleza.zendesk.com/hc/pt-br/articles/360026065451-Mensagem-de-lembrete-como-funciona)
- An AppBarber blog post from 2026-03-05 lists confirmation messages among its reminder features. — [AppBarber blog, 2026-03-05](https://blog.appbarber.com.br/2026/03/05/como-um-sistema-para-barbearia-pode-aumentar-seus-agendamentos/)
- Credit prices are not public. Competitor comparisons list packs for 100, 300 and 600 reminders, but the figures they give are inconsistent and possibly confused with plan prices (R$79.90 and R$109.90), so they are not reliable. Plans: R$79.90/month for 1 professional. Comparisons disagree on the higher tiers (R$109.90 or R$164.50 for 2–5). One says prices were checked on 01/12/2026. — [RobotiZap vs AppBarber (2026)](https://www.robotizap.com/alternativas/appbarber/); [EiCortei: quanto custa o AppBarber 2026](https://eicortei.com.br/blog/quanto-custa-o-appbarber); [Reservei vs AppBarber](https://reservei.app.br/vs/appbarber)
- One competitor (ZapCorte) wrongly says AppBarber has no native WhatsApp and reminds only by app notification or SMS. The AppBarber help center contradicts this. — [ZapCorte blog](https://blog.zapcorte.com.br/melhor-app-de-agendamento-para-barbearia-em-2026-mn4o4n2p)

#### Simples Agenda (QR code for client confirmations; own number for staff reminders)
- FAQ 88: to turn on automatic WhatsApp **confirmation to the client**, go to Configurações > WhatsApp and accept a **termo de responsabilidade**. This has to be done on a computer or tablet, because the QR code shows on screen and is scanned with the phone. **The number that scans becomes the sender.** Clients can reply **CONFIRMAR or CANCELAR**. — [Simples Agenda FAQ 88](https://www.simplesagenda.com.br/site/FAQ/index.php?cod_faq=88)
- FAQ 117: reminders **to the professional** need no QR code and are sent from **Simples Agenda's own number**. The QR code is needed only for client confirmations. — [Simples Agenda FAQ 117](https://www.simplesagenda.com.br/site/FAQ/index.php?cod_faq=117)
- FAQ 87: a "WHATSAPP ENVIADOS" report (Consultas > Análise) shows status per message, including "Falhou" for a wrong number or a client who opted out. — [Simples Agenda FAQ 87](https://www.simplesagenda.com.br/site/FAQ/index.php?cod_faq=87)
- Price: from R$39.90/month with 35 days free (barbershop page). — [Simples Agenda: sistema para barbearia](https://www.simplesagenda.com.br/site/sistema-para-barbearia.php)

#### Gendo (QR code, shop's own number, metered by quota and packs)
- The Help Center says the QR code is generated in Divulgação > Gendo Zap and scanned from WhatsApp's "Aparelhos conectados" (Linked devices). After that, "a conexão será efetuada entre o seu número e o robô". A blog post says Gendo Zap uses the salon's own WhatsApp number. — [Gendo: como conectar o Gendo Zap](https://www.gendo.com.br/artigo/como-conectar-o-gendo-zap); [Gendo: Gendo Zap](https://www.gendo.com.br/artigo/gendo-zap); [Gendo blog: WhatsApp para salão](https://www.gendo.com.br/blog-post/whatsapp-para-salao-como-manter-contato-com-clientes-sem-ser-invasivo)
- WhatsApp volume is metered. Landing pages say every plan includes 30 courtesy WhatsApp notifications and extra packs can be bought. Monthly quotas differ by page: 20/50/100/200 on one, 50/200/400/800 on another, 20 on the Básico plan on the homepage. Standalone packs: **200 messages for R$59/month (or R$480/year)** and **400 messages for R$80/month (or R$720/year)**. Page dates are unknown, and the cached pages conflict. — [Gendo: pacotes de lembrete WhatsApp](https://www.gendo.com.br/artigo/pacotes-de-lembrete-whatsapp); [Gendo landing page: lembretes barbearias](https://lp.gendo.com.br/lembretes-barbearias); [Gendo blog: planos](https://blog.gendo.com.br/planos.html); [Gendo promo](https://www.gendo.com.br/promo-gendo)
- Gendo claims WhatsApp reminders get about 4× more confirmations than SMS or e-mail. This is the vendor's own figure. — [Gendo landing page: lembretes barbearias](https://lp.gendo.com.br/lembretes-barbearias)

#### Belasis (official Meta Cloud API, marketed as protection against bans)
- A sponsored-style business-section article (Estado de Minas, Oct 2026) reports that Belasis operates on Meta's official WhatsApp Cloud API. The company says the official connection reduces blocking risk "de forma expressiva", and that "Ligações feitas por QR Code ou por versões alternativas do WhatsApp Web deixam o número mais exposto". — [em.com.br, Oct 2026](https://www.em.com.br/networking-e-negocios/2026/10/7520299-whatsapp-fora-do-canal-oficial-expoe-saloes-a-bloqueio-belasis-leva-ia-a-api.html); [Seu Melhor Dia: Belasis integra API oficial da Meta](https://seumelhordia.com/belasis-integra-api-oficial-da-meta-ao-atendimento-no-setor-de-beleza/)
- Belasis sends confirmations, automatic reminders and campaigns to win back lapsed clients "sempre dentro das regras da Meta". It launched an AI agent that books by WhatsApp 24h a day (14 Oct 2026). — [Aqui (uai.com.br)](https://aqui.uai.com.br/networking-e-negocios/mao-ocupada-e-whatsapp-apitando-belasis-coloca-ia-para-marcar-horario-no-salao/); [Circuito SF, 2026-10-14](https://circuitosf.com.br/2026/10/14/belasis-lanca-ia-que-atende-e-agenda-clientes-de-saloes-pelo-whatsapp-24-horas/)
- An older Belasis blog post mentions **SMS** reminders about 1h before the appointment. This may be outdated. — [Belasis: meus clientes esquecem os horários](https://www.belasis.com.br/en/meus-clientes-esquecem-os-horarios)

#### Booksy (no automated WhatsApp found)
- Global help center: booking reminders go out 24h before by **SMS**, free to the professional. Clients logged into the app get a push notification instead. This page is not Brazil-specific. WhatsApp appears only as a booking link and a shortcut that opens a chat with the client. — [Booksy Support: reminders](https://support.booksy.com/hc/en-us/articles/16463854228114-Does-Booksy-send-clients-reminders-of-their-upcoming-appointments); [Booksy Support: bookings from WhatsApp](https://support.booksy.com/hc/en-us/articles/28874825868690-How-to-take-bookings-from-WhatsApp); [Booksy What's New](https://biz.booksy.com/whats-new)
- Comparisons put Booksy Brazil at R$99.99/month plus taxes, with R$20/month per extra calendar. One lists automatic WhatsApp as "partial, depending on region". — [Agendali vs Booksy](https://agendali.com.br/comparar/agendali-vs-booksy/); [Reservei: melhores sistemas 2026](https://reservei.app.br/melhores-sistemas-de-agendamento-para-barbearia)

#### Avec (WhatsApp confirmations and AI; method not disclosed)
- Marketing pages say the system "envia notificações automáticas de confirmação de agendamento diretamente para o WhatsApp do cliente". Avec IA lets clients book, change or cancel by WhatsApp in real time, and offers a new date when a client cancels. No page found says whose number is used, whether it is the official API, or what it costs. — [Avec: negocios.avec.app](https://negocios.avec.app/); [Avec IA](https://negocios.avec.app/avec-ia); [Avec IA landing page](https://negocios.avec.app/lp-avec-ia); [Avec: sistema para barbearia](https://negocios.avec.app/sistema-para-barbearia-gestao-e-clientes)

#### BestBarbers (method not disclosed)
- Reminders go by push, SMS and WhatsApp. The vendor calls its own-app push notifications free per send. The "agente de IA no WhatsApp" is sold separately, and the app plan starts at R$299/month. — [BestBarbers](https://www.bestbarbers.app/); [BestBarbers: sistema para barbearia](https://www.bestbarbers.app/sistema-para-barbearia); [BestBarbers blog: reduzir faltas](https://www.bestbarbers.app/blog/como-reduzir-faltas-barbearia)
- A BestBarbers blog post advises limiting bulk sends from the shop's number to about 20–30 per day, because "Volume alto de disparos idênticos num curto período faz o WhatsApp tratar o número como spam, o que pode levar a bloqueio". It is a search-summary attribution; the post is likely the lapsed-client or the delinquency one. — [BestBarbers blog: recuperar cliente sumido](https://www.bestbarbers.app/blog/recuperar-cliente-sumido-barbearia); [BestBarbers blog: inadimplência](https://www.bestbarbers.app/blog/inadimplencia-barbearia-como-cobrar)

#### Other Brazilian systems seen (smaller players)
- **Agende-me** describes connecting by reading a QR code "the same way as WhatsApp Web". It warns that WhatsApp may block numbers that send a lot and that the connection can drop. — [Agende-me: lembrete automático](https://agende-me.com/lembrete-automatico-whatsapp/); [Agende-me: conectar WhatsApp](https://agende-me.com/ajuda/tutoriais/conectar-whatsapp/)
- **S2 Agenda** warns that its connection works like WhatsApp Web, not the official API, so the number could be restricted. — [S2 Agenda](https://s2agenda.com.br/)
- **Agenda123** connects the business number by QR code to send a confirmation and a reminder before the appointment. — [Agenda123](https://agenda123.com.br/)
- **agendamento.link** says confirmations and reminders come from the business's own number. — [agendamento.link](https://agendamento.link/sistema/)
- **modo Gestor** advertises WhatsApp connection by QR code. — [modo Gestor](https://modogestor.com.br/sistema-para-barbearia/)
- **Navalha** says confirmations, changes and reminders go out through "WhatsApp gerenciado pelo Navalha" (platform-managed). This is from its own competitor comparison. — [Navalha vs Booksy](https://navalha.app/blog/navalha-vs-booksy)
- **Simplifica Agenda** terms say it "NÃO se responsabiliza por bloqueio ou banimento do seu número no WhatsApp" and that the feature is used at the customer's own risk. Its liability is capped at fees paid in the last 12 months. — [Simplifica Agenda: termos](https://simplificaagenda.com/terms)
- **Agendos** terms describe the company as a technical intermediary that depends on Meta and Twilio. It does not guarantee 100% delivery, and if a number is blocked it does not recover the account or refund. — [Agendos: termos](https://agendos.com.br/termos-e-condicoes-de-uso/)
- **WhatsAgenda** terms exclude liability for third-party failures, including WhatsApp. **AgendaAI** may suspend features or limit the account if there are blocks or risk to the WhatsApp channel. — [WhatsAgenda: termos](https://whatsagenda.com/termosdeuso); [AgendaAI: termos](https://seuagendaai.com.br/termos-de-uso)
- **Barbercode** (barbershop guide): numbers connected by QR code (unofficial) are kept out of the campaign tool to avoid bans from mass sends. — [Barbercode: como evitar bloqueios](https://barbercode.com.br/como-evitar-bloqueios-no-whatsapp-business/)
- **Operó Sistemas** (competitor blog): QR-code automation tools operate outside WhatsApp's terms, and Meta "detecta e bane esses números com frequência, especialmente quando o volume de mensagens automatizadas aumenta". — [Operó Sistemas](https://operosistemas.com.br/blog/comercial/sistema-para-barbearia-gratuito-vale-a-pena)
- **Salão99** advertises automatic reminders and a WhatsApp chatbot (free for a limited time); the channel technology is not disclosed. — [Salão99 (App Store)](https://apps.apple.com/co/app/sal%C3%A3o99-sistema-para-gest%C3%A3o/id1518718411)

### Inferences
- **Who uses QR versus the official route.** The platforms that send for thousands of shops (Trinks, AppBarber) chose a platform-owned, accredited number and pass the per-message cost on as credits. QR on the shop's own number is used mainly by cheaper systems that bundle WhatsApp into a flat plan (Agenda Serviço) or meter it by quota (Gendo). In the market, QR is the low-cost, higher-risk option, and the large players avoided it.
- **Who carries the risk.** QR vendors put it on the shop: a responsibility term (Simples Agenda), explicit "not liable for bans" clauses (Simplifica Agenda), or warnings (Agende-me, S2 Agenda). Official-API vendors use "lower ban risk" as a selling point (Belasis).
- **Confirm-by-reply** is more common on QR setups (Simples Agenda CONFIRMAR/CANCELAR), because the shop's own number can receive replies. The platform-number models use a confirmation link (AppBarber) or keep the platform number send-only (Trinks: no booking via its WhatsApp; it claims "won't come" replies cancel).
- **Subscription billing.** None of the platforms researched publicly documents sending subscription-club billing notices by WhatsApp. The main use is reminders and confirmations, plus birthday or reactivation messages at Avec, Belasis and AppBarber.

### Gaps
- Unknown: Avec's and BestBarbers' sending method (QR, official API or platform number) and their WhatsApp prices.
- Unknown: the price of Trinks and AppBarber credits, which neither publishes.
- Not confirmed: whether Booksy Brazil has any automated WhatsApp sending.
- Not checked for lack of budget: CashBarber, Barbeiro.app, Reservei, ZapCorte and other niche vendors.

## 3. Problems reported in 2025–2026 (disconnections, bans, duplicate or wrong messages) and vendor responses

### Takeaway
There is little public, dated user-complaint evidence about the WhatsApp features of these booking platforms. The Reclame Aqui complaints that surfaced for Trinks and AppBarber are about support and pricing, not message delivery. The clearest evidence of operational problems is in the vendors' own troubleshooting docs (Gendo, Simples Agenda, AppBarber) and generic guides for QR sessions: the session drops, reminders stop without warning, and someone must re-scan. A 2023 review of one QR-based integration reports a bug that sent duplicates about 100 times. Claims of a 2026 ban wave come from vendors who sell the official API and give no primary data from Meta.

### Cited Findings
- **Gendo (QR) troubleshooting.** WhatsApp reminders are not sent when WhatsApp is disconnected from the feature, a reminder option is off, or "a quota de mensagens WhatsApp/mês foi excedida". The status dot shows "Bolinha vermelha: Telefone Desconectado / Bolinha verde: Telefone Conectado". If the phone shows connected but the robot does not reply, disconnect and reconnect it. If it is disconnected, reconnect "através da leitura do QR CODE". — [Gendo: perguntas frequentes](https://www.gendo.com.br/artigo/perguntas-frequentes); [Gendo: Gendo Zap não está respondendo](https://www.gendo.com.br/artigo/gendo-zap-nao-esta-respondendo-as-clientes)
- **Simples Agenda (QR).** The "WHATSAPP ENVIADOS" report marks failures ("Falhou") for wrong numbers or clients who opted out, which is the tool the vendor gives for diagnosing missed confirmations. — [Simples Agenda FAQ 87](https://www.simplesagenda.com.br/site/FAQ/index.php?cod_faq=87)
- **AppBarber (platform number).**
  - Automatic reminders stop when the credit balance runs out.
  - A wrong client number blocks the send.
  - For manual sends, WhatsApp Web must be connected in the browser, and pop-up blockers can make the button do nothing.

  [AppBarber Help: créditos](https://appbarber-appbeleza.zendesk.com/hc/pt-br/articles/5536479999373-Como-compro-cr%C3%A9ditos-WhatsApp-E-como-uso-essa-fun%C3%A7%C3%A3o-no-sistema); [AppBarber Help: Lembretes via WhatsApp](https://appbarber-appbeleza.zendesk.com/hc/pt-br/articles/360016638871-Lembretes-via-WhatsApp)
- **Reclame Aqui, AppBarber.** 25 complaints and a 6.6/10 score (snapshot date unknown). No WhatsApp-specific complaint surfaced. — [Reclame Aqui: App Barber](https://www.reclameaqui.com.br/empresa/app-barber/)
- **Reclame Aqui, Trinks.** Complaints about robotic WhatsApp support replies, days without an answer, and price increases. Trinks replied generically that the team was already in contact. These are about support, not the reminder feature (dates not captured). — [Reclame Aqui: Trinks, aumentam o valor](https://www.reclameaqui.com.br/trinks/aumentam-o-valor-toda-hora-e-o-atendimento-e-horrivel_5SV0um2CNfP5vdyF/); [Reclame Aqui: Trinks, antecipação/comissões](https://www.reclameaqui.com.br/trinks/problemas-com-taxas-de-antecipacao-e-nao-recebimento-de-comissoes-via-app-para-profissionais-de-beleza_TnFk5WYlWQl04Wcz/)
- **Duplicate sends (older, 2023).** A review of the Wazapa WhatsApp integration in a booking-software marketplace says clients got the booking message about 100 times in one hour. It also reports that the WhatsApp connection was hard to set up and support was slow. — [alteg.io app store: Wazapa](https://alteg.io/pt/appstore/wazapa/)
- **Platform-level line outage (adjacent).** A Reclame Aqui complaint against BotConversa, a chatbot platform rather than a booking app, is titled as an improper account disconnection and WhatsApp line outage "gerando transtornos a mais de 16000 clientes". Date not captured. — [Reclame Aqui: BotConversa](https://www.reclameaqui.com.br/botconversa/reclamacao-sobre-desconexao-indevida-de-conta-e-indisponibilidade-de-linha-whatsapp-gerando-transtornos-a-mais-de-16000-clientes_K7mRE54emtKN2cTp/)
- **"Use the official app" disconnections.** Complaints against WhatsApp itself include accounts disconnected with the message "Use o app oficial do WhatsApp para acessar sua conta", the notice shown to accounts flagged for unofficial clients. One user says their number was blacklisted. Dates not captured. — [Reclame Aqui: WhatsApp, conta desconectada](https://www.reclameaqui.com.br/whatsapp/use-o-app-oficial-do-whatsapp-para-acessar-sua-conta-conta-desconectada_8bfYSCpN5ejJNj0s/)
- **Generic QR-session failure modes** (troubleshooting guides; search-summary attribution across these pages):
  - sessions expire if the linked phone goes 14 days without internet or without opening the app;
  - going over WhatsApp's limit of simultaneous linked sessions disconnects the oldest;
  - after the phone unlinks the device, WhatsApp refuses the session (error 401);
  - in reminder systems, messages stop all at once and pile up in the queue;
  - at least one system does not resend a confirmation or reminder for the same appointment after reconnecting.

  [zap-api.tech: WhatsApp desconectando](https://zap-api.tech/blog/whatsapp-desconectando-checklist-debug); [TW Solutions: QR Code caindo](https://blog.twsolutions.com.br/whatsapp-qr-code-caindo-como-resolver); [Prontuário Verde help: confirmações e lembretes não chegando](https://centraldeajuda.prontuarioverde.com.br/agenda/confirmacoes-e-lembretes-do-whatsapp-nao-estao-chegando-checklist/)
- **2026 "ban wave" claims, all from vendors that sell the official API.**
  - Enforcement against unofficial connections "disparou" from January 2026. [agathas.com.br](https://agathas.com.br/blog/banimento-whatsapp-business-2026-brasil)
  - Accounts on Waha, Uazapi or Baileys were banned within 24–48h without warning; no primary source given. [Cubo Suite: Waha e Uazapi](https://www.cubosuite.com.br/blog/waha-e-uazapi-apis-nao-oficiais-de-whatsapp-na-pratica-e-o-risco)
  - About 14 days on average until a ban, and R$12k–50k loss per incident; vendor figures, unverified. [Simpli](https://www.simpli.ia.br/conteudo/whatsapp-oficial-vs-nao-oficial-risco-banimento-empresas)
  - A 10–20% chance of a ban per year "se mal usado"; unverified. [NexusAI](https://nexusai.com.br/whatsapp-nao-oficial-banimento-2026/)
- **The rule itself is not new.** One of those vendors notes that the ban on unofficial clients has been in WhatsApp's Terms since at least 2021. The Business Solution Terms change of 15 Jan 2026 is about general-purpose AI assistants, a separate topic. — [Cubo Suite blog: Meta banindo WhatsApp não oficial 2026](https://blog.cubosuite.com.br/meta-banindo-whatsapp-nao-oficial-em-2026-o-que-mudou-e-o-que-fazer/)
- **The Estado de Minas report on rising bans** cited by vendors could not be found in search. — [SocialHub: onda de banimentos 2026](https://www.socialhub.pro/blog/onda-banimentos-whatsapp-2026-apis-nao-oficiais-proteger/) (this is the vendor article that claims the wave)

### Inferences
- In practice, the most frequent problem with QR-based reminders is the **silent disconnection**, not the ban. Vendors build status indicators and troubleshooting articles for it (Gendo's red and green dot, Simples Agenda's sent/failed report). That suggests it happens often enough to need dedicated support content.
- Vendors respond with self-service fixes (re-scan the QR, check quota, check settings) rather than compensation. Their terms disclaim liability for bans (section 2).
- Vendor fear-marketing inflates the ban risk, but the risk is not fictional. WhatsApp's own "use the official app" disconnection exists, and users complain about it on Reclame Aqui.

### Gaps
- No dated 2025–2026 Reclame Aqui complaints or app-store reviews found that tie a specific barbershop booking platform's QR reminders to a ban or disconnection. Reclame Aqui and app-store pages could not be read in full, so such reports may exist but were not surfaced.
- Not found: any public vendor post-mortem of a duplicate- or wrong-message incident in 2025–2026.
- No primary Meta data on how often bans happen for each connection type.

## 4. Disclosed technology partners (gateways and BSPs)

### Takeaway
None of the major booking platforms researched publicly names its WhatsApp gateway or Business Solution Provider (BSP). Only hints exist: AppBarber's "número central homologado na operadora" and Trinks's "credenciado no WhatsApp Business". The only explicit disclosures are by smaller players: Belasis (Meta WhatsApp Cloud API directly) and Agendos (Twilio). No case study from Z-API, Evolution API, Gupshup, Zenvia, Blip or Twilio naming a Brazilian barbershop or salon booking platform was found.

### Cited Findings
- **AppBarber**: automatic messages come from a central number "homologado na operadora". No provider named. — [AppBarber Help: créditos WhatsApp](https://appbarber-appbeleza.zendesk.com/hc/pt-br/articles/5536479999373-Como-compro-cr%C3%A9ditos-WhatsApp-E-como-uso-essa-fun%C3%A7%C3%A3o-no-sistema)
- **Trinks**: its own number "passou por todo o processo de credenciamento". No provider named. — [Trinks Help: FAQ Rotina de Mensagens](https://ajuda.trinks.com/faq-rotina-de-mensagens-central-de-ajuda-do-trinks)
- **Belasis**: Meta's WhatsApp Cloud API. — [em.com.br, Oct 2026](https://www.em.com.br/networking-e-negocios/2026/10/7520299-whatsapp-fora-do-canal-oficial-expoe-saloes-a-bloqueio-belasis-leva-ia-a-api.html)
- **Agendos**: its terms name Meta and Twilio. — [Agendos: termos](https://agendos.com.br/termos-e-condicoes-de-uso/)
- **Open-source barbershop and salon projects** typically use unofficial QR gateways. Genix Agenda added WhatsApp via Evolution API with QR connection (status checked every 5 s, QR rotated every 30 s, expiring after 3 min) and a Z-API reminders beta. BarberZap needs a connected Z-API instance and a live WhatsApp number. — [Genix Agenda PR #24 (Evolution API)](https://github.com/webgenixdigital-cpu/genix-agenda/pull/24); [Genix Agenda PR #9 (Z-API)](https://github.com/webgenixdigital-cpu/genix-agenda/pull/9); [BarberZap](https://github.com/bagesystemsbusiness/BarberZap)
- **How the common gateways connect.** Z-API, W-API and Evolution API's Baileys channel connect the number by QR code like WhatsApp Web, and WhatsApp's terms prohibit that use. Waha and Uazapi are also named as unofficial. — [Cubo Suite blog](https://blog.cubosuite.com.br/meta-banindo-whatsapp-nao-oficial-em-2026-o-que-mudou-e-o-que-fazer/); [AiSensy: API oficial e não oficial](https://m.aisensy.com/blog/pt/api-oficial-e-nao-oficial-do-whatsapp/)
- **Official BSPs most cited in Brazil**: Zenvia, Take Blip, Gupshup, Twilio and 360dialog, plus Meta's Cloud API directly. No beauty or booking-platform case studies surfaced. — [AiSensy: top provedores](https://m.aisensy.com/blog/pt/top-provedores-whatsapp-business-api/); [Nação Digital: WhatsApp Business API 2026](https://nacao.digital/blog/whatsapp-business-api/); [ZapFunil: melhores provedores](https://zapfunil.com/comparativos/melhores-provedores-de-api-oficial-do-whatsapp)
- **No Z-API client list** naming booking platforms was found. A search for Z-API cases plus salon or barbershop returned only open-source projects. — [BarberZap](https://github.com/bagesystemsbusiness/BarberZap)

### Inferences
- Booking platforms treat their WhatsApp provider as confidential. For QR-based vendors, the wording of their own docs ("Aparelhos conectados", "robô", reconnect by QR) is the main clue to the technology. These are almost certainly Baileys-type gateways: Z-API, Evolution, W-API, Uazapi or an in-house build.

### Gaps
- Not determined: which gateway Agenda Serviço, Gendo or Simples Agenda use for QR, or which BSP Trinks and AppBarber use. Only the vendors could confirm, and contacting them was out of scope.

## 5. What the evidence suggests about the practical risk of QR-code reminders for one shop sending about 8,000 messages/month (~270/day)

### Takeaway
At about 8,000 messages/month (~270/day), the QR route is cheap or bundled, but it has three practical problems:
- **It is at the heavy end of what QR vendors package.** Gendo meters 20–800 WhatsApp messages a month per plan, and BestBarbers suggests no more than 20–30 bulk sends a day from a shop number.
- **There is a real but unmeasured tail risk of losing the shop's main number.** QR automation breaks WhatsApp's terms, and vendors claim enforcement got stricter in 2026.
- **Periodic silent disconnections are close to certain.** Someone has to watch the connection and re-scan the QR.

The large platforms that send this kind of volume for many shops chose official, platform-owned numbers and charge credits for them. At the utility rate that BSP blogs report (about R$0.035 per message, Oct 2026 table), 8,000 official messages would cost about R$280/month in Meta fees, before any platform or BSP fee.

### Cited Findings
- **WhatsApp's linked-device rule** applies to any QR or WhatsApp-Web-style pairing: "you'll need to log in to WhatsApp on your primary phone every 14 days to keep linked devices connected". — [WhatsApp Help Center: link a device](https://faq.whatsapp.com/1324084875126592/)
- **WhatsApp's terms on unofficial apps.** Using unofficial apps violates the Terms of Service and can lead to a temporary or permanent ban. This is cited by a vendor; the WhatsApp FAQ itself was not fetched. — [Venzor: API oficial ou não oficial](https://venzor.com.br/blog/api-oficial-do-whatsapp-ou-nao-oficial/). Belasis also says QR connections leave the number "mais exposto". — [em.com.br, Oct 2026](https://www.em.com.br/networking-e-negocios/2026/10/7520299-whatsapp-fora-do-canal-oficial-expoe-saloes-a-bloqueio-belasis-leva-ia-a-api.html)
- **Cap on unanswered messages (test announced Oct 2025).**
  - Messages sent to people who are not in the sender's contacts and do not reply count toward a monthly cap, for both people and businesses.
  - A warning appears before the limit is reached.
  - Meta says the target is mass senders and spam, and coverage says businesses with real customer relationships should feel little impact.
  - Thresholds were not disclosed; one unsupported "30 per month" figure circulated.
  - Its status in December 2026 was not confirmed.

  [Hardware.com.br](https://www.hardware.com.br/noticias/whatsapp-limite-mensagens-spam-teste/); [Desbugados, 2025-10-18](https://www.desbugados.com.br/noticias/2025/10/18/o-fim-do-oi-sumida-whatsapp-vai-limitar-mensagens-enviadas-para-quem-nao-te-responde); [RendaGeek](https://rendageek.com.br/noticias/whatsapp-limite-sem-resposta/)
- **Volume benchmarks from vendors.**
  - Gendo plan quotas are 20–800 WhatsApp messages a month, with paid packs of 200 (R$59/month) or 400 (R$80/month). [Gendo: pacotes](https://www.gendo.com.br/artigo/pacotes-de-lembrete-whatsapp); [Gendo promo](https://www.gendo.com.br/promo-gendo)
  - BestBarbers advises keeping bulk sends from a shop number to about 20–30 a day. [BestBarbers blog](https://www.bestbarbers.app/blog/recuperar-cliente-sumido-barbearia)
- **Official-API reference cost** (other researchers cover this in depth; secondary BSP blogs, not Meta's own rate card):
  - Appointment reminders are "utility" templates at about R$0.035 per delivered message under the Oct 2026 BRL table.
  - A worked example: 600 reminders cost about R$21.
  - An older table (about 160 days old) gave about R$0.03.
  - Utility messages sent inside a 24h window the customer opened can be free.
  - Since 1 Oct 2026, 1,000 free *service* messages per number per month, a separate category from utility.

  [Aspa Chat: quanto custa a API oficial 2026](https://aspa.chat/blog/quanto-custa-api-oficial-whatsapp-2026); [SocialHub: preço 2026](https://www.socialhub.pro/blog/preco-whatsapp-api-2026-brasil/); [Nimochat](https://www.nimochat.com.br/blog/geral/quanto-custa-api-oficial-whatsapp-waba-2026/); [Canaltech: cobrança por mensagens de serviço](https://canaltech.com.br/mercado/api-do-whatsapp-tera-cobranca-por-mensagens-de-servico-entenda/)
- **Liability falls on the shop.** QR vendors' terms disclaim bans: Simplifica Agenda says it is "NÃO se responsabiliza", and Agendos offers no recovery and no refund. — [Simplifica Agenda](https://simplificaagenda.com/terms); [Agendos](https://agendos.com.br/termos-e-condicoes-de-uso/)
- **Legal recourse is uncertain.**
  - A Brazilian court decision held a WhatsApp Business ban improper when there was no prior justification. [Jusbrasil search](https://www.jusbrasil.com.br/jurisprudencia/busca?q=bloqueio+do+whatsapp)
  - A law-firm blog says the STJ accepts suspension without a court order but that an undue removal can create liability. It cites 2026 state decisions that called bans without stated conduct abusive; those were not verified. [ABMF Advogados](https://abmf.adv.br/blog/whatsapp-banido-o-que-fazer)
  - A ban appeal is reviewed by WhatsApp with no guarantee of success. [Cubo Suite blog](https://blog.cubosuite.com.br/meta-banindo-whatsapp-nao-oficial-em-2026-o-que-mudou-e-o-que-fazer/)
- **Mitigations seen in the market:**
  - keep QR numbers out of campaigns [Barbercode](https://barbercode.com.br/como-evitar-bloqueios-no-whatsapp-business/);
  - show connection status and a sent/failed report [Gendo FAQ](https://www.gendo.com.br/artigo/perguntas-frequentes), [Simples Agenda FAQ 87](https://www.simplesagenda.com.br/site/FAQ/index.php?cod_faq=87);
  - use the platform's own number for staff reminders [Simples Agenda FAQ 117](https://www.simplesagenda.com.br/site/FAQ/index.php?cod_faq=117).

### Inferences
- **Cost arithmetic** (my calculation from the cited prices):
  - Official API, Meta fees only: 8,000 × R$0.035 ≈ **R$280/month**. This is the upper bound if every message is a paid utility template; replies inside an open 24h window would cut it. BSP or platform fees come on top.
  - Gendo-style packs: if packs scale linearly, which is not verified, 8,000 messages would be about 20 × R$80 ≈ **R$1,600/month**, or about R$0.20–0.30 per message.
  - Trinks charges per client per day, so a confirmation and reminder on the same day cost one credit. Its credit price is not public, so the cost cannot be estimated.
  - The QR route on a flat plan like Agenda Serviço's has no visible per-message cost. The "price" is the risk below.
- **Scale relative to the market.** About 270 a day is roughly 9–13× BestBarbers' heuristic and 10–400× Gendo's monthly quotas. A single shop at this volume is a heavy QR user by market standards. These messages, though, are one-to-one and personalized (confirmations and reminders for appointments the customer booked, to numbers the customer gave), which carries less spam-report risk than identical blasts. Vendors say the main ban trigger is detection of the unofficial client combined with volume patterns, not reminders as such. That is a vendor claim and is not quantified.
- **Most exposed message type.** The monthly billing notices to subscription-club members are the most likely to go unanswered or be reported. They would also count toward the unanswered-messages cap if it is rolled out and the member is not saved as a contact. These deserve the most caution on a QR number, for example by sending them only to members who have chatted before, or by using official utility templates.
- **What practice looks like.** QR reminders do work day to day for many small vendors' customers; that is why Gendo, Simples Agenda and Agenda Serviço sell them. Expect occasional silent outages that need a re-scan and someone checking the status. Losing the main number is a low-frequency, high-impact risk that cannot be measured from public data. The vendors offer no protection against it, and their terms put it on the shop. The market's usual hedges are:
  - a **dedicated number** instead of the shop's main one;
  - **no campaigns** over QR;
  - **monitoring** the connection;
  - a **fallback channel** (SMS, push or manual sends).
- **No documented barbershop ban.** No documented case was found of a barbershop losing its number because of a booking platform's QR reminders. That does not show it is safe; the search reach was limited and such reports are scattered across groups and forums.

### Gaps
- No independent, quantitative data on how likely a QR-connected business number is to be banned at about 8,000 messages/month (~270/day). All percentages found are unverified vendor figures.
- The current status and thresholds of WhatsApp's cap on unanswered messages (as of December 2026) were not confirmed.
- Meta's December 2026 BRL rate card was not checked directly; the figures come from BSP blogs. Verify with the official-API researcher's notes.
- Not found: whether QR vendors (Agenda Serviço, Gendo, Simples Agenda) throttle or randomize send timing to lower risk at high volume.
