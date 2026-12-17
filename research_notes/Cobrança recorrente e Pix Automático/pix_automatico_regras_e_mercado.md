# Pix Automático: rules, providers with an API, costs, adoption and alternatives (as of December 2026)

Notes compiled 17 Dec 2026. Every source carries a date. When a page had no visible date in the search results it says "undated", and anything published before 2026 is flagged "(pre-2026, may be outdated)". **Research conditions:** direct fetch of bcb.gov.br and finsidersbrasil.com.br failed in this environment (the hosts are not on the session's network allowlist), so the BCB rules below come from search-engine summaries and excerpts of the BCB documents plus provider and press sources. They were not read in full. The web-search budget ran out before the last two checks (Inter's fee; bolepix and cobv costs), so those are listed as gaps.

## 1. How Pix Automático works end to end (launch, status, jornadas, payer controls, timing of charges, retries, cancellation and failure)

### Takeaway
Pix Automático went live nationally on 16 Jun 2025. The payer gives a one-time authorization in their own bank app, by push request, QR code/copia-e-cola/link, or a QR code that also pays the first charge. After that the receiver schedules each charge 2 to 10 days before the due date, and the payer's bank debits on the due date (two attempts that day). Up to 3 extra retries within 7 days happen only if the authorization was created with the "PERMITE_3R_7D" policy. The payer can set a maximum amount, cancel any single charge until 23:59 the day before, and revoke the whole authorization at any time. A failed charge does not cancel the authorization.

### Cited Findings

