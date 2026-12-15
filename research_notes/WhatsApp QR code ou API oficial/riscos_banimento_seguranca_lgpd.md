# WhatsApp by QR code (linked session) for automated reminders: device mechanics, ban risk, security exposure and Brazilian legal obligations (as of 2026-12-15)

Sourcing note: WebFetch could not reach faq.whatsapp.com, brasilemfolhas.com.br or androidheadlines.com in this session because the session's network allowlist blocks them at DNS. To open those pages directly, the hosts must be allowed. Every web finding below therefore comes from WebSearch result summaries of the cited pages, not from reading the full pages. Wording attributed to WhatsApp or Meta pages is as the search summaries reported it, so check it on the live page before quoting it verbatim. Statutory text (LGPD, Lei 13.709/2018; CDC, Lei 8.078/1990) is cited to the official Planalto compilations from the researcher's knowledge of the statutes; it was not re-fetched in this session. The use case throughout is one barbershop sending about 8,000 messages/month (~270/day): appointment confirmations and reminders, plus monthly billing notices for subscription-club members, sent only to its own customers. No mass marketing. No prices appear in these notes, so no currency conversion was needed.

## 1. Linked devices in 2026: the mechanics that matter for a QR-code automation

### Takeaway
A QR-code gateway is just another "linked device" (companion) on the business's WhatsApp account:
- It works while the phone is off.
- It keeps working only if WhatsApp is opened on the phone at least every 14 days and the gateway itself stays active (the Business FAQ gives a 30-day inactivity cut-off).
- It uses one of the 4 companion slots (10 with Meta Verified).
- Everything it sends also appears on the phone, and the reverse.
- If WhatsApp puts the account under a spam "restriction", linked devices stop working. The automation goes dark even though the phone can still chat with existing contacts.