**Launch and regulatory status**
- Banks began offering Pix Automático on Monday 16 Jun 2025, with individuals (PF) as payers and companies as receivers. The BCB says it works like débito automático but without the bilateral convênios between company and bank that had limited débito automático to large companies. To adhere, a company or MEI only has to ask its bank — [Agência Brasil, Jun 2025 (pre-2026, may be outdated)](https://agenciabrasil.ebc.com.br/economia/noticia/2025-06/bancos-passam-oferecer-pix-automatico-partir-desta-segunda)
- Banco do Brasil went first, at the end of May 2025. Bradesco offered it early to its own PF/PJ clients. Itaú's early version worked only between its own clients, and receiving companies had to go through their account manager — [CNN Brasil, Jun 2025 (pre-2026)](https://www.cnnbrasil.com.br/economia/financas/pix-automatico-bancos-se-antecipam-e-ja-oferecem-o-servico-veja-quais/)
- History: in Dec 2023 the BCB had announced Pix Automático as mandatory from Oct 2024. The date later slipped to Jun 2025 — [Agência Brasil, Dec 2023 (pre-2026)](https://agenciabrasil.ebc.com.br/economia/noticia/2023-12/pix-automatico-passara-ser-obrigatorio-em-outubro-de-2024)
- Payer side: the BCB FAQ says payer PSPs "deverão ser implementadas todas as jornadas de autorização previstas, de forma que um pagador possa conceder autorização independentemente das jornadas de autorização implantadas pelas empresas recebedoras". The same FAQ also contemplates a payer PSP that "não disponibiliza para todos os seus usuários pagadores todas as jornadas" — [BCB, FAQ Pix Automático participantes (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf)
- Sources disagree on who is obliged on the payer side. Matera: mandatory for institutions that offer Pix to PF, and optional for PJ clients except at PJ-only institutions — [Matera (undated)](https://www.matera.com/br/blog/regras-de-adesao-pix-automatico/). RTM: only institutions with more than 500 mil active accounts — [RTM (undated, likely pre-2025)](https://rtm.net.br/pix-automatico/). Metrópoles: "se torna obrigatório a partir desta 2ª" — [Metrópoles, Jun 2025 (pre-2026)](https://www.metropoles.com/negocios/pix-automatico-se-torna-obrigatorio-a-partir-desta-2a-saiba-tudo). Celcoin: all banking institutions — [Celcoin (2026)](https://celcoin.com.br/articles/vale-a-pena-pix-automatico/). Unresolved.
- The receiver side is optional for PSPs. Resolução BCB 360/2023 (as amended) says: "A oferta de Pix Automático para usuário recebedor é facultativa" and "O prestador de serviços de pagamento do usuário recebedor que detenha a sua conta pode escolher quais, entre as jornadas previstas no § 1º do art. 11-Q ... serão por ele ofertadas" — [Resolução BCB nº 360 of 07/12/2023 via LegisWeb (base text pre-2026)](https://www.legisweb.com.br/legislacao/?id=452911)
- Since 1 Jan 2026, Resolução BCB nº 505/2025 together with Resolução CMN nº 5.251/2025 requires Pix Automático instead of interbank débito automático when the receiver is a PJ (payer and receiver at different banks). Intrabank débito automático continues. Sources: [Celcoin (2026)](https://celcoin.com.br/articles/pix-automatico-banco-central/), [Skalacode (2026)](https://skalacode.com/blog/pix-automatico-cobranca-hibrida-2026), [Stone (undated)](https://conteudo.stone.com.br/debito-automatico-entre-bancos-vai-acabar), [Cora (undated)](https://www.cora.com.br/blog/pix-fim-do-debito-automatico-com-boletos/). These are all secondary and were not checked against the BCB text. Some outlets describe it as "Pix Automático obrigatório para todos os bancos em jan/2026", which looks like a conflation with this rule — [Brasil GEO (2026)](https://brasilgeo.ai/ecommerce/mercado/pix-automatico-e-o-novo-recorrente/)
- Changes for 2027. Resolução BCB nº 587 was reportedly published in the DOU on 21 Sep 2026. It allows Pix Automático from contas-salário from 1 Jul 2027, and its rules for cobrança híbrida (a boleto and a Pix QR code in one document, with the QR optional for banks) take effect 1 Feb 2027 — [Agência Brasil, Nov 2026](https://agenciabrasil.ebc.com.br/economia/noticia/2026-11/pix-tera-novas-regras-de-seguranca-e-melhorias-em-2027); [Mixvale, 07 Oct 2026](https://www.mixvale.com.br/2026/10/07/banco-central-autoriza-pix-automatico-para-contas-salario-em-2027/); [O Fluminense (2026)](https://ofluminense.com.br/pix-novas-regras-2027-cobranca-hibrida-conta-salario/). Conflict: a fintech blog says the BCB confirmed at the 28ª plenária do Fórum Pix (26 Mar 2026) that contas-salário would be allowed "a partir de julho" — [Finfy/Luby (2026)](https://finfy.luby.com.br/blog/pix-automatico-em-lote-o-que-muda-para-fintechs-em-agosto-de-2026/). Another says the 2026 review "habilitou o Pix Automático em contas-salário" — [Brasil Inovador (late 2026)](https://brasilinovador.com.br/banco-central-do-brasil-define-agenda-do-pix-para-2027-com-foco-em-pix-automatico-seguranca-e-bloqueio/)
- Limits: from 1 Oct 2026 a customer can request a higher or lower daily limit for Pix Automático too, without automatic approval. The only source is a low-authority local news site — [SapucaiaNews (2026)](https://www.sapucaianews.com.br/noticia/53448/banco-central-muda-regra-para-limites-do-pix-autom-aacute-tico)

**Authorization journeys (jornadas)**
- There are 4 jornadas: "A concessão da autorização pelo usuário pagador pode ser operacionalizada por meio de 4 jornadas distintas" — [BCB, Manual de Tempos do Pix (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/IX_ManualdeTemposdoPix.pdf)
- **Jornada 1 (push / "solicitação de confirmação"):** the company sends the request through its PSP, and the payer gets a notification in the bank app to confirm. There is no QR code, and it resembles débito automático — [BCB Manual de Tempos (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/IX_ManualdeTemposdoPix.pdf); [Kobana help (undated)](https://ajuda.kobana.com.br/pt-BR/articles/15069930-o-que-e-o-pix-automatico-e-como-ele-funciona). The receiver needs the payer's bank data: in Celcoin's API the call carries the receiver's CNPJ, the payer's bank details, the valor máximo per cycle and the periodicity — [Celcoin (2026)](https://celcoin.com.br/articles/pix-automatico-para-empresas-clientes/283/). The BCB FAQ warns that "a inexistência de conta transacional ativa do usuário pagador ou dos dados que permitem a correta identificação do pagador pode levar à não conclusão de uma autorização" — [BCB FAQ (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf)
- **Jornadas 2, 3 and 4 use QR codes** (a "QR Code composto" in 2, 3 and 4). These QR codes must also work through Pix Copia e Cola. The payer's PSP reads the location in the QR and calls the receiver PSP's API Pix to show the recurrence details — [BCB FAQ (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf); [Iugu API reference, "Pix Automático Recebedor - Jornada 2" (undated)](https://dev.iugu.com/reference/pix-automatico-jornada-2). Jornada 2 is authorization only, with no payment.
- **Jornada 3:** a single QR holds an immediate charge (or one with a due date) plus the recurrence data. The payer pays the first charge and authorizes the rest in one read, and the payment depends on accepting the recurrence — [BCB Guia de implementação do Pix Automático v1.3 (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf); [Kobana (undated)](https://ajuda.kobana.com.br/pt-BR/articles/15069930-o-que-e-o-pix-automatico-e-como-ele-funciona); [Delfinance (undated)](https://docs.delfinance.com.br/guias/pix/pix-automatico/jornada-4-oferta)
- **Jornada 4:** the QR carries a charge (cobv or a static QR) plus an offer of recurrence. The payer pays first and is offered adhesion afterwards: "pagamento obrigatório, adesão opcional" — [Delfinance (undated)](https://docs.delfinance.com.br/guias/pix/pix-automatico/jornada-4-oferta); [Celcoin docs "Autorização - Jornada 4" (undated)](https://developers.celcoin.com.br/docs/recebedora-jornada-3-copy). Conflict: Caixa's FAQ describes the jornada 4 QR as carrying only the recurrence — [Caixa FAQ Convênio Pix Automático, Apr 2025 (pre-2026)](https://www.caixa.gov.br/empresa/pagamentos-recebimentos/recebimentos/pix-automatico/Documents/FAQ_Convenio_Pix_Automatico.pdf)
- Typical examples: jornada 3 is a matrícula paid now with authorization for the monthly fees; jornada 4 is an electricity bill paid now with an offer to automate later bills — [ONZ docs (undated)](https://developers.onz.software/docs/cobrancas/pix-automatico-jornadas/); see also [Transfeera docs (undated)](https://docs.transfeera.dev/docs/pix-automatico-jornadas)
- Examples of link-based flows: Vindi creates an immediate charge at authorization, and its consent link expires in 60 minutes — [Vindi Pagamentos API quick guide (undated)](https://atendimento-pagamentos.vindi.com.br/a/pix-autom%C3%A1tico-na-vindi-guia-r%C3%A1pido-de-integra%C3%A7%C3%A3o-api/). Mercado Pago creates a "link de adesão" to share on WhatsApp — [Mercado Pago blog (undated)](https://www.mercadopago.com.br/blog/pix-automatico-vender-pacotes-assinaturas). In InfinitePay's app the merchant enters the client and terms in "JIM", which generates a code the client types into their bank app — [InfinitePay help (undated)](https://ajuda.infinitepay.io/pt-BR/articles/16986492-como-receber-com-o-pix-automatico)

**Payer controls**
- Cancelling a single scheduled charge: allowed until 23:59 of the day before the settlement date — [BCB Guia v1.3 (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf); [Jornal do Brasil, 23 Oct 2026](https://www.jb.com.br/editorias/2026/10/23/pix-automatico-cancelar-cobranca-app-banco.html)
- Revoking the whole authorization: allowed at any time in the bank app. One site notes that charges already scheduled for that same day still execute — [AutoPix (undated)](https://autopix.com.br/pix-automatico); [TecStudio (undated)](https://www.tecstudio.com.br/aplicativos/pix-automatico-como-cancelar-uma-cobranca-ou-toda-a-autorizacao/). Example from Cora's app: Pix > Pix Automático > authorization > "Cancelar". The status then becomes "Inativa" and "a empresa não poderá mais agendar novos débitos" — [Cora help (undated)](https://www.cora.com.br/ajuda/pix/como-cancelar-a-autorizacao-de-um-pix-automatico/)
- Maximum amount: the payer can set a ceiling per charge, and a charge above it is not scheduled. The ceiling is checked when the charge is scheduled, so a later change does not affect charges already scheduled — [BCB Guia v1.3 (undated), via search summary](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf). Sources disagree on whether the payer can edit the mandate only until 23:59 of the day before (Celcoin) or at any time — [Celcoin (2026)](https://celcoin.com.br/articles/vale-a-pena-pix-automatico/)
- Notifications: the payer's bank must notify the payer right after the charge is scheduled — [BCB Guia v1.3 (undated), via summary](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf). InfinitePay says the payer gets "apenas um aviso dois dias antes" — [InfinitePay, Gestão de Cobrança (undated)](https://ajuda.infinitepay.io/pt-BR/articles/7263087-como-funciona-a-gestao-de-cobranca). For cross-border Stripe accounts, the customer's bank sends a notice 3 days before each charge with the amount and a cancel option — [Cancelflow (2026)](https://cancelflow.dev/blog/stripe-pix-automatico-brazil-cross-border-churn)
- Fees: the payer cannot be charged. The receiving PSP may charge the receiver — [BCB Guia v1.3 (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf)
- Recurrence parameters: weekly, monthly, quarterly, semiannual and annual; bimonthly is not supported — [Woovi docs (undated)](https://developers.woovi.com/en/docs/woovi-prompts/pix-automatico). Iugu lists the same five frequencies — [Iugu docs (undated)](https://dev.iugu.com/docs/cobran%C3%A7as-recorrentes-por-api-pix-autom%C3%A1tico). The amount can be fixed or variable within the authorized limits — [Asaas docs, "Diferença entre Pix Recorrente e Pix Automático" (undated)](https://docs.asaas.com/docs/diferen%C3%A7a-entre-pix-recorrente-e-pix-autom%C3%A1tico)

**Sending each charge, settlement and retries**
- The receiver must create the payment instruction (agendamento) between 2 and 10 days before the due date. Sources write this as "entre D+2 e D+10", and only one charge per period is allowed — [IXC Soft ERP wiki (undated)](https://wiki-erp.ixcsoft.com.br/documentacao/guias-tutoriais/carteira-de-cobranca/integracoes-carteira-de-cobranca/integracoes-bancarias---pix/integracoes-bancarias---pix-automatico.html). Celcoin: the instruction references the payer's Authorization ID within "D+2 a D+10 antes do vencimento", settlement is D+0, and confirmation arrives by webhook. It recommends releasing the service only after the settlement webhook — [Celcoin technical guide (2026)](https://celcoin.com.br/articles/como-integrar-pix-automatico/)
- On the due date, one summary says the payer's bank makes two attempts, between 0h and 8h and between 18h and 21h — [IXC Soft wiki (undated)](https://wiki-erp.ixcsoft.com.br/documentacao/guias-tutoriais/carteira-de-cobranca/integracoes-carteira-de-cobranca/integracoes-bancarias---pix/integracoes-bancarias---pix-automatico.html); [Jornal BITS (undated)](https://jornalbits.com.br/financas/pix-automatico-como-funciona/). PaymentBrief, citing BCB documentation, says a failed charge gets a mandatory second attempt the same night, regardless of the retry policy — [PaymentBrief (undated)](https://paymentbrief.com/articles/pix-automatico-recurring-debit-operations/)
- The retry policy is set by the receiver when it creates the recurrence. "NAO_PERMITE" is the default per Banrisul's manual. "PERMITE_3R_7D" allows up to 3 more attempts on different days within 7 days of the settlement date, never past the day before the next cycle — [Banrisul, Orientações CNAB 750 Pix Automático (undated)](https://www.banrisul.com.br/bob/data/Orientacoes-para-Arquivo-Padronizado-CNAB750-Pix-Automatico.pdf?cache=0); [PaymentBrief (undated)](https://paymentbrief.com/articles/pix-automatico-recurring-debit-operations/)
- The receiver requests each retry through the API. At Efí the endpoint is `POST /v2/cobr/:txid/retentativa/:data` — [Efí API docs, Pix Automático (undated)](https://dev.efipay.com.br/en/docs/api-pix/pix-automatico/). At Iugu the default retry setting is "não permitida" — [Iugu docs (undated)](https://dev.iugu.com/docs/cobran%C3%A7as-recorrentes-por-api-pix-autom%C3%A1tico)
- Secondary sources give conflicting retry counts: "duas tentativas no dia do vencimento e até quatro retentativas em até sete dias corridos" versus Santander's "até três tentativas adicionais nos dias seguintes" — [IXC wiki, Santander page (undated)](https://wiki-erp.ixcsoft.com.br/documentacao/guias-tutoriais/carteira-de-cobranca/integracoes-carteira-de-cobranca/integracoes-bancarias---pix/integracoes/santander---pix-cobranca-e-pix-automatico). Jornal BITS cites IN BCB 513/2024: retries in the following 7 days happen only if the authorization allows them, and "a falha não cancela a autorização" — [Jornal BITS (undated)](https://jornalbits.com.br/financas/pix-automatico-como-funciona/)
- Interest and fines: Santander says "o Pix Automático não possui incidência de juros e multa", while IXC says the debt can be renegotiated with juros/multa in the next cycle. Conflict — [IXC Santander page](https://wiki-erp.ixcsoft.com.br/documentacao/guias-tutoriais/carteira-de-cobranca/integracoes-carteira-de-cobranca/integracoes-bancarias---pix/integracoes/santander---pix-cobranca-e-pix-automatico); [IXC Pix Automático page](https://wiki-erp.ixcsoft.com.br/documentacao/guias-tutoriais/carteira-de-cobranca/integracoes-carteira-de-cobranca/integracoes-bancarias---pix/integracoes-bancarias---pix-automatico.html)
- There is no automatic chargeback; refunds are negotiated with the receiver — [PagBrasil (undated)](https://www.pagbrasil.com/pt-br/metodos-de-pagamento/pix-automatico/). For fraud the payer can ask for the MED, and for an unknown request the advice is to "recusar e marcar 'não reconhece a empresa'" — [Proteste (undated)](https://seudireito.proteste.org.br/pix-automatico-nao-reconhecido-o-que-fazer/)
- PagBrasil notes that Pix Automático guarantees consent but does not automate the merchant's full collection workflow, so retries and reconciliation stay with the merchant or a platform — [PagBrasil (undated)](https://www.pagbrasil.com/pt-br/metodos-de-pagamento/pix-automatico/)
- At Iugu, switching a subscription from Pix Automático to card cancels the recurrence asynchronously — [Iugu docs (undated)](https://dev.iugu.com/docs/cobran%C3%A7as-recorrentes-por-api-pix-autom%C3%A1tico)

### Inferences
- A monthly subscription system needs these pieces:
  - Create the authorization at signup by QR code or link, ideally jornada 3 so the first month is paid in the same step.
  - Run a daily job that schedules each charge 2 to 10 days ahead (for example 5 to 7 days, which leaves room for errors).
  - Consume webhooks for authorization accepted, rejected and cancelled, and for charge scheduled, settled and failed.
  - Choose the retry policy when the authorization is created (PERMITE_3R_7D, if the provider allows it, to recover insufficient-balance failures).
  - Fall back to a one-off Pix charge (cob, cobv or link) once retries run out.
- Jornada 1 is impractical for a small club because it needs the payer's bank account data. QR or link journeys (2 or 3) are the realistic path.
- Pix Automático removes card-type involuntary failures such as expiry or limit, but adds "insufficient balance" failures. Because the payer can revoke with a few taps, the merchant learns about voluntary churn only through cancellation webhooks.

### Gaps
- BCB primary texts (Guia v1.3, FAQ, Res. BCB 482/2025, 505/2025 and 587/2026, IN BCB 513/2024) were seen only through search excerpts because bcb.gov.br could not be fetched here. Version dates of the BCB manuals are unknown.
- The exact due-date attempt windows and the number of retries could not be confirmed in a primary text, and secondary sources conflict.
- Whether a price change under a fixed-amount authorization (for example a plan upgrade) requires a new authorization: not found. Stripe's docs advise setting the mandate ceiling high enough to cover price changes — [Cancelflow (2026)](https://cancelflow.dev/blog/stripe-pix-automatico-brazil-cross-border-churn).
- The effective date for contas-salário conflicts (Jul 2026 vs 1 Jul 2027).

## 2. Who can receive through Pix Automático (receiver requirements)

### Takeaway
Only legal entities can receive (PJ, including EI and MEI). The CNPJ must have been active for at least 6 months, with no signs of fraud. The receiver must contract the service with a PSP that offers the "recebedor" role, which is optional for PSPs, and that PSP must vet the company before and during the contract. So every new provider means a new approval process.

### Cited Findings
- The regulatory text published in the DOU on 9 Jun 2025 limits the offer to a "pessoa jurídica que esteja com número de inscrição no CNPJ ativo há pelo menos seis meses e não possua indícios de cometimento de fraude". It also covers "pessoas jurídicas, EI ou MEI com CNPJ ativo há pelo menos seis meses" — [Diário Oficial da União, 09 Jun 2025 (pre-2026)](https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer?jornal=515&pagina=219&data=09%2F06%2F2025&captchafield=firstAccess); [Nação Digital (2026)](https://nacao.digital/blog/pix-automatico/)
- The 6-month rule is attributed to Resolução BCB nº 482/2025, "em vigor desde 16/06/2025" — [Celcoin (2026)](https://celcoin.com.br/articles/pix-automatico-empresas-guia/). One source instead cites Resolução BCB nº 1/2020; the 482/2025 attribution is better supported. Sicoob's guide also cites Res. BCB 482/2025 for its eligibility criteria — [Sicoob, Guia do Pix Automático (~Sep 2025, pre-2026)](https://www.sicoob.com.br/documents/20128/263767294/Guia+do+Pix+Autom%C3%A1tico.pdf/a3495011-e838-8d29-9503-34ca58384c47?version=1.0&t=1756901551161&download=true)
- The receiver's PSP must "verificar a idoneidade do seu cliente previamente à contratação do Pix Automático, bem como durante a vigência do contrato", using fraud criteria "estabelecidos pelo próprio participante" and drawing on DICT data — [DOU, 09 Jun 2025 (pre-2026)](https://pesquisa.in.gov.br/imprensa/servlet/INPDFViewer?jornal=515&pagina=219&data=09%2F06%2F2025&captchafield=firstAccess). One description of IN 513 lists vetting criteria such as the CNPJ registration date, the partners' CPF status, CNAE, capital social and revenue — [Itexus (2026)](https://itexus.com/pix-automatico/)
- The PSP must fill identification fields with Receita Federal CNPJ registry data — [BCB, Fórum Pix plenária 26 Jun 2025 (pre-2026)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Forum_Pix_Plenaria/20252606-Forum_Pix.pdf)
- The receiver must be a PJ. Receivers connect to their PSP through the API Pix or a standardized file (CNAB 750), on terms agreed between them — [BCB FAQ (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf); Santander's multibank CNAB 750 layout — [Santander layout v7 (file stamped 26-05-19, probably 19 May 2026)](https://cms.santander.com.br/sites/WPS/documentos/arq-layout-pix/26-05-19_173450_arquivo-eletronico-pix-automatico-multibanco-layout-cnab-750-v7.pdf)
- Agência Brasil (Jun 2025): "somente empresas em atividade há mais de seis meses" may offer it. The main risk is fake companies sending proposals that route money to third parties — [Agência Brasil, Jun 2025 (pre-2026)](https://agenciabrasil.ebc.com.br/economia/noticia/2025-06/bancos-passam-oferecer-pix-automatico-partir-desta-segunda)
- Stone: the company must have been active for more than 6 months and must contract the service with an institution that offers it. In mid-2025 the Stone app still could not create recurring offers; Stone clients could only authorize and pay them — [Stone help (~Jun 2025, pre-2026)](https://ajuda.stone.com.br/pix/pix-automatico)
- Provider-specific conditions:
  - Asaas: CNPJ active for at least 6 months, an approved Asaas account, and no fraud indications in the DICT. If the option appears on the subscription screen, the account is enabled — [Asaas blog release (undated)](https://blog.asaas.com/release/pix-automatico/)
  - Inter: the recurrence API is available only to CNPJs with at least 6 months of activity (stated in a developer's GitHub issue, so secondary) — [GitHub inter-pj-cli #45 (2026)](https://github.com/edusouza/inter-pj-cli/issues/45)
  - Woovi: the feature must be enabled first, otherwise the API returns "Pix Automatic not enabled for this company, talk with our support" — [Woovi docs (undated)](https://developers.woovi.com/en/docs/woovi-prompts/pix-automatico)
  - Sicoob: only PJ cooperative members who meet the eligibility criteria — [Sicoob guide (~Sep 2025, pre-2026)](https://www.sicoob.com.br/documents/20128/263767294/Guia+do+Pix+Autom%C3%A1tico.pdf/a3495011-e838-8d29-9503-34ca58384c47?version=1.0&t=1756901551161&download=true)
  - InfinitePay: "Disponível só pra conta CNPJ" — [InfinitePay help (undated)](https://ajuda.infinitepay.io/pt-BR/articles/16986492-como-receber-com-o-pix-automatico)
  - Stripe: not available to Brazil-domiciled accounts — [Stripe Support (undated)](https://support.stripe.com/questions/how-to-enable-pix-as-a-payment-method-in-brazil)
- Platforms such as ERPs and retailers can offer the feature without their own license by operating under Celcoin's licenses — [Celcoin (2026)](https://celcoin.com.br/articles/pix-automatico-para-empresas-clientes/283/)

### Inferences
- A CNPJ at least 6 months old is a hard floor. On top of it, every PSP runs its own risk analysis (the same kind of analysis behind any rejection). The bank where the company already has a PJ account and transaction history may be the easiest place to get approved.
- The recebedor role is optional, so a provider has to state explicitly that it offers Pix Automático for receiving. Payer-side support (Stone, PagBank, Cora let clients pay Pix Automático) says nothing about receiving.

### Gaps
- Providers' own approval criteria (revenue floors, CNAE restrictions, minimum volume) are not public.
- I found no source on whether some PSPs refuse MEI/EI even when the CNPJ is old enough.

## 3. Which PSPs, banks and gateways offer Pix Automático to merchants through an API in 2026

### Takeaway
Receiving through an API is confirmed in official docs or announcements for Efí, Woovi/OpenPix, Iugu, Celcoin (B2B/BaaS), PagBrasil, Vindi, Asaas, Banco Inter, Sicredi and Banco do Brasil. Itaú and Santander are confirmed through bank documents or close third-party quotes (API or CNAB). Further API options with public docs: Caixa, Banrisul, Transfeera, ONZ, Delfinance, Kobana, Pagou, PixToPay and EBANX.
- Not available: Stripe, for Brazilian accounts.
- No public receiving API found: Mercado Pago (no-code "Planos de assinatura" via link), PagBank, Pagar.me, Galax Pay, Cora (receiving claimed), Sicoob (receiving yes, API docs not found), C6 (third party says yes), Bradesco ("parcial") and InfinitePay (receiving via app; no recurring API).

### Cited Findings

**Confirmed: API with official docs or announcement**
- **Efí (Efí Bank / Efí Pay):**
  - Launched in Jun 2025 ("lançado em junho de 2025").
  - Available in the app, the web platform, the API Pix and the "API Pix via Open Finance" — [Efí product page (undated; seen Dec 2026)](https://sejaefi.com.br/efi-pay/pix-automatico).
  - API docs, including the retry endpoint — [Efí dev docs (undated)](https://dev.efipay.com.br/en/docs/api-pix/pix-automatico/).
  - Price: R$ 3,50 per Pix Automático liquidado — [Efí Central de Ajuda, tarifas (undated)](https://sejaefi.com.br/central-de-ajuda/tarifas-e-prazos/tarifas-cobradas-pela-gerencianet).
- **Woovi / OpenPix:**
  - `POST /api/v1/subscriptions` with `type: PIX_RECURRING` (without it you get an ordinary subscription). GET by ID and cancellation are supported, and the status is in the `pixRecurring` object.
  - Webhooks fire on authorization, rejection and cancellation, and per-cycle charge events — [Woovi API routes (undated)](https://developers.woovi.com/en/docs/pix-automatic/pix-api-routes); [Woovi integration prompt (undated)](https://developers.woovi.com/en/docs/woovi-prompts/pix-automatico).
  - Required fields: value in cents, payer name, CPF/CNPJ. Help articles conflict on whether the payer's address is mandatory — [Woovi help (undated)](https://ajuda.woovi.com/hc/duvidas-frequentes/articles/1793063295-campos-obrigatorios-para-criar-um-pix-automatico).
  - Launch date not found.
- **Iugu:**
  - Two models: use Iugu's own recurrence engine, or keep your own engine and use Iugu only for authorization and settlement.
  - With your own engine, the authorization can be created without an immediate charge, and each cycle is scheduled with `POST /v1/invoices` — [Iugu dev docs (undated)](https://dev.iugu.com/docs/cobran%C3%A7as-recorrentes-por-api-pix-autom%C3%A1tico); [Iugu Pix Automático page (undated)](https://www.iugu.com/pix-automatico); [Iugu docs "Cobrar com Pix Automático via API" (undated)](https://dev.iugu.com/docs/cobrar-com-pix-automatico-por-api).
  - No public Pix price — [Chargefy (2026)](https://chargefy.io/blog/asaas-iugu-vindi-recorrencia).
  - Launch date not found.
- **Celcoin:**
  - The BaaS API covers jornadas 1 to 4, immediate payment, authorization acceptance and recurrence queries.
  - The receiver creates billing instructions that reference the Authorization ID — [Celcoin technical guide (2026)](https://celcoin.com.br/articles/como-integrar-pix-automatico/); [Celcoin developer docs (undated)](https://developers.celcoin.com.br/docs/pix-autom%C3%A1tico-copy-1).
  - Aimed at platforms and ERPs, which can operate under Celcoin's licenses — [Celcoin (2026)](https://celcoin.com.br/articles/pix-automatico-para-empresas-clientes/283/).
  - No dated launch announcement found.
- **PagBrasil:**
  - Launched 16 Jun 2025 and calls itself "a primeira processadora de pagamentos a disponibilizar".
  - Channels: direct API, a Shopify app, payment links and the PagStream® subscription platform — [PagBrasil Pix Automático page (undated)](https://www.pagbrasil.com/pt-br/metodos-de-pagamento/pix-automatico/); [PagBrasil Retrospectiva 2025 (Dec 2025, pre-2026)](https://www.pagbrasil.com/pt-br/blog/noticias/retrospectiva-2025-a-cronologia-da-inovacao-e-expansao-global-da-pagbrasil/); [PagBrasil API guide for developers (undated)](https://www.pagbrasil.com/pt-br/blog/pix/api-pix-automatico-da-pagbrasil-guia-de-integracao-para-desenvolvedores/).
  - Focus: e-commerce and cross-border.
- **Vindi:**
  - Added Pix Automático to its recurring-billing platform in Jun 2025 — [Let's Money (Jun 2025, pre-2026)](https://www.letsmoney.com.br/noticias/vindi-passa-oferecer-pix-automatico-cobrancas-recorrentes/).
  - API guide: an immediate charge at authorization and a consent link that expires in 60 minutes — [Vindi Pagamentos API guide (undated)](https://atendimento-pagamentos.vindi.com.br/a/pix-autom%C3%A1tico-na-vindi-guia-r%C3%A1pido-de-integra%C3%A7%C3%A3o-api/).
  - The pricing page lists it as "autorização única, cobranças recorrentes" with no price shown — [Chargefy (2026)](https://chargefy.io/blog/asaas-iugu-vindi-recorrencia).
- **Asaas:**
  - Available to PJ accounts. The API has a MANUAL mode (your application creates each recurring charge through the API) and a SUBSCRIPTION mode — [Asaas docs, Pix Automático (undated)](https://docs.asaas.com/docs/pix-automatico); [Asaas docs, Implementação (undated)](https://docs.asaas.com/docs/pix-automatico-implementacao); [Asaas release (undated)](https://blog.asaas.com/release/pix-automatico/).
  - Only relevant if an Asaas account is approved.
- **Banco Inter (Inter Empresas):**
  - Product page [Inter, Pix Automático Inter Empresas (undated)](https://inter.co/empresas/pix-automatico/).
  - The API Pix integration is free, and the bank calls its receiving fees "de baixo custo" — [Inter API Pix page (undated)](https://inter.co/empresas/api-pix/).
  - A developer roadmap refers to "API de recorrência do Banco Inter" — [GitHub inter-pj-cli #45 (2026)](https://github.com/edusouza/inter-pj-cli/issues/45).
  - Inter blog post on subscriptions — [Inter blog (undated)](https://blog.inter.co/pix-automatico-para-assinatura/).
- **Sicredi:**
  - The recebedor function for business members launched in Oct 2025, after the payer-side rollout for individuals in Jun 2025.
  - Integration goes through the API Pix, with Client_ID/Client_Secret and certificates. Members request it from their cooperative, and costs are set by the cooperative — [Sicredi (Botucaraí) news (~Oct 2025, pre-2026)](https://www.sicredi.com.br/coop/botucarai/noticias/produtos/sicredi-lanca-pix-automatico-para-empresas-com-foco-em-cobrancas-recorrentes/); [Portal Rondônia, 22 Oct 2025 (pre-2026)](https://www.portalrondonia.com/2025/10/22/sicredi-lanca-nova-funcionalidade-do-pix-para-empresas/); [Sicredi API Pix page (undated)](https://www.sicredi.com.br/site/pixpj/api-pix/); [Sicredi API Pix technical guide v1.9.5 (undated)](https://developer.sicredi.com.br/api-portal/sites/default/files/Guia_tecnico_integracoes_APIPix_Sicredi_v1.9.5.pdf).
- **Banco do Brasil:**
  - First to go live (end of May 2025) — [CNN Brasil, Jun 2025 (pre-2026)](https://www.cnnbrasil.com.br/economia/financas/pix-automatico-bancos-se-antecipam-e-ja-oferecem-o-servico-veja-quais/).
  - The developer portal's API Pix covers "configuração e administração do Pix Automático" — [BB Developers (undated)](https://www.bb.com.br/site/developers/).
  - Self-service onboarding with sandbox and production hosts — [KMEE, comparison of 12 bank APIs (2026)](https://kmee.com.br/blog/comparativo-apis-bancarias-erp-brasil-2026/).
- **Itaú:**
  - Receiving is "disponível atualmente apenas para clientes recebedores que utilizam APIs e CNABs". Adhesion goes through the developer portal in four steps, integration is free, and the receiving fee is not published — [Design Master (2026)](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/).
  - KMEE marks Pix Automático as "sim" — [KMEE (2026)](https://kmee.com.br/blog/comparativo-apis-bancarias-erp-brasil-2026/).
- **Santander:**
  - An ERP documents a "Pix cobrança e Pix automático" integration with Santander — [IXC wiki (undated)](https://wiki-erp.ixcsoft.com.br/documentacao/guias-tutoriais/carteira-de-cobranca/integracoes-carteira-de-cobranca/integracoes-bancarias---pix/integracoes/santander---pix-cobranca-e-pix-automatico).
  - Santander publishes a CNAB 750 layout for Pix Automático — [Santander layout v7 (probably 19 May 2026)](https://cms.santander.com.br/sites/WPS/documentos/arq-layout-pix/26-05-19_173450_arquivo-eletronico-pix-automatico-multibanco-layout-cnab-750-v7.pdf).
  - API integration is free and the fee is not published — [Design Master (2026)](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/). KMEE: "sim".
- **Other API providers with public Pix Automático docs:**
  - Caixa: API manual — [Caixa API manual (undated)](https://www.caixa.gov.br/empresa/pagamentos-recebimentos/recebimentos/pix-automatico/Documents/api-pix-automatico-manual-tecnico.pdf)
  - Banrisul: manual for receiving companies, v1.03 — [Banrisul manual (undated)](https://banrisul.com.br/bob/site/link/midias/46999_Manual-Pix-Automomatico-para-Empresa-Conveniada-Recebedora.pdf)
  - Transfeera — [docs (undated)](https://docs.transfeera.dev/docs/pix-automatico-jornadas)
  - ONZ — [docs (undated)](https://developers.onz.software/docs/cobrancas/pix-automatico-jornadas/)
  - Delfinance — [docs (undated)](https://docs.delfinance.com.br/guias/pix/pix-automatico/jornada-4-oferta)
  - Kobana — [help (undated)](https://ajuda.kobana.com.br/pt-BR/articles/15069930-o-que-e-o-pix-automatico-e-como-ele-funciona)
  - Pagou: `payment_method: "pix_automatic"` — [docs (undated)](https://developer.pagou.ai/pt/subscriptions/pix-automatic)
  - PixToPay — [docs (undated)](https://docs.pixtopay.com.br/pt-BR/automatic-pix/)
  - EBANX: says it processes 38% of all Pix Automático transactions in Brazil (company claim, cross-border focus) — [Let's Money (Jun 2026)](https://www.letsmoney.com.br/noticias/pix-automatico-1-ano-1-bilhao-mes/); [Portal Tela, 15 Jun 2026](https://www.portaltela.com/economia/2026/06/15/pix-automatico-completa-um-ano-e-supera-r-1-bilhao-em-transacoes-mensais/)

**Partial or unconfirmed**
- **Mercado Pago:**
  - In "Planos de assinatura" the merchant sets name, amount and frequency (weekly to annual), creates a "link de adesão" to share by WhatsApp, and the client authorizes once. Automatic retries are claimed — [Mercado Pago blog (undated)](https://www.mercadopago.com.br/blog/pix-automatico-vender-pacotes-assinaturas); [Mercado Pago blog, inadimplência (undated)](https://www.mercadopago.com.br/blog/pix-automatico-reduzir-inadimplencia).
  - Official developer docs for Pix Automático were not found. The Subscriptions API is `/preapproval` — [MP API reference (undated)](https://www.mercadopago.com.br/developers/pt/reference/online-payments/subscriptions/overview).
  - A developer's GitHub issue (unofficial) says `/preapproval` and `/preapproval_plan` route to the hosted subscription checkout, and that a one-off Pix through `/v1/payments` does not create the recurring authorization — [GitHub issue (2026, unofficial)](https://github.com/Georlan/sistema-gourmet-bistro/issues/603).
- **PagBank (PagSeguro):**
  - Payer side confirmed: the company sends a proposal by notification or QR code and the client accepts in the app — [PagBank blog (undated)](https://blog.pagbank.com.br/pix-automatico-pagbank); [PagBank FAQ (undated)](https://faq.pagbank.com.br/duvida/como-cadastrar-uma-conta-no-pix-automatico/2229).
  - PagBank's recurring-payments API is card-based and available to PJ — [PagBank Pagamento Recorrente (undated)](https://pagbank.com.br/para-seu-negocio/online-integracao/pagamento-recorrente).
  - No receiving API docs for Pix Automático found.
- **Pagar.me (Stone):**
  - A Pagar.me page reportedly says Pix Automático for recurrence is available "conforme disponibilidade", with no details — [Pagar.me site (undated)](https://pagar.me/?shell=).
  - Stone's fee page lists Pix Automático as available since 16 Jun 2025 and says a PJ receiver may pay a fee — [Stone, "Pix tem taxa?" (~Sep–Oct 2026)](https://conteudo.stone.com.br/tarifa-do-pix).
  - The indexed v2 subscription docs are card-only — [Pagar.me docs v2 (~Apr 2026)](https://docs.pagar.me/v2/docs/assinaturas).
  - A third-party blog claims Pagar.me supports it in its API (unverified) — [Nexforce (undated)](https://nexforce.ai/en/blog/pix-automatico-recurring-payments-saas).
- **Galax Pay:**
  - Part of Celcoin; handles recurring boleto, card and Pix charges. No page names Pix Automático — [iDinheiro (undated)](https://www.idinheiro.com.br/negocios/galax-pay/); [Galax Pay docs (undated)](https://docs.prod.cloud.galaxpay.com.br/configurar-sua-documentacao).
  - Possibly reachable through Celcoin's infrastructure; unconfirmed.
- **Cora:**
  - A Cora post says its Pix receiving offers "transferências ilimitadas e sem tarifas, suporte ao Pix Automático" — [Cora blog (undated)](https://www.cora.com.br/blog/recebimento-em-pix-para-empresas/).
  - The payer side is free for PJ clients — [Cora blog (>1 year old, pre-2026)](https://www.cora.com.br/blog/pix-recorrente-cora/).
  - No API docs for receiving Pix Automático found.
- **Sicoob:**
  - Sicoob acts as the receiving PSP, and fees apply only to the business receiver — [Sicoob guide (~Sep 2025, pre-2026)](https://www.sicoob.com.br/documents/20128/263767294/Guia+do+Pix+Autom%C3%A1tico.pdf/a3495011-e838-8d29-9503-34ca58384c47?version=1.0&t=1756901551161&download=true).
  - No API docs found; its developer portal lists general Pix APIs.
- **Bradesco:**
  - Early offering in Jun 2025 — [CNN Brasil (pre-2026)](https://www.cnnbrasil.com.br/economia/financas/pix-automatico-bancos-se-antecipam-e-ja-oferecem-o-servico-veja-quais/).
  - KMEE classifies its API support for Pix Automático as "parcial" — [KMEE (2026)](https://kmee.com.br/blog/comparativo-apis-bancarias-erp-brasil-2026/).
- **C6 Bank:**
  - KMEE marks Pix Automático as supported, with portal onboarding and a sandbox — [KMEE (2026)](https://kmee.com.br/blog/comparativo-apis-bancarias-erp-brasil-2026/).
  - C6's own API blog does not mention it — [C6 blog (undated)](https://www.c6bank.com.br/blog/api-c6-bank).
- **InfinitePay:**
  - Launched Jun 2025, initially as a payer account only — [InfinitePay newsroom (Jun 2025, pre-2026)](https://www.infinitepay.io/newsroom/infinitepay-lanca-pix-automatico-e-automatiza-pagamentos-recorrentes-para-4-milhoes-de-clientes).
  - The help center now describes receiving: CNPJ accounts only, created in the app through JIM — [InfinitePay help (undated)](https://ajuda.infinitepay.io/pt-BR/articles/16986492-como-receber-com-o-pix-automatico). The blog says it is "disponível apenas para você agendar pagamentos", probably an older page — [InfinitePay blog (undated)](https://www.infinitepay.io/blog/pix-automatico).
  - A competitor's blog says there is no recurring charge through InfinitePay's Checkout API — [AbacatePay blog (2026)](https://www.abacatepay.com/blog/infinitepay-tem-api).

**Not available to a Brazilian CNPJ**
- **Stripe:**
  - "Brazilian Stripe accounts support Pix one-time payments with BRL settlement only — Pix Automático (recurring payments) is not available" — [Stripe Support (undated)](https://support.stripe.com/questions/how-to-enable-pix-as-a-payment-method-in-brazil).
  - Recurring Pix through mandates is documented for non-Brazil businesses — [Stripe docs (undated)](https://docs.stripe.com/payments/pix/accept-a-recurring-payment); critique titled "A Business Based in Brazil Still Can't Turn It On" — [Cancelflow (2026)](https://cancelflow.dev/blog/stripe-pix-automatico-brazil-cross-border-churn).

### Inferences
- Realistic options for a small Brazilian CNPJ that needs REST plus webhooks:
  - Efí: published price (R$ 3,50) and a full API Pix with recurrence and retry endpoints.
  - Woovi: subscriptions API with PIX_RECURRING; possibly cheap per charge, price to confirm.
  - Iugu: your own engine or Iugu's; price on request.
  - Banco Inter: bank API with free integration; fee to confirm.
  - The company's own bank, if Itaú, Santander, BB or Sicredi: API Pix with certificates and mTLS, heavier onboarding.
- Less suitable options:
  - Vindi: plan fee of R$ 299+ per month.
  - Celcoin: aimed at platforms.
  - PagBrasil: e-commerce and cross-border focus.
  - Mercado Pago: no-code link plans, receiving API unclear.
  - Stripe: not available.
- PSPs with BaaS/mTLS bank-style APIs (Efí, Inter, BB, Itaú, Sicredi) need client certificates, which Deno edge functions can use (mTLS via Deno.createHttpClient) but which add setup work. Woovi and Iugu use simple API keys. This is from general platform knowledge and was not checked against each provider's docs.

### Gaps
- Exact launch dates for Woovi, Iugu, Celcoin, Inter, Itaú and Santander were not found. Efí's is given only as "junho de 2025".
- I found no official documentation that Mercado Pago, PagBank, Pagar.me, Galax Pay, C6, Cora, Bradesco or InfinitePay offer receiving-side Pix Automático through a public API.
- asaas.com and infinitepay.io content was seen only through search snippets.

## 4. What merchants pay for Pix Automático

### Takeaway
The payer never pays. Each receiving PSP sets its own price, and the BCB publishes no price table for the receiving side. The only clearly published per-transaction fee is Efí's R$ 3,50 per liquidated payment. Other providers either apply their normal Pix fee (Asaas: the plan's Pix fee, which third parties put at R$ 1,99; Woovi: R$ 0,50 minimum and R$ 5,00 maximum per confirmed Pix on its Pix Automático page) or do not publish a price (Iugu, Inter, Itaú, Santander, BB, Sicredi, Sicoob, Vindi, PagBrasil, Celcoin).

### Cited Findings
- The BCB says the receiving PSP may charge the receiving user and that charging the payer is prohibited — [BCB Guia v1.3 (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf). There is no regulated receiver-side price table — [Celcoin (2026)](https://celcoin.com.br/articles/pix-automatico-empresas-guia/)
- **Efí:**
  - "Tarifa padrão por Pix Automático liquidado: R$ 3,50", charged only when payment is received — [Efí Central de Ajuda (undated)](https://sejaefi.com.br/central-de-ajuda/tarifas-e-prazos/tarifas-cobradas-pela-gerencianet); [Efí product page (undated)](https://sejaefi.com.br/efi-pay/pix-automatico).
  - Compare 1,19% per ordinary Pix received through the API — [Efí API Pix page (undated)](https://sejaefi.com.br/efi-pay/api-pix).
  - A December 2026 gateway comparison found that of the gateways it compared, only Efí published a Pix Automático fee — [Mind Consulting, Dec 2026](https://mindconsulting.com.br/2026/12/melhor-gateway-pagamento-pix-2026/).
- **Woovi:**
  - The Pix Automático product page shows a R$ 0,50 minimum and R$ 5,00 maximum per confirmed Pix, with no clear percentage — [Woovi Pix Automático page (undated)](https://woovi.com/produtos/pix-automatico/cpc/).
  - Woovi's general fee is 0,8% (min R$ 0,50, max R$ 5,00), documented for its "Maquininha Pix" — [Woovi dev docs, "Qual a taxa cobrada pela woovi?" (undated)](https://developers.woovi.com/docs/pix-machine/what-is-the-fee-charged-by-woovi). A search summary also mentions a fixed R$ 0,85 plan.
  - BaaS Pix In runs from R$ 0,85 down to R$ 0,10 by volume — [Woovi BaaS (undated)](https://woovi.com/baas/).
  - One comparison says Woovi's published price is for "Pix Assinatura" and should be confirmed for the official Pix Automático — [Heropay (2026), attribution uncertain](https://heropay.ai/best-payment-gateways).
- **Asaas:**
  - The payer pays nothing; the plan's standard Pix receiving fees apply, and Pix Automático "segue a mesma estrutura de custos" — [Asaas help center (undated)](https://central.ajuda.asaas.com/hc/pt-br/articles/41912520942235-Quais-s%C3%A3o-as-taxas-do-Pix-Autom%C3%A1tico-no-Asaas).
  - Third parties: R$ 1,99 per Pix received, with a promotional R$ 0,99 for 3 months for new clients — [Nação Digital (2026)](https://nacao.digital/blog/pix-automatico/). A conflicting R$ 3,50 — [Design Master (2026)](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/).
- **Banco Inter:**
  - Free integration and "baixo custo" receiving fees, with no figure — [Inter API Pix (undated)](https://inter.co/empresas/api-pix/).
  - A third party says "tarifa padrão de R$ 3,50 por Pix liquidado no Pix Automático" via the API — [Design Master (2026)](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/).
  - An older article cites "uma das menores tarifas por Pix liquidado do mercado (R$ 0,50)", without saying whether it covers Pix Automático through the API — [Monitor Mercantil (~mid-2025, pre-2026)](https://monitormercantil.com.br/pix-automatico-inter-aposta-em-taxa-mais-competitiva-do-mercado/). Conflict unresolved.
- **Itaú and Santander:** integration free, receiving fee not published — [Design Master (2026)](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/)
- **Sicoob:** fees apply only to the business receiver, amount not published — [Sicoob guide (~Sep 2025, pre-2026)](https://www.sicoob.com.br/documents/20128/263767294/Guia+do+Pix+Autom%C3%A1tico.pdf/a3495011-e838-8d29-9503-34ca58384c47?version=1.0&t=1756901551161&download=true). **Sicredi:** ask the cooperative — [Sicredi API Pix (undated)](https://www.sicredi.com.br/site/pixpj/api-pix/)
- **Vindi:**
  - Monthly plans of R$ 299 (Essential), R$ 499 (Pro) and R$ 1.119 (Premium/Corporate), plus transaction fees; no Pix Automático price published — [Nação Digital, sistemas de cobrança (2026)](https://nacao.digital/blog/sistema-de-cobranca/); [Chargefy (2026)](https://chargefy.io/blog/asaas-iugu-vindi-recorrencia).
  - Ordinary Pix at Vindi: 0,95% or a R$ 1,60 minimum — [B2B Stack (~2021, pre-2026, likely outdated)](https://blog.b2bstack.com.br/pix-na-recorrencia-com-a-vindi/).
- **PagBank:** 1,89% for Pix receiving in general, not specific to Pix Automático — [PagBank blog (undated)](https://blog.pagbank.com.br/pix-automatico-pagbank)
- **Stripe (cross-border only):** 2% per charge, plus 1,5% international and 1% FX; the default maximum is the BRL equivalent of US$ 3.000 per payment; IOF applies — [PaymentReview (2026)](https://paymentreview.com/blog/pix-payments-merchants-2026/)
- **Celcoin's own articles** give inconsistent "market ranges": 0,22% to 0,99% per transaction; 0,89% to 1,45%; R$ 0,20 to R$ 0,50 via ITP; R$ 0,50 to R$ 2,00. These read as marketing estimates, not prices — [Celcoin guide (2026)](https://celcoin.com.br/articles/pix-automatico-empresas-guia/); [Celcoin split (2026)](https://celcoin.com.br/articles/pix-automatico-split-pagamento/); [Celcoin SaaS (2026)](https://celcoin.com.br/articles/pix-automatico-para-saas/)

### Inferences
- Monthly cost for about 350 charges averaging about R$ 100 (about R$ 35.000 billed):
  - Efí at R$ 3,50: about R$ 1.225 per month (3,5%). At R$ 79,90 the fee is 4,4% of the ticket; at R$ 129,90 it is 2,7%.
  - Asaas at R$ 1,99: about R$ 697 per month (2,0%), only if an account is approved.
  - Woovi at 0,8% with a R$ 0,50 minimum: about R$ 280 per month, if that rate applies to Pix Automático.
  - Inter: about R$ 175 at R$ 0,50 or about R$ 1.225 at R$ 3,50. Must be confirmed.
- Fixed per-transaction fees weigh more on smaller tickets. Percentage fees under 1% are clearly cheaper at this ticket size.
- If a bank charges per event (authorization, scheduling, failed settlement, retry), the real cost rises with failures. Ask every provider whether failed attempts, retries and authorizations are billed.

### Gaps
- Unverified figures from search summaries whose source page could not be identified:
  - Itaú R$ 4,50 and Bradesco R$ 4,20 per Pix Automático transaction on PJ accounts.
  - A PJ tariff table from an unidentified bank with "tarifa máxima de R$ 4,50 por evento". The events listed were geração da recorrência, agendamento efetivado, liquidação efetivada ou não, and each nova tentativa.
  - About 0,3% at Mercado Pago (third party, unverified).
  - None of these should be used without confirmation.
- Not published: Iugu, Inter (to confirm), Itaú, Santander, BB, Sicredi, Sicoob, Vindi (for Pix Automático), PagBrasil, Celcoin and Mercado Pago.
- The search budget ran out before Inter's current fee could be verified.

## 5. Adoption and real-world problems in 2025–2026

### Takeaway
Pix Automático is growing fast from a small base:
- About R$ 1,2 bi per month and about 2,87 million transactions in May 2026.
- About 9,5 million transactions and R$ 3,5 bi in 2Q26, with operations more than doubling from 1Q26.
- About 14 mil receiving companies by Aug 2026, against about 1 mil at the end of 2025.

It is still only about 0,1% of PF Pix transactions. Febraban and the press blame company integration costs and existing habits. In practice the problems are payer-side app UX and support gaps, QR codes refused when read outside the payer's own bank, missing payer data in jornada 1, and fear of fraud. No public data on failure or insufficient-funds rates was found.

### Cited Findings
- 2Q26: about R$ 3,5 bi across about 9,5 million transactions, according to the BCB's semester retail-payments statistics, with operations more than doubling from 1Q26 — [Finsiders (2026)](https://finsidersbrasil.com.br/giro-noticias/pix-automatico-cresce-no-1o-semestre-de-2026-diz-bc/). Another outlet puts value growth at about 52% quarter on quarter — [InfoPago (2026)](https://infopago.com.br/blog/pix-automatico-dobra-operacoes-no-2t26-o-que-os-dados-do-banco-central-mostram-p)
- Companies accepting Pix Automático: about 1.000 at the end of 2025 and 14.000 by Aug 2026 ("Em agosto, o próprio BC informou") — [Finsiders (2026)](https://finsidersbrasil.com.br/giro-noticias/pix-automatico-cresce-no-1o-semestre-de-2026-diz-bc/); [InfoPago (2026)](https://infopago.com.br/blog/pix-automatico-dobra-operacoes-no-2t26-o-que-os-dados-do-banco-central-mostram-p). Taken from a search summary; the specific page was not verified.
- At one year (Jun 2026): more than R$ 1,2 bi per month, and more than R$ 4,5 bi accumulated from Jan to May 2026 — [Portal Tela, 15 Jun 2026](https://www.portaltela.com/economia/2026/06/15/pix-automatico-completa-um-ano-e-supera-r-1-bilhao-em-transacoes-mensais/); [Let's Money (Jun 2026)](https://www.letsmoney.com.br/noticias/pix-automatico-1-ano-1-bilhao-mes/); [Brasil GEO (2026)](https://brasilgeo.ai/ecommerce/mercado/pix-automatico-e-o-novo-recorrente/)
- May 2026: about 2,87 million transactions (BCB) — [Tribuna do Sertão, 18 Jun 2026](https://www.tribunadosertao.com.br/financas/2026/06/18/923643-pix-automatico-completa-um-ano-com-287-milhoes-de-transacoes-em-maio); [18 Horas (Jun 2026)](https://18horas.com.br/economia/pix-automatico-faz-um-ano-com-287-milhoes-de-transacoes-por-mes-aponta-banco-central/). Other figures circulating (about 2 million; Wise's "mais de 7 milhões") do not match — [PIX Fácil (2026)](https://pixfacil.co/guia/pix-automatico-1-ano-balanco-2026-vale-a-pena); [Wise (undated)](https://wise.com/br/blog/pix-automatico)
- Share: one analysis puts Pix Automático at "apenas 0,137%" of PF Pix transactions in Sep 2026 — [PIX Fácil (2026)](https://pixfacil.co/guia/pix-automatico-1-ano-balanco-2026-vale-a-pena) / [Brasil GEO (2026)](https://brasilgeo.ai/ecommerce/mercado/pix-automatico-e-o-novo-recorrente/). The exact page was not verified.
- One year in, Pix Automático "ainda não 'pegou'". It competes with habits (recurring card, débito automático) as much as with another payment method, and the Sudeste accounts for 51% of transactions — [Finsiders (~Jun 2026)](https://finsidersbrasil.com.br/pagamentos/pix/um-ano-depois-pix-automatico-ainda-nao-pegou-e-ha-um-motivo/)
- Company-reported data:
  - EBANX says it processes 38% of all Pix Automático transactions — [Let's Money (Jun 2026)](https://www.letsmoney.com.br/noticias/pix-automatico-1-ano-1-bilhao-mes/).
  - PagBrasil says Pix Automático was 25% of its new subscriptions from Aug 2025 to Mar 2026 — [PagBrasil (2026)](https://www.pagbrasil.com/pt-br/blog/pagamento-recorrente/pix-automatico-2026/).
- Canaltech (~Jan 2026):
  - Febraban: "o custo de adaptação das empresas é um dos empecilhos"; "Esta é a mesma razão que faz com que muitas empresas hoje ainda utilizem o TED ao invés de migrarem para o Pix". The product is "tecnicamente pronto".
  - Volume is naturally lower because Pix Automático runs only on monthly due dates.
  - Moving from débito automático requires new customer authorizations.
  - [Canaltech (~Jan 2026)](https://canaltech.com.br/mercado/por-que-o-pix-automatico-ainda-nao-decolou-entenda-os-motivos-da-baixa-adesao/)
- Payer-side app issues: in a Google Play community thread, users report errors paying a Google subscription with Pix Automático and are told to approve the pending request in Pix > Pix Automático > Gerenciar autorizações in their bank app. The thread also says not all banks have full integration (user-forum claim) — [Google Play Community (2026)](https://support.google.com/googleplay/thread/479449136/n%C3%A3o-estou-conseguindo-fazer-pagamento-do-meu-plus-por-pix-erro-pe%C3%A7a-outra-pix-autom%C3%A1tico?hl=pt-BR)
- Open Finance error cases: a Pix Automático QR code may be refused when read through a channel other than the user's own bank, and the user is told to read it in their own bank app — [Open Finance Brasil, "Casos de erro de Pix Automático" v.23.00.00 (2026)](https://openfinancebrasil.atlassian.net/wiki/spaces/OF/pages/2090644463/v.23.00.00+Casos+de+erro+de+Pix+Autom+tico)
- Authorizations can fail when the payer has no active transactional account or the identification data is missing (notably in jornada 1) — [BCB FAQ (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf)
- Fraud: fake companies sending proposals — [Agência Brasil, Jun 2025 (pre-2026)](https://agenciabrasil.ebc.com.br/economia/noticia/2025-06/bancos-passam-oferecer-pix-automatico-partir-desta-segunda). Consumer guidance on "Pix Automático não reconhecido" — [Proteste (undated)](https://seudireito.proteste.org.br/pix-automatico-nao-reconhecido-o-que-fazer/)
- General Pix outages in 2026 affected several institutions at once. They were not specific to Pix Automático, but an outage on a due date can affect debits:
  - 19 Jan: more than 6 mil Downdetector complaints — [Agência Brasil, Jan 2026](https://agenciabrasil.ebc.com.br/economia/noticia/2026-01/pix-volta-operar-normalmente-apos-instabilidade-durante-tarde)
  - 23 Aug: about 13.861 complaints in 3 hours — [Agência Brasil, Aug 2026](https://agenciabrasil.ebc.com.br/economia/noticia/2026-08/pix-enfrenta-instabilidade-na-manha-deste-domingo)
  - 6–7 Nov: the BCB confirmed a "falha parcial" — [Mixvale, 07 Nov 2026](https://www.mixvale.com.br/2026/11/07/banco-central-confirma-falha-parcial-no-pix-que-atingiu-bancos-na/)
- Open Finance documentation uses a worked example of Pix Automático consent conversion (47,3% on 1.300 valid requests). It is an illustration of the metric, not market data — [Open Finance Brasil, prévia set/26 (2026)](https://openfinancebrasil.atlassian.net/wiki/spaces/OF/pages/2080112653/PR+VIA+-+SET+26+2.6.2+-+Taxa+de+Convers+o)

### Inferences
- Every major bank app supports paying Pix Automático, but the menus and wording differ between apps. Some customers, especially less digital ones, will need step-by-step help, and the merchant should keep a manual Pix fallback (a link or QR each month).
- Low market share mostly reflects the merchant-side integration effort, not payer refusal. For a business that already has its own system and edge functions, that integration effort is the main cost.
- Large cross-border merchants and EBANX/PagBrasil-style processors dominate current volume. Small domestic merchants using it through an API are still early adopters, so expect edge cases and immature provider dashboards.

### Gaps
- No public data on authorization acceptance rates, insufficient-funds failure rates, retry recovery or cancellation rates. The BCB does not publish them, and providers offer only marketing claims.
- No complaint statistics (Reclame Aqui, BCB complaint ranking) specific to Pix Automático were found.
- The BCB's own Pix statistics panel could not be read (bcb.gov.br blocked).

## 6. Pix Automático vs Pix Agendado Recorrente vs Pix Cobrança (cobv) vs bolepix vs recurring card, for a ~R$ 100 monthly subscription

### Takeaway
Pix Automático is the only Pix option in which the merchant pulls the money after a one-time consent. Pix Agendado Recorrente is set up and controlled by the payer, so the merchant has no API, control or reliable reconciliation. Pix Cobrança com vencimento (cobv) and bolepix require the customer to act every month: more effort and more late payments, but familiar and cheap. Recurring card is still the dominant subscription method (65 to 69%) but loses customers to declines and expired cards. For about R$ 100 tickets, Pix Automático costs roughly R$ 0,50 to R$ 3,50 per charge depending on the provider, with no chargebacks, but the customer can cancel easily from the bank app.

### Cited Findings
- **Pix Agendado Recorrente:** the payer programs and controls amount, date and periodicity and can cancel before execution. It is a "push" model, used for rent, allowances and domestic workers — [Stark Bank blog (undated)](https://blog.starkbank.com/pix-agendado-recorrente/); [Asaas blog (undated)](https://blog.asaas.com/o-que-e-pix-recorrente/); [TechTudo, Nov 2024 (pre-2026)](https://www.techtudo.com.br/guia/2024/11/pix-agendado-recorrente-e-pix-automatico-entenda-diferencas-entre-pagamentos-edsoftwares.ghtml). Periodic transfers between individuals use Pix agendado recorrente, not Pix Automático — [Metrópoles, Jun 2025 (pre-2026)](https://www.metropoles.com/negocios/pix-automatico-se-torna-obrigatorio-a-partir-desta-2a-saiba-tudo)
- **Pix Automático:** the receiver charges after prior authorization, which is granted and cancelled in the customer's bank app — [Tobbofin (undated)](https://tobbofin.com/blog/pix-agendado-e-pix-automatico/). The amount can be fixed or variable within the authorized limits — [Asaas docs (undated)](https://docs.asaas.com/docs/diferen%C3%A7a-entre-pix-recorrente-e-pix-autom%C3%A1tico). Cora explains what Pix Automático, Pix Agendado and Pix Cobrança are each for — [Cora blog (undated)](https://www.cora.com.br/blog/pix-automatico-pix-agendado-pix-cobranca/)
- **Cobrança híbrida (boleto plus Pix QR code, "bolepix"):** specific rules from 1 Feb 2027 under Res. BCB 587, with the QR code optional for banks — [Agência Brasil, Nov 2026](https://agenciabrasil.ebc.com.br/economia/noticia/2026-11/pix-tera-novas-regras-de-seguranca-e-melhorias-em-2027); [O Fluminense (2026)](https://ofluminense.com.br/pix-novas-regras-2027-cobranca-hibrida-conta-salario/)
- **Débito automático:** interbank débito automático with PJ receivers was replaced by Pix Automático from 1 Jan 2026 (see Q1) — [Celcoin (2026)](https://celcoin.com.br/articles/pix-automatico-banco-central/)
- **Payment-method share in subscriptions**, as quoted by blogs (original surveys not retrieved):
  - Card 69%, Pix 14%, débito em conta 10%, boleto 7% (Vindi's "Pesquisa de Assinaturas 2025").
  - Card 65%, Pix 16% (Vindi with Opinion Box, 2026).
  - [Appmax blog (2026)](https://blog.appmax.com.br/recorrencia-shopify-assinatura/); [Cancelar Assinatura (2026)](https://cancelarassinatura.com.br/quanto-os-brasileiros-gastam-com-assinaturas-digitais/)
- **Involuntary churn** (failed payments) is usually estimated at 20 to 40% of total subscription churn, from SaaS and e-commerce studies, not Brazil-specific. In Recurly's network about 35 of 100 exits are declines. There is no reliable national Brazilian figure — [Beanstech (2026)](https://beanstech.com.br/blog/churn-involuntario-pagamento); [Yowpi (2026)](https://yowpi.com/blog/churn-involuntario-cancelamento-que-ninguem-pediu); [Nação Digital (2026)](https://nacao.digital/blog/sistema-de-cobranca/)
- More than 40 million Brazilians have no credit card, which Pix Automático can reach — [Let's Money (2025/2026)](https://www.letsmoney.com.br/noticias/pix-automatico-pagamentos-recorrentes-sem-cartao-credito/)
- Febraban says Pix Automático "reduz a inadimplência e melhora a previsibilidade do fluxo de caixa" — [Febraban Tech (Jun 2025, pre-2026)](https://febrabantech.febraban.org.br/temas/meios-de-pagamento/comeca-o-pix-automatico-veja-como-funciona). Mercado Pago makes similar claims about reducing default — [Mercado Pago blog (undated)](https://www.mercadopago.com.br/blog/pix-automatico-reduzir-inadimplencia). Both are advocacy or vendor claims without published numbers.
- Pix Automático settles D+0 (Celcoin) and has no chargeback, so refunds are negotiated (PagBrasil). Card has chargebacks, and its settlement depends on the acquirer — [Celcoin (2026)](https://celcoin.com.br/articles/como-integrar-pix-automatico/); [PagBrasil (undated)](https://www.pagbrasil.com/pt-br/metodos-de-pagamento/pix-automatico/)
- A fixed-amount mandate cap makes upgrades, proration and overages harder, and Stripe advises a cap high enough to cover price changes — [Cancelflow (2026)](https://cancelflow.dev/blog/stripe-pix-automatico-brazil-cross-border-churn)

### Inferences
- **Customer effort:**
  - Pix Automático: one authorization in the bank app (or the first payment through jornada 3), then nothing.
  - cobv or bolepix: an action every month (a link or QR by WhatsApp), so some customers will pay late or forget.
  - Pix Agendado Recorrente: the customer sets it up and may change or stop it without the merchant knowing.
  - Card: entered once, but declines and expiries cause silent failures.
- **Churn profile:**
  - Pix Automático: no card expiry or limit failures, but failures from insufficient balance in the current account, and an easy cancel button in the customer's bank app.
  - Card: involuntary declines, plus chargeback risk.
  - cobv or bolepix: the highest friction and the most late payments.
- **Cost per R$ 79,90–129,90 charge:**
  - Pix Automático: R$ 0,50 to R$ 3,50 (about 0,4 to 4,4%), depending on provider.
  - cobv: the provider's normal Pix fee.
  - Card: typically percentage-based. Compare using the other researchers' card notes.
- **A pragmatic setup:** offer Pix Automático by default (jornada 3 at signup, so the first month is collected immediately) and card as an alternative. When automatic retries fail, send an automatic cobv or Pix link through WhatsApp.

### Gaps
- No Brazil-specific data comparing collection rates of Pix Automático, card and boleto/cobv for subscriptions.
- Bolepix/boleto and cobv fees per provider were not researched because the search budget ran out. Other researchers' notes may cover them.