### Cited Findings
**Device limits and Business app vs consumer app**
- In the WhatsApp Business app you can use up to four linked devices plus one phone at a time. The phone is not counted among the four, and you need it to register the account and to link anything new — [WhatsApp Help Center, "About linked devices on the WhatsApp Business app"](https://faq.whatsapp.com/647349420360876) (via search summary).
- A Meta Verified subscription raises the Business app limit to 10 devices and lets you assign chats to agents ("multi-agent"). The official text reads "By subscribing to Meta Verified, you can connect up to 10 devices so you and your team can handle customer inquiries more quickly" — [WhatsApp Help Center, "About multi-agent"](https://faq.whatsapp.com/395911122612120/?cms_platform=android). The App Store listing gives a base of five devices in total (phone + 4) and up to 10 with Meta Verified — [App Store, WhatsApp Business](https://apps.apple.com/app/apple-store/id1386412985).
- A third-party site says paid plans allow 6, 8 or 10 devices depending on the plan. The official text mentions only the 10-device figure — [respond.io](https://respond.io/blog/whatsapp-business-multiple-users). Third-party guides say Meta Verified for business is available only in certain countries — [Wati](https://www.wati.io/blog/whatsapp-business-multiple-agent).
- Since 2023 an account can also be linked to additional phones in "companion mode". New devices can be linked only from the primary phone, not from a companion phone — [WhatsApp blog, "One WhatsApp account now across multiple phones"](https://blog.whatsapp.com/one-whatsapp-account-now-across-multiple-phones); [MacRumors how-to](https://macrumors.com/how-to/use-whatsapp-account-multiple-phones).
- The terms of the two apps point in opposite directions:
  - The consumer Terms of Service forbid "any non-personal use of our Services unless otherwise authorized by us" — [WhatsApp Terms of Service](https://www.whatsapp.com/legal/terms-of-service).
  - The Business app terms require users to represent that they will use the Business App Services "solely for business, commercial, and authorized purposes, and not for personal use" — [WhatsApp Terms for WhatsApp Business App](https://www.whatsapp.com/legal/WhatsApp-Terms-for-WhatsApp-Business-App).

**Phone off or offline, and automatic logouts**
- Since WhatsApp's 2021 multi-device architecture, companion devices work without the phone being online — [Meta Engineering, 14 Jul 2021](https://engineering.fb.com/2021/07/14/security/whatsapp-multi-device/); [GSMArena](https://www.gsmarena.com/whatsapp_rolls_out_feature_to_link_devices_without_needing_a_smartphone_to_be_online-news-51727.php).
- Linked devices are logged out if the primary phone goes unused for more than 14 days ("log in to WhatsApp on your primary phone every 14 days to keep linked devices connected") — [WhatsApp Help Center (Business)](https://faq.whatsapp.com/647349420360876); [WhatsApp Help Center](https://faq.whatsapp.com/1317564962315842?cms_platform=android).
- The Business FAQ also says linked devices are disconnected automatically after 30 days of inactivity — [WhatsApp Help Center (Business)](https://faq.whatsapp.com/647349420360876). This comes from the search summary only; I could not verify it on the page.
- WhatsApp has at times logged linked devices out as part of a security fix. Users saw "Your devices were logged out due to an unexpected issue" and had to scan the QR code again — [XDA Developers](https://www.xda-developers.com/whatsapp-log-out-security-fix/); [TechRadar](https://techradar.com/news/whatsapp-may-kick-you-out-of-linked-devices-for-security-reasons); [WABetaInfo](https://wabetainfo.com/whatsapp-may-automatically-log-your-linked-devices-out/). The summary does not date these reports; they look like 2023.

**What the phone owner sees, and chat-history sync**
- Multi-device uses "client-fanout": the sending device encrypts and sends a copy to every device on the recipient's list and on the sender's own list. That is why a message sent from a linked device also shows up on the phone and on the other companions — [Meta Engineering](https://engineering.fb.com/2021/07/14/security/whatsapp-multi-device/).
- When a device is linked, the phone encrypts a bundle of recent chats and sends it to the new device. App state, such as contact names, archived chats and starred messages, is also synced with end-to-end encryption — [Meta Engineering](https://engineering.fb.com/2021/07/14/security/whatsapp-multi-device/).
- Older history may not appear on linked devices. WhatsApp acknowledges that some linked devices don't show chats older than one year; the full history stays on the phone — [WhatsApp Help Center (Business)](https://faq.whatsapp.com/647349420360876) (via search summary).
- Active sessions are listed under "Linked devices". News coverage urges users to check this list for unknown devices that could be reading their messages — [Gulf News](https://gulfnews.com/lifestyle/your-whatsapp-could-still-be-linked-to-a-device-you-dont-use-or-dont-own-heres-how-to-check-1.500694345).

**Changing phones**
- Linking a second phone by QR code does not affect the primary phone. But entering the number and verification code on a new phone moves the account to that phone and signs the old one out — [Beebom 2026 guide](https://gadgets.beebom.com/guides/how-to-link-whatsapp-to-another-phone); [MacRumors](https://macrumors.com/how-to/use-whatsapp-account-multiple-phones).

**A restriction switches linked devices off**
- A restricted account:
  - can still message existing contacts and groups;
  - cannot start chats with new contacts, create groups or use linked devices;
  - shows a pop-up with the time left;
  - needs no action from the user to lift the restriction.
- Restrictions are typically triggered by activity that looks like spam, automated or bulk messaging — [WhatsApp Help Center, "About restricted accounts"](https://faq.whatsapp.com/717472490411581/).

**How reliable the gateways are (practitioner reports, 2026)**
- Evolution API issue #2778 and Baileys issue #2858 describe a bug in Baileys 7.0.0-rc.9 where instances show as "connected" but stop receiving messages. Evolution API 2.3.7 and 2.4.0-rc2 both bundle that Baileys version, so upgrading Evolution does not upgrade Baileys. The fix PRs were still unmerged in November 2026 sources — [Evolution API issue tracker](https://github.com/evolution-foundation/evolution-api/issues) (via search summary).
- Accounts that were banned and later restored can keep hitting "463" send errors — [Baileys issue #2441](https://github.com/WhiskeySockets/Baileys/issues/2441).

### Inferences
- The gateway takes 1 of the 4 companion slots (1 of 10 with Meta Verified). The owner's own WhatsApp Web, Desktop or tablet sessions count against the same limit.
- There are three operational must-haves:
  1. Someone has to open WhatsApp on the phone at least every 14 days. This is trivial if staff use the phone daily, but it is a real risk for a "drawer phone" kept only for the automation.
  2. The gateway has to alert someone when the session drops, because unexpected logouts and the "connected but not receiving" bug both happen.
  3. A person with the phone has to re-scan the QR code. Assume this is needed after any phone change, number re-registration or reinstall.
- Visibility has a clear upside: the owner sees every automated message and every customer reply on the phone, so staff can take over by hand. The downside is that if the gateway marks messages as read or answers automatically, staff may miss replies. This is a setting to check with any vendor.
- A ban is not the only failure that matters. A temporary restriction disables the linked device, so reminders and billing notices stop for the whole restriction period even though the phone still works.
- The Business app is the contractually correct app for a barbershop. Running business messaging from the consumer app is "non-personal use" under the consumer terms.

### Gaps
- I could not open the Help Center pages to check their exact 2026 wording, especially the 30-day inactivity rule and the note about chats older than one year.
- I found no official confirmation of whether linked devices survive reinstalling WhatsApp on the same phone, a chat transfer to a new phone, or a backup restore.
- I did not find how much history the sync bundle carries in 2026 (months or number of messages).
- I found no confirmation of whether messages sent by a linked device carry any marker on the phone.
- Meta Verified for Business pricing and availability in Brazil were not checked (outside this note's focus).

## 2. WhatsApp's rules and enforcement against unofficial automation (ToS, Business Terms, Business Messaging Policy, 2024–2026 enforcement, penalties, appeals)

### Takeaway
Sending automated messages through an unofficial client linked by QR code breaks WhatsApp's terms however polite or wanted the messages are:
- The Terms of Service ban "bulk messaging, auto-messaging, auto-dialing, and the like" and the use of automated means against the service.
- WhatsApp has said since 2019 that it takes legal action against automated or bulk messaging.

Enforcement is mostly automatic (machine learning plus user reports) and escalates: first a temporary restriction (no new chats, no linked devices), then a ban. The in-app appeal ("Request review") offers little protection to anyone using an unofficial client.

I found no new 2024–2026 lawsuits against Brazilian QR-gateway vendors. However, vendor blogs, complaint counts and GitHub issues consistently describe a 2026 wave of bans hitting business numbers in Brazil. Separately, WhatsApp has been testing a monthly cap on unanswered messages since October 2025.

### Cited Findings
**Consumer Terms of Service and guidelines**
- The Acceptable Use list includes "...(e) involve sending illegal or impermissible communications such as bulk messaging, auto-messaging, auto-dialing, and the like; or (f) involve any non-personal use of our Services unless otherwise authorized by us" — [WhatsApp Terms of Service](https://www.whatsapp.com/legal/terms-of-service).
- The same terms forbid using automated means to reverse engineer the service or to create accounts. The EEA and UK versions also bar creating accounts "through unauthorized or automated means" — [WhatsApp Terms of Service](https://www.whatsapp.com/legal/terms-of-service); [Terms of Service EEA](https://www.whatsapp.com/legal/updates/terms-of-service-eea).
- The Messaging Guidelines list bulk messaging, auto-messaging, auto-dialing and scraping among conduct that can harm WhatsApp or its users. They describe automated review followed by human review teams — [WhatsApp Messaging Guidelines](https://www.whatsapp.com/legal/messaging-guidelines?lang=en).
- The help page "How to use WhatsApp responsibly" says:
  - WhatsApp uses machine learning and user reports to find and ban accounts that send unwanted automated messages.
  - Accounts reported multiple times can be banned.
  - Messages sent with a broadcast list reach only people who have saved the sender's number in their contacts.
  - [WhatsApp Help Center, "How to use WhatsApp responsibly"](https://faq.whatsapp.com/361005896189245/)
- A WhatsApp FAQ points businesses that need to message at scale to the WhatsApp Business products rather than personal accounts — [WhatsApp Help Center](https://faq.whatsapp.com/5957850900902049/?locale=en_US).
- In 2019 WhatsApp announced it would take legal action against people who engage in, or help others engage in, automated or bulk messaging or non-personal use. The policy took effect on 7 Dec 2019 — [SecurityWeek, 2019](https://www.securityweek.com/whatsapp-will-take-legal-action-against-automated-or-bulk-messaging); [The Next Web, 2019](https://thenextweb.com/news/whatsapp-will-sue-businesses-for-abusing-bulk-messaging).

**Business Terms and Business Messaging Policy**
- The WhatsApp Business Terms say Meta provides the Business Services "solely for your business or commercial use" — [WhatsApp Business Terms](https://www.whatsapp.com/legal/business-terms).
- The opt-in rule, as reflected in Meta's developer documentation:
  - Businesses may contact people on WhatsApp only if (a) the person gave their mobile number and (b) the business received opt-in permission to message them.
  - Accepted opt-in methods include SMS, a website, a WhatsApp thread, phone IVR, and paper or in-person forms.
  - The opt-in must state clearly that the person is agreeing to hear from that business.
  - Businesses must give clear opt-out instructions and honor opt-outs.
  - Meta recommends a separate opt-in for each message category; this "mitigates the risk that users will block your business because they receive unsolicited messages."
  - [Meta for Developers, "Get opt-in for WhatsApp"](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in)
- Since November 2024 Meta accepts a general opt-in collected on any channel, as long as it still meets the requirements and local law — [Meta for Developers](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in); [CM.com](https://www.cm.com/blog/whatsapp-updates-opt-in-and-quality-rating-policy/).
- The business policy page allows automated responses but requires escalation paths, such as handing the chat to a human agent or giving a phone number or email address — [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/?id=0) (via search summary).

**Penalties and appeals**
- A restriction is temporary. During it the account cannot start new chats, create groups or use linked devices — [About restricted accounts](https://faq.whatsapp.com/717472490411581/).
- A banned account shows "This account is not allowed to use WhatsApp", and the in-app route to appeal is "Request review" — [WhatsApp Help Center, "About account bans"](https://faq.whatsapp.com/465883178708358). There is a separate page for the Business app — [About account bans on the WhatsApp Business app](https://faq.whatsapp.com/723378546580115/).
- A banned account loses access to its chat history and backups. A backup can be opened only after the number is unbanned — [About account bans](https://faq.whatsapp.com/465883178708358) (via search summary).
- For comparison, the official API has messaging restrictions and an "account lock", "an indefinite block on sending any messages" that "can only be removed via an appeal" — [Meta for Developers, Policy enforcement](https://developers.facebook.com/documentation/business-messaging/whatsapp/policy-enforcement). "Not all spam violations can be appealed" — [Klaviyo Help Center](https://help.klaviyo.com/hc/en-us/articles/42141541588251).
- A third-party analysis says Baileys-based connections breach WhatsApp's terms and can lead to permanent bans with no appeal, and that the official Cloud API is the route that allows appeals — [Pasquale Pillitteri, Evolution API vs Cloud API](https://pasqualepillitteri.it/en/news/12969/integrate-whatsapp-evolution-api-vs-cloud-api).

**Enforcement 2024–2026, including Brazil**
- Brazilian vendor blogs describe a 2026 ban wave. All of them are written by sellers of official-API or automation services, so they have a commercial bias.
  - Enforcement intensified from January 2026 and targets unofficial APIs that emulate WhatsApp Web through a QR code — [Wehsoft](https://wehsoft.com/blog/banimentos-whatsapp-2026).
  - Sweeps for unofficial APIs and mass sending come in weekly waves — [Agathas](https://agathas.com.br/blog/banimento-whatsapp-business-2026-brasil).
  - Tools named as targets: Baileys, Venom, WPPConnect and variants of Evolution API — [NexusAI](https://nexusai.com.br/whatsapp-nao-oficial-banimento-2026/).
  - One blog admits that Meta has not publicly announced any new ban policy for 2026 — [Inteligente Gestão](https://inteligentegestao.com.br/artigo/whatsapp-banimento-numeros-comerciais-2026/).
- A blog citing Reclame Aqui reports 9,978 complaints about WhatsApp blocks, bans and suspensions from January to August 2026, against 7,457 in all of 2025 — [Click Petróleo e Gás](https://clickpetroleoegas.com.br/nova-onda-de-banimentos-do-whatsapp-como-saber-se-a-sua-empresa-esta-em-risco-ctl01/). This is a secondary source, not checked at Reclame Aqui, and not specific to QR gateways.
- A November 2026 news item says Brazilian small and medium businesses are moving from WhatsApp Web and bulk-sending tools to Meta's official API, especially for billing, after a rise in number blocks that "now also hit manually sent messages" — [Brasil em Folhas, Nov 2026](https://brasilemfolhas.com.br/2026/11/empresas-trocam-ferramentas-nao-oficiais-de-whatsapp-por-api-da-meta/). The page could not be fetched; this comes from the search summary.
- Elections:
  - TSE Resolution 23.610/2019, updated for 2026, forbids unsolicited mass messaging.
  - A TSE–Meta agreement running from 17 July to 31 December 2026 set up a channel to report accounts suspected of mass electoral messaging — [Focus Poder](https://focuspoder.com.br/whatsapp-nas-eleicoes-2026-o-que-candidatos-e-eleitores-precisam-saber/); [GoRedirect](https://goredirect.com.br/blog/eleicoes-2026-whatsapp-disparo-em-massa).
  - For scale in an earlier cycle: in the 2020 municipal elections, 1,004 accounts were banned after TSE reports between 27 September and 15 November 2020 — [Jornal Correio DF](https://jornalcorreiodf.com.br/whatsapp-bane-mais-de-mil-contas-no-pais-apos-denuncias-recebidas-pelo-tse/).
  - A vendor says election periods raise the blocking risk for businesses — [ChatGuru](https://chatguru.com.br/blog/periodo-eleitoral-risco-bloqueios-whatsapp/).
- The unanswered-message cap: on 17 October 2025 WhatsApp announced a test of a monthly limit on messages sent to people who don't reply.
  - It applies to individuals and businesses.
  - Each unanswered message counts; a reply from the recipient removes those messages from the count.
  - The app shows a warning as the limit approaches.
  - The number was not disclosed, and tests were to start "in the coming weeks in different markets".
  - Natural two-way conversations are not affected.
  - Sources: [Olhar Digital, 17 Oct 2025](https://olhardigital.com.br/2025/10/17/internet-e-redes-sociais/whatsapp-testa-novo-limite-de-mensagens-para-conter-spam/); [O Tempo, 17 Oct 2025](https://www.otempo.com.br/tecnologia-e-games/2025/10/17/nova-regra-do-whatsapp-vai-limitar-mensagens-de-usuarios-insistentes); [WavesFlo](https://www.wavesflo.com/blog/whatsapp-unanswered-message-limit); [Green-API](https://green-api.com/en/blog/2025/whatsapp-introduces-new-restrictions-on-unanswered-messages/).
  - I found no confirmation of a general rollout in Brazil by December 2026.
  - One API vendor says that in 2026 WhatsApp added a cumulative counter of messages left unanswered for 48 hours. This is unverified — [Whapi.Cloud](https://whapi.cloud/blog/pt/how-to-avoid-whatsapp-ban-2026).
- A Brazil-specific 2026 change on the official API, from a secondary source: WhatsApp paused its restrictions on AI chatbots for users with +55 numbers after pushback from a regulator — [MEXC News](https://www.mexc.com/news/484562).

**Ban reports from practitioners (GitHub, 2025–2026)**
- Evolution API #1650 (June 2025): a number was suspended right after its QR code was scanned, before any message was sent. A commenter suspects the VPS IP was already flagged by Meta — [GitHub #1650](https://github.com/evolution-foundation/evolution-api/issues/1650).
- Evolution API #2497 (v2.3.7), titled "Todo número que conecto é banido" ("every number I connect gets banned") — [GitHub #2497](https://github.com/evolution-foundation/evolution-api/issues/2497).
- Evolution API #1870 (August 2025): repeated bans at low volume after earlier heavy sending. Commenters ask whether the proxy or Baileys is the cause. Later comments promote a third-party warm-up and rate-limiting adapter, which is not an official fix — [GitHub #1870](https://github.com/evolution-foundation/evolution-api/issues/1870).
- Evolution API #2774 (October 2026, v2.3.7): a temporary ban after quoting a WhatsApp system message, and repeated bans after adding participants to groups. The reporter asks whether there are any warning signs before a ban; the issue was still open — [GitHub #2774](https://github.com/evolution-foundation/evolution-api/issues/2774).

### Inferences
- There is no compliant way to automate sending through a QR-linked unofficial client. Consent, good content and low volume lower the chance of detection or reports, but they do not cure the breach of the terms. The business has no contractual standing with Meta and little hope of a successful appeal.
- Detection is largely automated and partly independent of content: a flagged server IP or a library fingerprint can be enough. So a ban can arrive without warning even for courteous, expected reminders, and should be planned for as "when", not "if".
- The risk is lopsided. The upside is cheap messaging; the downside is losing the channel, possibly losing the chat history, and a period with no reminders (more no-shows) and no billing notices (more late payments).
- The 2026 ban-wave reports are mostly vendor marketing, but they agree with independent GitHub issues and the complaint trend. Read them as "risk rose in 2026", not as precise numbers.
- If the unanswered-message cap reaches Brazil, one-way reminders that nobody answers could count against it. Messages designed to get a reply ("Responda 1 para confirmar") lower that exposure.

### Gaps
- There are no official Meta statistics for Brazil for 2024–2026, and no reliable ban-rate data for low-volume transactional senders using QR gateways. The evidence is anecdotal: GitHub issues, vendor blogs, and a complaint count reported second-hand.
- I could not verify any 2024–2026 lawsuit against Brazilian QR-gateway vendors. A 2022 US lawsuit by Meta and WhatsApp against makers of unofficial apps (HeyMods and others) appeared in a search summary, but I did not open its primary source.
- I could not verify the exact Business Messaging Policy wording on automation in the Business app, or whether the Business app terms explicitly ban unofficial clients.
- Broadcast caps in the Business app are unverified. Figures such as "35 free broadcast messages per month" or "30 per month in a demo" appear only in vendor blogs — [Kanal](https://getkanal.com/blog/whatsapp-broadcast-guide); [Zoye](https://www.zoye.io/blog/whatsapp-broadcast-limit).
- One unverified claim says businesses located outside Brazil were restricted from starting conversations with +55 numbers on the official API — [NagMeLater](https://nagmelater.com/blog/whatsapp-restriction-brazil-indonesia.html). This matters for the official-API comparison, not for the QR route.

## 3. What triggers restrictions or bans, how to reduce the risk for low-volume transactional reminders, and main vs dedicated number

### Takeaway
The documented triggers are:
- recipients reporting or blocking the number;
- messaging people who don't have the number saved or never opted in;
- bulk or automated sending patterns;
- the unofficial client itself (library fingerprint, flagged server or VPS IPs);
- adding people to groups;
- possibly, in the future, too many unanswered messages.

For about 8,000 messages/month (~270/day) of expected, personalized reminders to people who booked, the content risk is low. The risk that comes from using an unofficial client cannot be removed.

The best mitigations are of two kinds:
- **Behaviour:** opt-in at booking, asking customers to save the number, two-way messages that invite a reply, an easy opt-out, steady pacing.
- **Containment:** a dedicated number, a fallback channel, and customer data kept outside WhatsApp.

Random delays and number "warm-up" are vendor folklore that no official source confirms.

A ban on the main number costs its chat history and backups and forces re-registration on a new number. A Brazilian court also held that a company does not automatically get moral damages when its WhatsApp is blocked.

### Cited Findings
**Triggers from official sources**
- Restrictions are typically triggered by activity that looks like spam, automated or bulk messaging — [About restricted accounts](https://faq.whatsapp.com/717472490411581/).
- WhatsApp uses machine learning and user reports; accounts reported multiple times can be banned; broadcast messages reach only people who saved the number — [How to use WhatsApp responsibly](https://faq.whatsapp.com/361005896189245/).
- A separate opt-in for each message category lowers the risk of being blocked for unsolicited messages — [Meta for Developers](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in).
- The unanswered-message cap has been in testing since October 2025 — [Olhar Digital](https://olhardigital.com.br/2025/10/17/internet-e-redes-sociais/whatsapp-testa-novo-limite-de-mensagens-para-conter-spam/).

**Triggers reported by practitioners and vendors (lower confidence)**
- Ban right after the QR connection with no messages sent; a flagged VPS IP is suspected — [GitHub #1650](https://github.com/evolution-foundation/evolution-api/issues/1650).
- Adding participants to groups led to repeated bans — [GitHub #2774](https://github.com/evolution-foundation/evolution-api/issues/2774).
- Mass sending, bought lists or lists without opt-in, low reply rates, and automations that ignore opt-out requests — [Inteligente Gestão](https://inteligentegestao.com.br/artigo/whatsapp-banimento-numeros-comerciais-2026/); [Click Petróleo e Gás](https://clickpetroleoegas.com.br/nova-onda-de-banimentos-do-whatsapp-como-saber-se-a-sua-empresa-esta-em-risco-ctl01/).
- Detection of specific libraries: Baileys, Venom, WPPConnect and Evolution API variants — [NexusAI](https://nexusai.com.br/whatsapp-nao-oficial-banimento-2026/).
- A guide claims Meta started banning new numbers used on the same handset as a previously banned number. It says the mechanism is not public, and the claim is unverified — [Automação Hoje](https://automacaohoje.com/guias/evolution-api-banimento-como-evitar/).
- Selzy says using systems outside the official WhatsApp Business API is treated as a serious violation that leads to immediate blocking — [Selzy](https://selzy.com/br/blog/politicas-anti-spam-whatsapp/). Zenvia cites WhatsApp Web scripts and bulk-sending extensions as automation outside Meta's contract — [Zenvia](https://zenvia.com/blog/numero-banido-do-whatsapp/).
- Figures such as a "340%" increase in risk or a "50%" chance of being banned appear in 2026 ban-wave blogs with no identifiable source. Do not use them — e.g., [SocialHub](https://www.socialhub.pro/blog/onda-banimentos-whatsapp-2026-apis-nao-oficiais-proteger/).

**Mitigations found**
- Recurring advice in Brazilian guides: follow Meta's policies, raise sending volume gradually, offer a clear way out (opt-out), and watch customer feedback — [ActiveCampaign Brasil](https://www.activecampaign.com/br/blog/como-evitar-banimento-conta-whatsapp). Record each contact's opt-in — [Zenvia](https://zenvia.com/blog/numero-banido-do-whatsapp/).
- None of the anti-ban guides found offered evidence that random sending intervals or number "warm-up" actually work against detection — [ActiveCampaign Brasil](https://www.activecampaign.com/br/blog/como-evitar-banimento-conta-whatsapp); [Selzy](https://selzy.com/br/blog/politicas-anti-spam-whatsapp/); [Zenvia](https://zenvia.com/blog/numero-banido-do-whatsapp/); [Digisac e-book](https://digisac.com.br/storage/files/e-book-guia-definitivo-anti-banimento-digisac.pdf). Warm-up and rate-limiting adapters promoted in GitHub comments are not official fixes — [GitHub #1870](https://github.com/evolution-foundation/evolution-api/issues/1870).
- Moving to the official API lowers ban risk mainly for teams that use unofficial tools today — [respond.io FAQ](https://respond.io/pt/faqs/does-switching-to-whatsapp-api-reduce-ban-risk.md). But "the official API is an agreement, not a free pass" — [Digisac e-book](https://digisac.com.br/storage/files/e-book-guia-definitivo-anti-banimento-digisac.pdf).

**What a business loses if its number is banned**
- Access to its chat history and backups. A backup can be restored only if the number is unbanned — [About account bans](https://faq.whatsapp.com/465883178708358) (via search summary).
- When the appeal is denied, the only option left is "Register new number". The old history does not carry over, and re-registering means losing the previous account's information — [Invent](https://www.useinvent.com/blog/whatsapp-business-banned-how-to-recover.md); [AiSensy](https://m.aisensy.com/blog/how-to-unban-a-whatsapp-number/). A user on a public forum reported being unable to restore a backup after a ban — [Apple Community](https://discussions-kr-prz.apple.com/thread/256151358).
- A TJDFT ruling held that a company's WhatsApp account being blocked does not, by itself, give the company moral damages; a legal entity must prove concrete harm — [TJDFT ruling (JurisDF)](https://jurisdf.tjdft.jus.br/api/v1/pesquisa/download/23cb8bdc-3e32-4c1a-9270-7f428564569b). I did not verify the facts of the case.

### Inferences
These are practical points for about 8,000 messages/month (~270/day), derived from the findings above.

**Collect opt-in at booking.** Add a checkbox or line on the booking page and the club sign-up, for example: "Quero receber confirmações, lembretes e avisos de cobrança do clube pelo WhatsApp no número X. Para parar, responda SAIR." Store the date, time and channel of each opt-in. Keep promotional consent as a separate, optional checkbox. This meets Meta's opt-in rule and gives LGPD evidence (see section 5).

**Get the customer to send the first message where possible.** After booking, show a "Confirmar pelo WhatsApp" click-to-chat link that opens a pre-filled message. The conversation then starts from the customer, and the customer is more likely to save the number.

**Ask customers to save the number.** Broadcasts reach only saved contacts, and unknown senders are more likely to be reported. Put the number on the booking confirmation, at the counter and in the first message.

**Write messages that invite a reply.** For example: "Responda 1 para confirmar, 2 para remarcar". Personalize every message with the name, date, time and barber; vary the wording across a few templates; avoid link shorteners and send links only when needed (for example a payment link in billing notices). Replies make the conversation two-way, which also limits exposure to the unanswered-message cap if it arrives.

**Keep the pacing natural.** Reminders sent about 24 hours before each appointment spread themselves across the working day. Do not send a single daily batch. Spread monthly billing notices over several days rather than one due date. Set a daily cap and a business-hours window (see section 5 for hours).

**Honor opt-outs instantly.** Handle SAIR/PARAR automatically and stop all messages to that number. Never add customers to groups, and never message numbers that did not come from the business's own bookings.

**Choose between the main and a dedicated number.**
- Using the main number exposes the business's whole WhatsApp history and its best-known contact point to a ban.
- A dedicated number (a separate SIM on a separate phone with the WhatsApp Business app) contains the damage, but a new number has no history or reputation. Bans right after linking are reported. Its messages also arrive from a number customers have not saved yet.
- On balance, a dedicated "lembretes/agendamentos" number limits the worst case. It should be:
  - introduced to customers and saved by them;
  - also used for genuine two-way conversation, so it does not look like a send-only account;
  - kept with the main number for human service and sales.
- Ideally the dedicated number is not brand new; a number with some normal use and replies before automation starts is better. That last point is folk advice and unverified.

**Plan for failure.**
- Keep the customer list and the appointment and billing data in the barbershop's own system, not only in WhatsApp.
- Have a fallback (SMS, e-mail, or the official API for billing notices, the most sensitive flow).
- Write a short runbook: what to do on a restriction pop-up, a ban, or a dropped session.

**Effort and cost (non-technical summary).**
- The cheapest route is a QR gateway on the main number, but it carries the highest stakes: the history and the main contact channel.
- A dedicated number adds a SIM and a phone, plus about 15 minutes a week to check linked devices and session health.
- Real compliance (a channel WhatsApp authorizes) means the official API. Its pricing is covered by other notes in this folder.

### Gaps
- WhatsApp publishes no numeric thresholds (messages per day, report rate). Every number in blogs is unverified.
- No data exists on ban probability for low-volume transactional use with explicit opt-in; I could not estimate it.
- There is only anecdotal evidence that a gateway's server IP or library fingerprint alone triggers bans.
- I found no official statement on whether a number banned for unofficial-client use can be appealed successfully.

## 4. Security exposure of handing a linked session to a server or third-party gateway

### Takeaway
A linked session is a full-power copy of the business's WhatsApp. Whoever holds the session credentials can, without the phone noticing:
- read every chat synced to that device, the contacts and the media;
- send messages as the business.

That means the server, the gateway vendor, or anyone who breaches either.

Incidents from 2025–2026 show the main ways this goes wrong:
- a trojanized Baileys library on npm (lotusbail, more than 56,000 downloads) that stole messages and linked the attacker's own device;
- self-hosted gateways exposed to the internet (WAHA alert; 2026 CVEs in WAHA, Evolution API and OpenWA);
- device-linking scams (GhostPairing);
- Brazil-focused malware that hijacks open WhatsApp Web sessions to spread, getting the victims' accounts banned for spam (SORVEPOTEL/Maverick).

### Cited Findings
**What a linked session can do**
- Each linked device receives its own encrypted copy of every message ("client-fanout"), receives the bundle of recent history when linked, and syncs app state such as contact names — [Meta Engineering](https://engineering.fb.com/2021/07/14/security/whatsapp-multi-device/).
- Unknown devices on the "Linked devices" list can read the account's messages, so the list should be checked — [Gulf News](https://gulfnews.com/lifestyle/your-whatsapp-could-still-be-linked-to-a-device-you-dont-use-or-dont-own-heres-how-to-check-1.500694345).

**Malicious library: lotusbail (December 2025)**
- It was a trojanized fork of the Baileys WhatsApp library on npm, reported by Koi Security.
- It worked as a real WhatsApp API while stealing messages, credentials (auth tokens) and contacts, with every message passing through a wrapper around the WebSocket client.
- It had more than 56,000 downloads and had been on the registry since May 2025.
- A hardcoded pairing code linked the attacker's device to the victim's account. That device stays linked even after the package is uninstalled, so victims must unlink devices by hand in WhatsApp.
- It included dozens of anti-debugging and anti-sandbox checks.
- Sources: [BleepingComputer](https://www.bleepingcomputer.com/news/security/malicious-npm-package-steals-whatsapp-accounts-and-messages/); [The Register, 22 Dec 2025](https://www.theregister.com/2025/12/22/whatsapp_npm_package_message_steal/); [SecurityWeek](https://www.securityweek.com/npm-package-with-56000-downloads-steals-whatsapp-credentials-data/); [The Hacker News](https://thehackernews.com/2025/12/fake-whatsapp-api-package-on-npm-steals.html).

**Device-linking abuse: GhostPairing (December 2025)**
- A fake page asks the victim for a phone number and triggers a genuine pairing request. The victim then types the code into WhatsApp and unknowingly authorizes the attacker's device. A QR-code variant also exists.
- There is no password change, logout or alert. The only reliable way to detect it is to check Linked Devices by hand.
- Advice: remove unknown devices, never type a pairing code a website asks for, and turn on two-step verification. Norton notes 2FA may not stop GhostPairing.
- Sources: [Gen Digital](https://www.gendigital.com/blog/insights/research/ghostpairing-whatsapp-attack); [Malwarebytes](https://www.malwarebytes.com/blog/news/2025/12/the-ghosts-of-whatsapp-how-ghostpairing-hijacks-accounts); [Norton](https://us.norton.com/blog/research/ghost-pairing).

**Brazil-focused malware that hijacks WhatsApp Web: SORVEPOTEL/Maverick (October–November 2025)**
- A phishing ZIP file, pitched as a receipt or similar document, arrives over WhatsApp from an already compromised contact.
- If WhatsApp Web is active on the infected PC, the malware uses that session to send the ZIP to all contacts and groups. Accounts are often banned for spam as a result.
- The payload, Maverick, checks the time zone, language and region and installs only on machines that appear to be in Brazil. It watches for 65 financial institutions, including major Brazilian banks.
- Securelist says its WhatsApp automation uses the open-source WPPConnect project plus Selenium.
- Sources: [Trend Micro](https://www.trendmicro.com/en_us/research/25/j/self-propagating-malware-spreads-via-whatsapp.html); [Securelist/Kaspersky](https://securelist.com/maverick-banker-distributing-via-whatsapp/117715/); [The Record](https://therecord.media/brazil-malware-whatsapp-sorvepotel); [The Hacker News](https://thehackernews.com/2025/10/researchers-warn-of-self-spreading.html); [Canaltech](https://canaltech.com.br/seguranca/pesquisadores-brasileiros-desmontam-campanha-de-virus-maverick-do-whatsapp-web/).

**Self-hosted gateway exposure**
- WAHA security alert (April 2025): some operators ran WAHA publicly exposed without protection and had their sessions compromised and accounts hacked. Its recommendations are a long random API key, keeping the API off the public internet (for example behind a VPN), and enforced authentication — [WAHA blog, Security Alert](https://waha.devlike.pro/blog/security-alert/).
- CVE-2026-6979: server-side request forgery in WAHA's media controller, affecting versions up to 2026.3.4, published to NVD on 2026-04-25. Suggested mitigations: limit outbound network access and put the API behind an authenticated reverse proxy — [SentinelOne](https://www.sentinelone.com/vulnerability-database/cve-2026-6979/); [OpenCVE](https://app.opencve.io/cve/CVE-2026-6979).
- CVE-2026-91997: Evolution API through 2.3.7 allows the IP allowlist on its Prometheus metrics endpoint to be bypassed (CVSS 5.3 in v3, 6.9 in v4) — [VulnCheck](https://www.vulncheck.com/advisories/evolution-api-through-2.3.7-prometheus-metrics-ip-allowlist-bypass); [Feedly](https://feedly.com/cve/CVE-2026-91997).
- OpenWA, another self-hosted gateway, had two flaws:
  - A viewer-level API key could read group invite codes (CVE-2026-91161) — [Feedly](https://feedly.com/cve/CVE-2026-91161).
  - Before 0.23.5, a viewer-role key could receive QR pairing codes over the WebSocket stream, which could let its holder link an outside device — [OpenCVE](https://app.opencve.io/cve/CVE-2026-91160). That this is CVE-2026-91160 is inferred from the search listing.
- whatsapp-mcp had a path traversal flaw and an HTTP API with no authentication, fixed in 0.2.1 (CVE-2026-46555) — [Tenable](https://www.tenable.com/cve/CVE-2026-46555).

**Legal security duties (detail in section 5)**
- LGPD art. 46 requires technical and administrative security measures against unauthorized access. Art. 48 requires communicating security incidents that may cause relevant risk or damage — [LGPD, Planalto](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).

### Inferences
Best practices for the barbershop:

**Limit what a compromise can expose.**
- Use a dedicated automation number, so a compromised session exposes only reminder and billing conversations, not the owner's main business chats.

**Treat the gateway operator as someone who can read everything.** Choose the vendor or hosting accordingly, with a contract (see section 5). Ask the vendor:
- where session files are stored and whether they are encrypted;
- who on their staff can access them;
- whether message content is logged;
- where the servers are located.

**Watch the account.**
- Check "Dispositivos conectados" every week. Only the expected devices should be there (the gateway plus the owner's own PC or phone); remove anything unknown.
- Turn on two-step verification (PIN).
- Never scan a QR code or type a pairing code on a page or app you don't control. Treat any unexpected request to "re-scan" as suspicious.

**If self-hosting:**
- Never expose the gateway API to the internet without authentication. Use a long random API key, a firewall, VPN or reverse proxy, and HTTPS.
- Keep the gateway updated; the 2026 CVE list above shows why.
- Pin dependency versions and install only the official package from its known maintainer; lotusbail shows the risk.
- Restrict shell access and encrypt the session files.

**Protect tokens and webhooks.**
- Keep API tokens on the server side (environment variables or a secrets store), never in browser or front-end code, and rotate them after any suspected leak.
- Authenticate incoming webhooks (shared secret or HMAC signature over HTTPS) and validate payloads. This is general good practice; I found no WhatsApp-gateway-specific source for it.

**Keep logs minimal.** Log only what is needed: message ID, message type, status, timestamp, and a masked phone number. Avoid full message text and payment details. This follows the LGPD necessity principle (art. 6, III) — [LGPD, Planalto](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).

**Protect reception PCs.** Do not leave WhatsApp Web open on a reception PC used for e-mail or downloads, or at least keep antivirus on it. SORVEPOTEL abused exactly these open sessions.

### Gaps
- I found no confirmed public case of a Brazilian commercial QR-gateway SaaS leaking its customers' WhatsApp data. This is absence of evidence only; I did not audit vendors.
- How gateway vendors protect session files (encryption at rest, staff access) is generally undocumented. I contacted no vendors (read-only constraint).
- I could not confirm which WAHA version fixes CVE-2026-6979, and I did not check the Evolution API GitHub security advisories directly.

## 5. LGPD and consumer-law obligations for appointment reminders and billing notices sent by WhatsApp in Brazil

### Takeaway
**Legal bases**
- Appointment confirmations and reminders fit LGPD art. 7, V (execution of a contract or preliminary procedures requested by the data subject).
- Routine billing notices to club members fit the same basis.
- Collecting overdue amounts can also rely on art. 7, X (credit protection) or on the regular exercise of rights. Neither removes the duties of necessity and adequacy.
- Legitimate interest (art. 7, IX) is possible but needs a documented balancing test.
- Marketing should get its own explicit opt-in, both to satisfy WhatsApp's opt-in policy and to be safe under the LGPD.

**The gateway vendor**
- The vendor is an operador (processor) acting on the barbershop's instructions (art. 39), so a written contract is needed.
- If its servers are abroad, the transfer needs an art. 33 mechanism. The ANPD's standard contractual clauses had to be incorporated by 23 August 2025.
- Incidents must be reported to the ANPD and to data subjects within 3 business days (Res. 15/2024). Small agents get flexibilities (Res. 2/2022).

**Consumer law on billing (CDC)**
- No ridicule, embarrassment or threats (art. 42).
- Identify the supplier in billing documents (art. 42-A).
- Never interfere with the debtor's work, rest or leisure (art. 71, a crime).
- Practice and Procons point to business hours: 8h–20h as a reasonableness reference.

### Cited Findings
**Legal bases (LGPD)**
- Art. 7 allows processing, among other cases:
  - "V – quando necessário para a execução de contrato ou de procedimentos preliminares relacionados a contrato do qual seja parte o titular, a pedido do titular dos dados";
  - "IX – quando necessário para atender aos interesses legítimos do controlador ou de terceiro, exceto no caso de prevalecerem direitos e liberdades fundamentais do titular";
  - "X – para a proteção do crédito".
  - [LGPD, Planalto](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm)
- Art. 10 limits legitimate interest to legitimate purposes grounded in concrete situations. These include supporting and promoting the controller's activities and providing services that benefit the data subject. Only strictly necessary data may be used, transparency is required, and the ANPD may ask for a data protection impact report (RIPD). Art. 18 §2 lets the data subject object to processing based on a non-consent basis if the LGPD is breached — [LGPD, Planalto](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).
- In its analysis of WhatsApp's privacy policy, the ANPD said legitimate interest depends on a balancing test and cannot prevail over the data subject's rights and freedoms. The controller must document which data is processed and for what purposes — [ANPD, Nota Técnica 19/2021](https://www.gov.br/anpd/pt-br/assuntos/noticias/NotaTcnica19.2021.CGF.ANPD.pdf).
- An Insper study on payment institutions concludes that the balancing test should be carried out and documented — [Insper repository](https://repositorio-api.insper.edu.br/server/api/core/bitstreams/f86036e4-4b4a-475d-b9d7-17378e5995a2/content).
- Credit protection as a basis:
  - Legal commentary holds that LGPD art. 7 supports processing for credit recovery — [Jus.com.br](https://jus.com.br/artigos/86095/recuperacao-de-credito-sob-a-otica-da-lgpd).
  - The CNPD working group GT5 final report (May 2026, non-binding) says the scope of credit protection "não se limita à avaliação de capacidade de pagamento" — [CNPD GT5 report](https://www.gov.br/anpd/pt-br/cnpd-2/grupos-de-trabalho/gt5-relatorio-final-e-parecer-conclusivo-cnpd.pdf/@@display-file/file).
  - A court decision held that the credit-protection basis waives consent but not adequate processing. Disclosing a consumer's phone numbers was ruled unnecessary for credit protection, and damages were awarded — [Conjur, 2021](https://www.conjur.com.br/2021-mai-06/serasa-indenizar-divulgar-numeros-telefone//?print=1).
- Vendor sources, of uncertain quality:
  - A 2026 blog on collecting debts over WhatsApp names execution of a contract (art. 7, V) as the most applicable basis — [SocialHub](https://www.socialhub.pro/blog/recuperacao-debito-whatsapp-inadimplente-legal/).
  - A 2026 source classifies payment reminders as legitimate interest, to be assessed case by case — [SocialHub, LGPD WhatsApp 2026](https://www.socialhub.pro/blog/lgpd-whatsapp-marketing-2026-compliance/).
  - A messaging vendor says promotional messages usually call for consent and explicit opt-in management — [Message Central](https://www.messagecentral.com/pt-br/blog/lgpd-whatsapp-business).
- Under the WhatsApp platform policy, every business-initiated message needs a prior opt-in, and Meta recommends a separate opt-in for each category — [Meta for Developers](https://developers.facebook.com/documentation/business-messaging/whatsapp/getting-opt-in).

**Controller, operador (processor) and the contract with the gateway**
- The ANPD's guide on processing agents defines the operador as the party that processes personal data on the controller's behalf — [ANPD, Guia Orientativo de Agentes de Tratamento (2nd version)](https://www.gov.br/anpd/pt-br/documentos-e-publicacoes/Segunda_Versao_do_Guia_de_Agentes_de_Tratamento_retificada.pdf/).
- Relevant LGPD articles — [LGPD, Planalto](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm):
  - Art. 39: the operador must process data according to the controller's instructions, and the controller checks compliance.
  - Art. 37: the controller and the operador must keep records of processing, especially when it is based on legitimate interest.
  - Art. 42 §1, I: the operador is jointly liable when it breaches the LGPD or does not follow the controller's lawful instructions.
  - Art. 46: security measures.
  - Art. 48: incident communication.
  - Art. 52: sanctions, including fines of up to 2% of revenue in Brazil, capped at R$ 50 million per infraction, publication of the infraction, and blocking or deletion of the data.

**Small processing agents**
- Resolução CD/ANPD nº 2/2022, issued under LGPD art. 41 §3:
  - It eases obligations for small processing agents, including double deadlines to answer data subjects' requests.
  - The easing does not apply to small agents that carry out high-risk, large-scale processing.
  - The agent assesses its own status and must prove it if the ANPD asks.
  - [Demarest guide for small agents](https://www.demarest.com.br/wp-content/uploads/2022/03/DEMAREST-Guia-LGPD-para-os-Agentes-de-Tratamento-de-Pequeno-Porte.pdf)
- The ANPD's information-security guide for small agents is non-binding good practice — [ANPD guide](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/anonimizado___guia_orientat-_seg_da_inf_p_atpp.pdf).

**Security incidents (Res. CD/ANPD 15/2024)**
- The controller must notify the ANPD and the affected data subjects within three business days of learning that an incident affected personal data. Information may be supplemented within 20 business days of the first notice. A record of every incident, including those not notified, must be kept for at least five years — [Mattos Filho](https://www.mattosfilho.com.br/unico/regulamento-incidente-seguranca/); [Mayer Brown, May 2024](https://www.mayerbrown.com/pt/insights/publications/2024/05/anpd-approves-data-breach-notifying-regulation); [Normas Brasil, Res. 15/2024](https://www.normasbrasil.com.br/norma/resolucao-15-2024_458235.html).
- Sources disagree on small agents: one says the 3-day deadline does not apply to them under Res. 2; another says their deadlines are doubled — [Contábeis](https://www.contabeis.com.br/artigos/65013/comunicacao-de-incidentes-de-seguranca-com-dados-pessoais/).

**International transfer (gateway or servers abroad)**
- LGPD art. 33 permits international transfers only in listed cases:
  - adequacy;
  - controller guarantees through specific clauses, standard contractual clauses, global corporate rules, or seals and certifications;
  - specific and prominent consent;
  - when necessary for the cases in art. 7, II, V and VI (art. 33, IX).
  - [LGPD, Planalto](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm)
- Under Resolução CD/ANPD 19/2024, the grace period for incorporating the ANPD standard contractual clauses ended on 23 August 2025. The ANPD president said companies can still comply through other art. 33 mechanisms, but those relying on the clauses without incorporating them may face enforcement. Equivalent foreign clauses, such as the EU SCCs, are not recognized so far — [Mattos Filho](https://www.mattosfilho.com.br/?p=115485); [Mayer Brown, Aug 2025](https://www.mayerbrown.com/pt/insights/publications/2025/08/end-of-grace-period-implementation-of-brazils-standard-contractual-clauses-in-international-transfers-of-personal-data); [Migalhas, "Envio de dados ao exterior no radar fiscalizatório da ANPD"](https://www.migalhas.com.br/quentes/449475/envio-de-dados-ao-exterior-entra-no-radar-fiscalizatorio-da-anpd); [Migalhas de Peso](https://www.migalhas.com.br/depeso/435512/prazo-da-anpd-para-transferencia-de-dados-chega-ao-fim).

**Retention**
- LGPD arts. 15–16: processing ends when its purpose is achieved or the data is no longer needed, at the end of the processing period, or on the data subject's request. Data must then be deleted, but may be kept to meet a legal or regulatory obligation, among other exceptions — [LGPD, Planalto](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).

**Consumer law (CDC) on billing and collection**
- Relevant articles — [CDC, Planalto](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm):
  - Art. 42: "Na cobrança de débitos, o consumidor inadimplente não será exposto a ridículo, nem será submetido a qualquer tipo de constrangimento ou ameaça." Its sole paragraph gives a consumer charged an undue amount the right to repayment of double what was overpaid, unless the error was justifiable.
  - Art. 42-A: every billing document must show the supplier's name, address and CPF/CNPJ.
  - Art. 71 makes it a crime, punished with 3 months to 1 year of detention plus a fine, to use in debt collection threats, coercion, false or misleading statements, or "qualquer outro procedimento que exponha o consumidor, injustificadamente, a ridículo ou interfira com seu trabalho, descanso ou lazer".
- Case law and doctrine:
  - TJDFT case-law digest on the art. 42 ban on embarrassing or ridiculing the consumer — [TJDFT](https://www.tjdft.jus.br/consultas/jurisprudencia/jurisprudencia-em-temas/cdc-na-visao-do-tjdft-1/praticas-abusivas/proibicao-de-constrangimentos-ou-exposicao-do-consumidor-ao-ridiculo).
  - TJ-RN found recurring, threatening and aggressive collection by a bank (77 e-mails over a time-barred debt) abusive and indemnifiable under art. 42 — [Conjur](https://www.conjur.com.br/?p=848602).
  - A 2020 case involved hundreds of calls and messages, including at night and on weekends and holidays — [Migalhas (decision PDF, 2020)](https://www.migalhas.com.br/arquivos/2020/7/F0E0677F6BD026_decisao2sky.pdf).
  - Doctrine treats the harm from abusive collection as presumed (in re ipsa) — [Migalhas de Peso](https://www.migalhas.com.br/depeso/356442/o-dano-moral-presumido-na-cobranca-abusiva); [Benjamin/Marques/Bessa, chapter hosted by STJ](https://bdjur.stj.jus.br/jspui/bitstream/2011/172372/capitulo_praticas_abusivas_benjamin_10.ed.pdf).
  - None of the decisions found was specifically about WhatsApp message volume.
- Procons:
  - No federal rule fixes hours for collection by WhatsApp. A Procon-MG opinion of September 2024 on rules for phone debt collection describes 8h–20h as a common-sense reference — [Procon-MG/MPMG](https://mpmg.mp.br/data/files/F0/E2/FF/33/6002291041383A19760849A8/Pareceres-CDC-Manifestacao-Normas%20federais%20e%20municipais%20disciplinadoras%20da%20cobranca%20dividas%20consumidores%20por%20via%20telefonica-Procon-MG-2set24.pdf).
  - For São Paulo, a search summary reported contact hours of Monday–Friday 8h–20h and Saturday 8h–14h. I did not verify which norm sets these hours or whether it covers collection or only telemarketing — [Consumidor Moderno](https://consumidormoderno.com.br/lei-paulista-envio-mensagens-whatsapp-sms/).
  - In São Paulo, the Procon-SP telemarketing block list was extended to WhatsApp and SMS. Thirty days after a number is registered, companies may no longer call or message it, and violators can be fined — [Contábeis](https://www.contabeis.com.br/noticias/46682/sp-consumidor-pode-bloquear-contato-de-telemarketing-por-whatsapp-e-sms/); [TI Inside, 2021](https://tiinside.com.br/15/03/2021/procon-sp-proibe-telemarketing-com-uso-de-whatsapp-bots-e-sms/).
  - IDEC's position: "cobrar pode, mas sem constranger o devedor" — [IDEC](https://idec.org.br/idec-na-imprensa/cobrar-pode-mas-sem-constranger-o-devedor).

### Inferences
**Mapping messages to legal bases.** This needs lawyer sign-off.

| Message | Legal basis | Note |
|---|---|---|
| Booking confirmation, 24h reminder, reschedule/cancel notice | Art. 7, V | The customer requested the appointment. |
| Club charge reminder before and on the due date | Art. 7, V | The subscription contract. |
| Overdue notice (1–2 messages) | Art. 7, V and/or X | Minimal data, neutral tone. |
| Promotions, birthday offers, reactivation | Separate opt-in (consent) | Legitimate interest (art. 10, I) is arguable under the LGPD, but WhatsApp's policy and the SP block list make explicit opt-in the safer route. |

**Transparency.** Update the privacy notice and the booking page to name WhatsApp as a channel. Say which messages are sent, from which number, and that a technology provider (operador) sends them. Explain how to stop: reply SAIR or ask at the counter.

**Contract with the gateway vendor (operador).** It should cover:
- processing only on the barbershop's instructions;
- confidentiality of staff;
- security measures (encryption, access control, not logging message content);
- incident notice to the barbershop within, say, 24–48 hours, so the barbershop can meet the 3-business-day ANPD deadline;
- a list of sub-processors and the hosting location;
- an international-transfer mechanism (ANPD standard contractual clauses) if data leaves Brazil;
- deletion or return of data and session files when the contract ends;
- cooperation with data-subject requests;
- audit rights.

The vendor's server location matters. A server outside Brazil means an art. 33 mechanism is needed. Art. 33, IX (transfer necessary to perform the contract) may be arguable for pure appointment messages, but that needs legal confirmation.

**Retention, as a suggested schedule.**
- Delivery logs: a few months, for support and evidence of sending.
- Opt-in and opt-out records: kept while the relationship lasts plus a defensible period.
- Billing records: per tax and civil limitation rules.
- Gateway session and message copies: deleted or kept to a minimum.
- Clear WhatsApp media and chats on the dedicated phone periodically if they are not needed.

**What a billing message should look like.**
- Identify the barbershop (name and CNPJ, and an address or link to them), per art. 42-A.
- Give the amount, due date and payment link, in a neutral tone with no threats.
- Send it only to the account holder, never to third parties or groups.
- Send within business hours (8h–20h on weekdays, shorter on Saturdays, none on Sundays or holidays), which respects art. 71's "descanso ou lazer".
- Keep the number of notices small, for example: before the due date, on the due date, and one or two after it.
- Stop and hand over to a human when the customer disputes the charge.
- Refund double any amount charged by mistake unless the error was justifiable (art. 42, sole paragraph).

**Small-agent status.** A single barbershop is likely a small processing agent (microempresa or small company). Sending reminders to its own customers is unlikely to count as "high-risk, large-scale", but the barbershop should keep a simple record of processing and a contact channel for data subjects.

### Gaps
- I found no ANPD, Senacon or Procon guidance specifically on WhatsApp appointment reminders or on businesses using WhatsApp gateways. The CDC rules and case law found concern collection in general.
- I found no case law confirming whether a WhatsApp message counts as a "documento de cobrança" under CDC art. 42-A.
- Res. 2/2022 is generally understood to exempt small agents from appointing an encarregado (DPO), provided they offer a channel for data subjects, and to allow a simplified record of processing. I did not verify this in this session.
- Exactly how incident deadlines apply to small agents under Res. 15/2024 is unclear; the sources conflict.
- I did not check what the ANPD's 2025 change of status into a regulatory agency means in practice, nor any 2026 ANPD guidance.
- I did not check state rules on collection hours beyond SP and MG, and the barbershop's state is not specified in this note.
- I found no court amounts for moral damages in WhatsApp-specific collection cases.
