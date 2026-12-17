# Pix Automático and recurring Pix: business bank accounts and Pix-first providers with APIs (Brazil, December 2026)

*Research date: 2026-12-17. How this was done: from web-search result summaries only. Full-page fetches failed for monitormercantil.com.br and dev.efipay.com.br because those hosts are outside this session's network allowlist, so I stopped fetching (as instructed). The search budget ran out at the very end. "Undated" means the page showed no date in search results (seen 2026-12-17). Anything dated before 2026 is flagged as possibly outdated. Quotes and prices come from search summaries of the pages, not from full reads, so check every number on the live page before deciding.*

---

## 1. Pix Automático for the receiver through the API: available? since when? endpoints, customer authorization, retries, webhooks

### Takeaway
Pix Automático has been live nationwide since 16 June 2025. By December 2026 most options on the list offer it to receivers, but access differs a lot:
- **Documented in their own APIs:** Woovi, AbacatePay, Efí, Celcoin and Transfeera.
- **Through the standard API Pix (or CNAB files), usually with a separate contract or convênio:** Sicredi, Itaú, Santander and Banco do Brasil.
- **Claimed but not documented:** Inter says it works "via API" with webhooks, but no endpoint docs were found.
- **Receiving advertised, no API docs found:** C6 and Sicoob.
- **Not available:** Cora's help center still says receiving by Pix Automático is not available.

### Cited Findings

#### Banco Central rules (common to every provider)
- **Launch:** the BCB announced Pix Automático on 4 June 2025 at Conexão Pix, and it became available to account holders on 16 June 2025. — [Olhar Digital, 2025-06-02 (pre-2026)](https://olhardigital.com.br/2025/06/02/pro/pix-automatico-sera-lancado-ainda-neste-mes-saiba-como-funciona/); [O Povo, 2025-06-16 (pre-2026)](https://www.opovo.com.br/noticias/economia/2025/06/16/pix-automatico-estreia-com-promessas-de-velocidade-e-seguranca-entenda.html)
- **Who pays:** "É vedada a cobrança de tarifa do usuário pagador. O PSP recebedor poderá, a seu critério, cobrar do recebedor tarifa pela prestação dos serviços relacionados ao Pix Automático." — [BCB, FAQ Pix Automático para participantes (undated PDF; may predate 2026)](https://cdn-www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf)
- **Obligation and adhesion list:** participants must offer Pix Automático to *payers*. In 2024 the BCB site listed more than 90 institutions in the adhesion process. — [Finsiders Brasil, 2024 (outdated)](https://finsidersbrasil.com.br/noticias/regulacao/bc-anuncia-regras-do-pix-automatico-servico-sera-lancado-em-outubro-de-2024/)
- **Mandatory same-day retry:** the payer's PSP must retry the payment on the due date, between 18h and 21h. — [BCB FAQ (undated)](https://cdn-www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf)
- **Later retries:** attempts on the 7 following days "só serão possíveis se a autorização assim previr". — [BCB FAQ (undated)](https://cdn-www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf)
- **Retry limits (secondary sources):** up to 3 extra attempt dates within 7 calendar days of the original due date, with the same amount and before the next cycle. One source names the policy `PERMITE_3R_7D`; the summary did not say which page used that name. — [Celcoin explainer, 2026](https://celcoin.com.br/articles/pix-automatico-banco-central/); [Leadlovers, 2026-12-02](https://blog.leadlovers.com/2026/12/02/pix-automatico/); [Nação Digital (undated)](https://nacao.digital/blog/pix-automatico/)
- **Recurrences can't be edited:** the usual route is to cancel and create a new one, which the payer must confirm again. — [BCB FAQ (undated)](https://cdn-www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf)
- **How companies join:** through the API Pix, a standardized file (CNAB), or Open Finance with payment initiators (ITPs). — [Mobile Time, 2025-06-04 (pre-2026)](https://www.mobiletime.com.br/noticias/04/06/2025/santander-pix-automatico/)
- **BCB technical documents:** the implementation guide has sections "criação da recorrência", "confirmação pelo pagador" and "API Pix e Pix Automático". The Manual de Padrões para Iniciação do Pix has a Pix Automático section covering scheduled recurring charges and retry requests after a due date. I could only see the tables of contents. — [BCB guia Pix Automático (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/automatico/guia_pix_automatico.pdf); [BCB Manual de Padrões (undated)](https://www.bcb.gov.br/content/estabilidadefinanceira/pix/Regulamento_Pix/II_ManualdePadroesparaIniciacaodoPix.pdf)
- **Resolução BCB nº 587 (18/09/2026):** adjusts the Pix Automático rules. Part applies immediately and the rest between February and July 2027. Pix Automático will be allowed from conta-salário from 1 July 2027. — [IstoÉ Dinheiro, 2026-09](https://istoedinheiro.com.br/novas-regras-pix-banco-central-2027); [Agência Gov, 2026-09](https://agenciagov.ebc.com.br/noticias/202609/ajustes-pontuais-organizam-regras-operacionais-do-pix-automatico); [Diário do Comércio, 2026-09](https://diariodocomercio.com.br/financas/pix-conta-salario-2027/)
- **Instrução Normativa BCB nº 746 (June 2026):** covers limits in Pix Automático and requests to raise or lower the daily limit, in force from 1 October 2026. The search summary did not say which page this came from. — [A Tarde, 2026](https://atarde.com.br/economia/nova-regra-do-pix-entra-em-vigor-em-outubro-veja-o-que-muda-1392741); [Contábeis, 2026](https://www.contabeis.com.br/noticias/77527/banco-central-muda-regras-de-limites-do-pix/)
- **Coming in 2027:** the BCB's November 2026 package includes improvements to Pix Automático for subscriptions and recurring payments, rolled out gradually through 2027. — [Agência Brasil, 2026-11](https://agenciabrasil.ebc.com.br/economia/noticia/2026-11/pix-tera-novas-regras-de-seguranca-e-melhorias-em-2027)
- **Adoption:** companies receiving by Pix Automático went from 275 in August 2025 to about 14 mil in August 2026. — [Banco Safra, O Especialista, 2026](https://oespecialista.safra.com.br/pix-automatico-pagamento-contas-recorrentes/)

#### Woovi (OpenPix)
- **API:** Woovi presents Pix Automático as an "API completa para criar cobranças recorrentes". — [Woovi Ajuda (undated)](https://ajuda.woovi.com/hc/duvidas-frequentes/articles/pix-automatico-woovi)
- **How it is created:**
  - It goes through the assinaturas (subscriptions) endpoint with type `PIX_RECURRING`.
  - The feature must first be enabled on the account; otherwise the API returns an error.
  - The default frequency is monthly, and `BIMESTRAL` is not accepted.
  - Source: [Woovi Ajuda, "Campos obrigatórios para criar um Pix Automático" (undated)](https://ajuda.woovi.com/hc/duvidas-frequentes/articles/1793063295-campos-obrigatorios-para-criar-um-pix-automatico)
- **Customer side:** the customer authorizes once, and later instalments are paid automatically from the available balance. — [Woovi article (undated)](https://woovi.com/en/articles/pix-para-recorrencia)
- **BaaS:** Woovi's BaaS lets platforms, ERPs and marketplaces offer Pix Automático to their own clients. — [Woovi BaaS (undated)](https://woovi.com/baas/)
- **Regulation:** Woovi received BCB approval as an instituição de pagamento and is a direct Pix participant. — [Startups.com.br (date not shown)](https://startups.com.br/?p=312627); [Woovi (undated)](https://woovi.com/cpc/)
- No launch date for Woovi's Pix Automático was found.

#### AbacatePay
- **Enablement:** "PIX Automático para assinaturas está disponível mediante habilitação no dashboard". Subscriptions can now be created with `methods: ["PIX"]`; before, only cards were accepted. — [AbacatePay changelog (undated)](https://docs.abacatepay.com/pages/changelog)
- **Conflicting docs:** the "Criar Checkout de assinatura" page still says "Assinaturas suportam apenas CARD." — [AbacatePay docs (undated)](https://docs.abacatepay.com/pages/subscriptions/create)
- **Endpoints:** `POST /subscriptions/create`, plus list, get, change-plan and cancel. "Pela API, o /v2/subscriptions/cancel cancela na hora". Billing cycles: semanal, mensal, trimestral, semestral e anual. — [AbacatePay Subscriptions API (undated)](https://www.abacatepay.com/api/subscriptions)
- **Webhooks:** subscription events include `subscription.renewed` and `subscription.cancelled`, which carry a per-cycle Pix payment URL. — [AbacatePay webhooks (undated)](https://docs.abacatepay.com/pages/webhooks/events/subscriptions)
- **Restrictions:** the customer authorizes the recurrence once in their bank app. "Cupom e trial não se aplicam ao Pix Automático (só cartão)", because the amount is fixed at authorization. — [AbacatePay, Pix Automático (undated)](https://www.abacatepay.com/o-que-e/pix-automatico)
  - This conflicts with a marketing page that mentions trials of up to 90 days without limiting them to cards. — [AbacatePay assinaturas (undated)](https://www.abacatepay.com/assinaturas)

#### Efí Bank (formerly Gerencianet; another Pix-first provider that came up)
- **API:** Efí has a dedicated "Pix Automático" section in its API Pix docs, and using it requires an Efí digital business account (Conta Digital Efí Empresas). — [Efí Dev docs (undated; fetch blocked, from search summary)](https://dev.efipay.com.br/en/docs/api-pix/pix-automatico/)
- **Who pays:** "Para pessoas físicas, o Pix Automático será completamente gratuito. Já para empresas, será cobrada uma pequena tarifa somente quando o pagamento for recebido." — [Efí Pix Automático page (undated)](https://sejaefi.com.br/efi-pay/pix-automatico)

#### Celcoin
- **Receiver-side docs** ("recebedora") exist:
  - Cancellation: the company cancels the consent, and once the payer's PSP responds, Celcoin sends a webhook confirming it. — [Celcoin developers, Cancelamento de Recorrência (undated)](https://developers.celcoin.com.br/docs/recebedora-cancelamento-de-pix-automático)
  - Authorization: "Autorização - Jornada 2", with a sample payload that includes the REC charge type. — [Celcoin developers (undated)](https://developers.celcoin.com.br/docs/autorização-jornada-2-copy-copy-1)

#### Transfeera
- **API and sandbox:** Transfeera offers Pix Automático through its API and says it was ready when the BCB released the feature. Its sandbox lets clients test transactions. — [Transfeera blog, 2025 (pre-2026)](https://transfeera.com/blog/pix-automatico-saiba-como-funciona/)
- **Scheduling:** "para valores fixos em qualquer uma das jornadas, a Transfeera pode fazer os agendamentos recorrentes das cobranças para você" (Agendamento Automático). — [Transfeera, solução Pix Automático (undated)](https://transfeera.com/solucoes/pix-automatico)
- **Ownership:** PayRetailers sells Pix Automático in partnership with Transfeera, described as "a PayRetailers company". — [PayRetailers (undated)](https://www.payretailers.com/en/pix-automatico)

#### Banco Inter PJ
- **Availability:** Inter says Inter Empresas clients can already use Pix Automático; you only need to open a free PJ account. The blog gave 16 June 2025 as the BCB launch date. — [Inter blog (undated, apparently 2025)](https://blog.inter.co/pix-automatico-para-empresas/); [Inter Pix Automático page (undated)](https://inter.co/empresas/pix-automatico/)
- **API and webhooks:** "No Inter, o processo é rápido, sem burocracias e ocorre via API… Graças à integração via API e ao uso de Webhook, o Pix automático pode se conectar aos sistemas internos da empresa." — [Inter blog (undated, apparently 2025)](https://blog.inter.co/pix-automatico-para-empresas/)
- **Third-party description:** a comparison says Inter's API flow "cria a recorrência, pede a confirmação ao cliente, envia cada cobrança e pede nova tentativa". — [Designmaster comparison (undated)](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/)
- **Webhook docs:** the search result for Inter's API Pix reference showed webhook endpoints for Pix Cobrança (`https://cdpj.partners.bancointer.com.br/pix/v2/webhook/{chave}`), but the search engine dated that material at about 2,300 days old, and it does not mention Pix Automático. — [Inter developers, API Pix (possibly outdated)](https://developers.inter.co/references/pix)
- No developers.inter.co page specific to Pix Automático was found.

#### Cora
- **Help center:** "A função para receber de seus clientes por este meio ainda não está disponível". Cora accounts can *pay* Pix Automático. — [Cora Ajuda (undated)](https://www.cora.com.br/ajuda/pix/o-que-e-o-pix-automatico-e-como-funciona/)
- **Blog:** "Na Cora, o Pix Recorrente já está disponível para enviar pagamentos da conta PJ" (that is, the payer side). — [Cora blog (undated)](https://www.cora.com.br/blog/pix-recorrente-cora/)
- **Conflict:** another Cora blog text says Cora offers "a opção de receber os pagamentos recorrentes por meio do Pix Automático". The search summary did not identify which page; this is the likely one. — [Cora blog (undated)](https://www.cora.com.br/blog/pix-automatico/)

#### Sicredi
- **Offer:** Sicredi offers its corporate members Pix Automático as recebedor, aimed at uses such as gyms and schools. — [Sicredi cooperative news (undated)](https://www.sicredi.com.br/coop/botucarai/noticias/produtos/sicredi-lanca-pix-automatico-para-empresas-com-foco-em-cobrancas-recorrentes/)
- **Integration:** it requires the API Pix. — [Sicredi API Pix (undated)](https://www.sicredi.com.br/site/pixpj/api-pix/)
- **Technical guide (2026-01-13):**
  - It covers automating collections, including recurring payments by Pix Automático.
  - Prerequisite: Pix key(s) linked to a Sicredi checking or savings account.
  - Step 1 is to ask your cooperative for enrollment.
  - Credentials and certificates are issued through the Sicredi developer portal.
  - Source: [Sicredi guia técnico API Pix, 2026-01-13](https://www.sicredi.com.br/media/produtos/filer_public/2026/01/13/guia_tecnico_integracoes_apipix.pdf)
- **Separate contract:** the API Pix contract does not cover Pix Automático; a separate Pix Automático service contract applies. — [Sicredi contrato API Pix, 2026-10-27](https://www.sicredi.com.br/media/produtos/filer_public/2026/10/27/contrato_api_pix-a53ac.pdf); [Sicredi contrato Pix Automático, 2026-02-18](https://www.sicredi.com.br/media/produtos/filer_public/2026/02/18/contrato_pix_automatico.pdf)

#### Sicoob
- **Offer:** "Pix Automático permite pagamentos recorrentes com autorização única. Ideal para mensalidades, assinaturas e muito mais." and "Além de pagar, você também pode receber via Pix Automático". — [Sicoob Pix (undated)](https://www.sicoob.com.br/web/sicoob/pix)
- **Launch date:** a Sicoob news item says it would launch on 16 June, in line with the BCB schedule. The page header reads 27/07/2026, which conflicts with that. — [Sicoob news](https://www.sicoob.com.br/web/sicoobcoopernapi/noticias/-/asset_publisher/xAioIawpOI5S/content/id/271687388)
- **API:** Sicoob has a developer portal for ERP integration, but no Pix Automático API documentation was found. The API Pix manual found is v1.0 from 2021. — [Sicoob developer page (undated)](https://www.sicoob.com.br/web/sicoob/servicos-empresa/-/asset_publisher/lPNqdz0jZZX1/content/id/166036588)

#### C6 Bank PJ
- **Offer (May 2026):** Pix Automático receiving is pitched to companies with subscriptions or monthly fees. It is activated in the app and is "disponíveis gratuitamente para 100% da base". The enrollment steps are app-based, with no API mentioned. — [C6 blog, May 2026](https://www.c6bank.com.br/blog/pix-automatico-empresas)
- **Retries:** C6 contrasts Pix Automático ("Pelo menos duas tentativas na data de vencimento mais três novas tentativas em datas posteriores") with Pix recorrente ("Apenas uma tentativa"). — [C6 blog, 2026](https://www.c6bank.com.br/blog/pix-automatico-empresas)
- **APIs:** C6's integrations page: "Conecte Pix, boleto, pagamentos, adquirência e outros serviços financeiros do C6 Empresas a sua plataforma". — [C6 APIs e integração (undated)](https://www.c6bank.com.br/apis-integracao/)
- No Pix Automático API documentation was found.

#### Itaú
- **Channel:** Pix Automático is "disponível apenas para clientes recebedores que utilizam APIs e CNABs". — [Itaú Empresas (undated)](https://www.itau.com.br/empresas/pix/pix-automatico)
- **Price claim:** "Tarifa zero para os seus clientes (independentemente da instituição em que tenham conta) e tarifa competitiva para recebedores", with integration by API or CNAB. — [Itaú BBA blog (undated)](https://blog.itau.com.br/ibba/o-que-pix-automatico-e-por-que-fazer-com-o-itau-bba)
- **Features:** API or CNAB integration, scheduling two days ahead, and programmable retry. — [Itaú BBA Pix Automático (undated)](https://www.itau.com.br/itaubba-pt/pix/pix-automatico)
- **Itaú analysis:** Pix Automático can raise payment adimplência by up to 30%. — [Itaú RI news (undated)](https://www.itau.com.br/relacoes-com-investidores/noticias/pix-automatico-impulsiona-eficiencia-e-pode-elevar-adimplencia-de-pagamentos-em-ate-30-aponta-analise-do-itau-unibanco/)

#### Bradesco
- **2025 opening:** Bradesco opened Pix Automático to PF and PJ in April 2025. Companies had to contact their account manager, and at first it was limited to Bradesco account holders collecting from Bradesco customers. — [Mobile Time, 2025-04-03 (pre-2026)](https://www.mobiletime.com.br/noticias/03/04/2025/bradesco-pix-automatico/); [Times Brasil, 2025 (pre-2026)](https://timesbrasil.com.br/empresas-e-negocios/bradesco-libera-pix-automatico-para-clientes-pessoa-fisica-e-pessoa-juridica/)
- **API manual:** Bradesco's API Pix manual covers the BCB security rules and receiver onboarding with credentials and certificates. — [Bradesco API Pix manual (undated)](https://banco.bradesco/pix/assets/docs/api_pix_200.pdf)
- No Bradesco Pix Automático API endpoint spec was found.

#### Santander
- **Offer:** the Pix Automático page for companies lists "integração via API". Activation is in the app or Internet Banking Santander Empresas → Pix → "Ativar Pix Automático". — [Santander Empresas (undated)](https://www.santander.com.br/empresas/recebimentos/pix-automatico/)
- **API access:** through the Portal do Desenvolvedor. — [Santander Pix PJ (undated)](https://www.santander.com.br/banco/pix-pj); [Santander Cash API (undated)](https://www.santander.com.br/empresas/cash/api)
- **CNAB:** a CNAB 750 Pix Automático "multibanco" layout v7 is published, with recurrence remessa and retorno sections. — [Santander layout v7, file dated 2026-05-19](https://cms.santander.com.br/sites/WPS/documentos/arq-layout-pix/26-05-19_173450_arquivo-eletronico-pix-automatico-multibanco-layout-cnab-750-v7.pdf)

#### Banco do Brasil
- **2025 launch:** BB offered Pix Automático to all PF and PJ clients from 29 May 2025. A company must activate a convênio with BB to manage receipts in BB Digital PJ, via API or standardized files, and can split receipts across up to six accounts. — [O Povo, 2025-05-23 (pre-2026)](https://www.opovo.com.br/noticias/economia/2025/05/23/banco-do-brasil-comeca-a-oferecer-pix-automatico-a-todos-os-clientes-pf-e-pj-no-dia-29.html); [CNN Brasil, 2025-05 (pre-2026)](https://www.cnnbrasil.com.br/economia/macroeconomia/banco-do-brasil-amplia-pix-automatico-para-todos-os-clientes/)
- **Boleto com Pix Automático (28 April 2026):** the customer pays a boleto through its Pix QR code and authorizes future payments. "Inicialmente, apenas empresas que usam a API de cobrança do banco estão aptas a usar o produto". The usual boleto rules apply, including late charges (encargos). — [IstoÉ Dinheiro, 2026-04-28](https://istoedinheiro.com.br/bb-lanca-boleto-com-pix-automatico-para-pagamentos-recorrentes); [Mercado & Consumo, 2026-04-28](https://mercadoeconsumo.com.br/28/04/2026/servicos/banco-do-brasil-lanca-boleto-com-pix-automatico-para-cobrancas-recorrentes/)

#### Other providers with Pix Automático that came up
- **Asaas** (included only as a reference, since it refused the account): it has a full Pix Automático API and uses Jornada 3, "consentimento… obtido durante o pagamento da primeira cobrança". It offers Pix Automático automatically on eligible subscriptions and rejects subscriptions that have a discount. — [Asaas docs (undated)](https://docs.asaas.com/docs/pix-automatico); [Asaas docs (undated)](https://docs.asaas.com/docs/oferta-automática-de-pix-automático-em-assinaturas-via-api)
- **EBANX:** the customer authorizes by QR code, then the merchant schedules payments by API. Pending enrollments expire after 30 days, and the Direct API is Brazil-only. — [EBANX docs (undated)](https://docs.ebanx.com/docs/pix-automatico/overview); [EBANX fixed enrollments (undated)](https://docs.ebanx.com/docs/pix-automatico/pix-automatico-fixed)
- **Other API docs:** PagBrasil (an integration guide published June 2025), Pagsmile, Adyen and Pismo (core banking) also document Pix Automático APIs. — [PagBrasil, 2025-06 (pre-2026)](https://www.pagbrasil.com/blog/pix/pagbrasils-automatic-pix-integration-guide-for-developers/); [Pagsmile (undated)](https://docs.pagsmile.com/reference/payin/vault/brazil/pix-automatic); [Adyen (undated)](https://docs.adyen.com/payment-methods/pix/recurring-payments); [Pismo (undated)](https://developers.pismo.io/pismo-docs/docs/pix-automatic)
- **Mercado Pago:** its blog says that to sell subscriptions with Pix Automático you must "contratar o serviço na instituição financeira, cadastrar os planos com valor fixo e periodicidade definida". No Mercado Pago API endpoint for Pix Automático mandates was confirmed. — [Mercado Pago blog (undated)](https://www.mercadopago.com.br/blog/pix-automatico-vender-pacotes-assinaturas)
- **Unclear:** Iugu, PagBank and InfinitePay publish Pix Automático guides or blog posts, but whether they offer receiver APIs was not confirmed. Stark Bank: nothing found on Pix Automático. — [Iugu guide (undated)](https://marketing.iugu.com/guiapixautomatico); [PagBank blog (undated)](https://blog.pagbank.com.br/pix-automatico-pagbank); [InfinitePay blog (undated)](https://www.infinitepay.io/blog/pix-automatico)

### Inferences
- **Availability summary, December 2026 (my synthesis of the findings above):**

| Option | Pix Automático for the receiver via API | Evidence |
|---|---|---|
| Woovi | Yes: subscriptions endpoint, type `PIX_RECURRING`, enabled per account | Official help center (undated) |
| AbacatePay | Yes per changelog (enable in dashboard); docs contradict each other | Official docs (undated) |
| Efí (other) | Yes: Pix Automático section in API Pix docs | Official docs and tariff (via search summary) |
| Celcoin | Yes: receiver docs (Jornada 2, cancellation, webhooks) | Official dev docs (undated) |
| Transfeera | Yes: API, sandbox, Agendamento Automático | Official pages (2025) |
| Inter | Claimed "via API + Webhook"; no endpoint docs found | Official blog (2025) |
| Cora | No: help center says receiving is not available; one blog says otherwise | Official (undated) |
| Sicredi | Yes: API Pix plus separate Pix Automático contract | Official PDFs (2026) |
| Sicoob | Receiving offered; no API details found | Official pages (undated) |
| C6 | Receiving offered free in the app (May 2026); API not confirmed | Official blog (2026) |
| Itaú | Yes, API/CNAB only | Official (undated) |
| Bradesco | Offered (2025, through account manager); no API spec found | Press (2025) |
| Santander | Yes: "integração via API" plus CNAB 750 v7 (2026) | Official (2026) |
| Banco do Brasil | Yes: convênio, API or files; boleto + Pix Automático through API de cobrança (April 2026) | Press (2025/2026) |

- **Endpoints, from my prior knowledge of the BCB API Pix spec (not verified this session):**
  - The bank and Efí implementations follow the standard Pix Automático resources: `/locrec` (recurrence location), `/rec` (recorrências), `/solicrec` (solicitação de confirmação de recorrência), `/cobr` (cobranças recorrentes, with a retry-request operation), and webhooks `/webhookrec` and `/webhookcobr`.
  - Woovi, AbacatePay and Asaas wrap this in their own subscription objects instead.
  - Check the live spec at bacen.github.io/pix-api before using these names.
- **Authorization journeys, from my prior knowledge of the BCB guide (partly confirmed by Asaas and Celcoin docs):**
  - Jornada 1: a push request sent to the payer's bank app.
  - Jornada 2: a QR code for authorization only.
  - Jornada 3: a QR code that pays the first charge and authorizes in the same step.
  - Jornada 4: authorization offered after a QR payment.
  - For a club that already collects the first month at signup, Jornada 3 (or 4) fits best.
- **Scheduling window:** the receiver must send each monthly charge to its PSP a few days before the due date. Asaas says "entre 2 e 10 dias úteis"; Itaú says 2 days ahead. So the system needs a scheduled job (for example pg_cron plus an edge function) that creates next month's charge in advance. Provider-side scheduling (Transfeera Agendamento Automático, Woovi/AbacatePay subscriptions) removes that need.
- **Gateway vs bank:** Woovi, a direct Pix participant and BCB-authorized IP, sits closest to the rail among the gateways. AbacatePay's regulatory status and underlying partner PSP were not found.

### Gaps
- No official BCB list of PSPs that offer Pix Automático to receivers was found; the most recent count (more than 90 in adhesion) is from 2024.
- Exact endpoint names and webhook event names for Inter, Sicoob, C6, Bradesco, Santander and BB could not be confirmed (developer portals not reachable through search; fetching stopped after hosts were blocked).
- How Woovi signals webhooks for Pix Automático, and its retry options: not verified (search budget ran out).
- Launch dates for Woovi, AbacatePay and Efí Pix Automático APIs were not found.
- The `PERMITE_3R_7D` policy name and the "3 new attempts in 7 days" detail come from secondary blogs; the BCB FAQ only confirms the 18h–21h retry and that later retries depend on the authorization.
- A search snippet mentioned API Pix v2.10.0 with improvements for managing Pix Automático recurrences, but the source page couldn't be identified.

---

## 2. Other ways to charge Pix every month (Pix Cobrança com vencimento/cobv, bolepix, payment links) with webhooks

### Takeaway
Every bank API Pix supports **cobv** (Pix Cobrança com vencimento) plus webhooks. The gateways support per-cycle Pix charges or links, where the customer pays manually each month. These are fallbacks that need no authorization, but the customer must act every month. BB's 2026 "boleto com Pix Automático" and the new BCB hybrid-billing rules show banks are merging boleto, Pix and Pix Automático.

### Cited Findings
- **cobv endpoints (Bradesco):** Bradesco's API Pix layout lists "Criar / Revisar / Consultar / Consultar Lista de Cobranças com vencimento", plus EMV/QR variants. — [Bradesco Layout API PIX (undated)](https://wspf.banco.bradesco/wsValidadorUniversal/Content/Pdf/Layout_API_PIX.pdf)
- **Standard paths:** open-source API Pix clients map `PUT /cobv/{txid}` (create) and `PATCH /cobv/{txid}` (revise), and set up webhooks with `PUT /webhook/{chave}`, which is how the receiver's PSP notifies the receiver. — [laravel-psp-pix, Packagist (undated)](https://packagist.org/packages/andersonav/laravel-psp-pix)
- **Efí cobv:** you can query a specific revision (`/v2/cobv/:txid/?revisao=1`), and the sandbox can simulate every status returned by the API and the webhook. — [Efí Dev, Due Charges (undated)](https://dev.efipay.com.br/en/docs/api-pix/cobrancas-com-vencimento/)
- **Sicredi:** the 2026 guide covers "pagamento com vencimento futuro" as well as recurring payments by Pix Automático. — [Sicredi guia técnico, 2026-01-13](https://www.sicredi.com.br/media/produtos/filer_public/2026/01/13/guia_tecnico_integracoes_apipix.pdf)
- **Inter:** webhooks for Pix Cobrança exist (`/pix/v2/webhook/{chave}`); the doc may be outdated. — [Inter developers](https://developers.inter.co/references/pix)
- **BB boleto com Pix Automático (April 2026):** a hybrid boleto whose QR payment also authorizes future debits. It keeps boleto rules (encargos) and at first requires BB's API de cobrança. — [IstoÉ Dinheiro, 2026-04-28](https://istoedinheiro.com.br/bb-lanca-boleto-com-pix-automatico-para-pagamentos-recorrentes)
- **Hybrid billing rules:** Resolução BCB 587 (Sept 2026) adds rules to avoid duplicate payment in hybrid billing, including automatic cancellation of the Pix Cobrança once the boleto is paid, and vice versa. — [Diário do Comércio, 2026-09](https://diariodocomercio.com.br/financas/pix-conta-salario-2027/)
- **AbacatePay (non-automatic):** subscription webhooks (`subscription.renewed`) carry a per-cycle Pix payment URL, so the customer pays each cycle manually. Boleto is R$ 2,50 when paid. — [AbacatePay webhooks (undated)](https://docs.abacatepay.com/pages/webhooks/events/subscriptions); [AbacatePay (undated)](https://www.abacatepay.com/duvidas/como-funciona-a-abacatepay)
- **Asaas (reference):** a standard subscription paid by Pix is not Pix Automático; each charge is paid by the payer, while an active authorization debits without confirmation each cycle. — [Asaas docs (undated)](https://docs.asaas.com/docs/diferen%C3%A7a-entre-pix-autom%C3%A1tico-e-assinaturas)
- **Woovi:** "Na Woovi você paga apenas 0,8% por transação paga, sem custos com mensalidades, sem custo para gerar cobranças". Woovi also lists four ways to run recurring billing (not detailed in the snippet) and has a "Cobrança pelo WhatsApp via Pix" product page. — [Woovi article (undated)](https://woovi.com/artigos/pix-para-recorrencia-por-que-usar-o-pix-em-assinaturas/); [Woovi WhatsApp (undated)](https://woovi.com/pix/whatsapp/)
- **Mercado Pago Subscriptions API:** you set frequency and amount, and "Mercado Pago cuidará das cobranças e das novas tentativas em caso de pagamento recusado". It lists "Meios de pagamento online e offline, como Pix e boleto bancário". It is not clear whether Pix works inside recurring subscriptions or only for one-off payments. — [Mercado Pago developers (undated)](https://www.mercadopago.com.br/developers/pt/docs/subscriptions/overview)
- **Cora API:** "QR Code Pix por API: 1% do valor da cobrança (máximo R$ 0,50 por cobrança paga)" (Cora Pro). — [Cora llms-full.txt (undated)](https://www.cora.com.br/llms-full.txt)

### Inferences
- **Fallback for customers who decline the authorization:** create a monthly cobv (or a gateway Pix charge or link), send it by WhatsApp a few days before the due date, and mark it paid by webhook. Every option on the list can do this, including Cora, which can't receive Pix Automático.
- **Most robust setup:** Pix Automático as the default, with a cobv or link for customers who decline the authorization or whose automatic debit fails after the retries.

### Gaps
- "Bolepix" (boleto + Pix QR) pricing and webhook details by bank (Inter, Sicoob, Sicredi, C6) were not found in this session.
- Whether Mercado Pago's recurring subscriptions accept Pix (vs card only) was not confirmed.

---

## 3. Integration requirements: client certificate / mTLS, serverless compatibility, OAuth, sandbox, docs, SDKs

### Takeaway
- **Banks and Efí** use the BCB API Pix model: OAuth client credentials plus a client certificate. Confirmed in sources for Sicredi and Bradesco.
- **Supabase Edge Functions:** Deno can send a client certificate through `Deno.createHttpClient`, but no source confirms that Supabase's hosted runtime allows it, so it must be tested.
- **Gateways (Woovi, AbacatePay):** their REST/webhook model is the easiest fit for Supabase plus Vercel, but their auth details were not re-verified here.

### Cited Findings
- **Sicredi:** access credentials and certificates are issued through the Sicredi developer portal after enrollment through the cooperative. — [Sicredi guia técnico, 2026-01-13](https://www.sicredi.com.br/media/produtos/filer_public/2026/01/13/guia_tecnico_integracoes_apipix.pdf)
- **Bradesco:** the API Pix manual covers the BCB security rules and receiver onboarding with credentials and certificates. — [Bradesco API Pix manual (undated)](https://banco.bradesco/pix/assets/docs/api_pix_200.pdf)
- **Deno client certificates:** Deno's client-certificate example builds `Deno.createHttpClient({ key, cert })` and passes it to `fetch(url, { client })`. A custom CA can be passed with `caCerts`. — [Deno docs (undated)](https://docs.deno.com/api/deno/~/Deno.createHttpClient)
- **Deno 1.x:** `Deno.createHttpClient` was unstable and needed the unstable flag. — [openai-node mTLS example (undated)](https://raw.githubusercontent.com/openai/openai-node/HEAD/examples/mtls/README.md)
- **Supabase runtime version:** a Supabase changelog entry says Edge Functions run on Deno 2.1 locally through the CLI before the hosted upgrade; older hosted notes list Deno 1.43/1.45 compatibility. So the hosted runtime may lag local tooling. — [Supabase changelog, Edge Functions (dates not shown)](https://supabase.com/changelog?tags=edge+functions)
- **Supabase community:** a user asked about calling a bank's OAuth2 + TLS-client-certificate API from Edge Functions with `Deno.createHttpClient()`; the snippet showed no working solution. — [Answer Overflow (date not shown)](https://www.answeroverflow.com/m/1407359757743947786)
- **Netlify precedent:** on Netlify Edge, `Deno.createHttpClient` worked in the local CLI but threw "not a function" in production, which shows hosted runtimes may not expose it. — [Netlify forum (older thread; possibly outdated)](https://answers.netlify.com/t/proxy-fetch-requests-from-the-edge/107043)
- **Storing the certificate:** keep the PEM certificate and key as environment secrets, not in code. — [bunny.net docs (undated)](https://bunny.net/docs/scripting/https-ssl-certificates)
- **Sandboxes:** Efí's sandbox simulates every API and webhook status. — [Efí Dev (undated)](https://dev.efipay.com.br/en/docs/api-pix/cobrancas-com-vencimento/) Transfeera offers a sandbox for Pix Automático. — [Transfeera blog, 2025 (pre-2026)](https://transfeera.com/blog/pix-automatico-saiba-como-funciona/)
- **Woovi:** BaaS docs on the OpenPix developer portal. — [OpenPix developers (undated)](https://developers.openpix.com.br/en/docs/baas/basic-flux-baas)
- **AbacatePay:** documented subscription endpoints and webhooks. — [AbacatePay docs (undated)](https://docs.abacatepay.com/)
- **Celcoin:** developer portal with receiver Pix Automático guides. — [Celcoin developers (undated)](https://developers.celcoin.com.br/docs/recebedora-cancelamento-de-pix-automático)
- **Inter:** says its API Pix integration is free and that Pix Automático connects "via API… e ao uso de Webhook". — [Inter blog (2025)](https://blog.inter.co/pix-automatico-para-empresas/); [Inter API Pix page (undated)](https://inter.co/empresas/api-pix/)

### Inferences
- **Easiest fit:** gateways that authenticate with an API key over plain HTTPS fit the Supabase Edge Functions model with no certificate handling. From prior knowledge, *not verified this session*: Woovi uses an `Authorization` header with an AppID, and AbacatePay uses a Bearer API key.
- **Bank APIs plus Efí need mTLS:** Inter, Sicredi, Sicoob, BB, Itaú, Bradesco, Santander, C6 and Cora require a client certificate. Confirmed here only for Sicredi and Bradesco; the others are from prior knowledge (for example, Inter's .crt/.key and Efí's .p12).
- **Webhooks over mTLS (prior knowledge, not verified this session):** the BCB API Pix webhook model expects the PSP to call the receiver's webhook over mTLS. A Supabase or Vercel endpoint behind a managed TLS gateway generally can't ask for a client certificate. In practice that means one of:
  - using the provider's option to skip mTLS on webhooks (Efí documents one), plus a secret in the URL;
  - re-querying the charge status by API after each webhook;
  - polling.
- **If Supabase's hosted runtime rejects client certificates:** a small Node.js serverless function on Vercel (already in the stack), using an HTTPS agent with cert/key, could proxy the bank calls.
- **Plan an mTLS spike before choosing a bank:** one test call from a deployed edge function.

### Gaps
- No Supabase documentation confirms that `Deno.createHttpClient` with `cert`/`key` works in hosted Edge Functions as of December 2026; it needs a deployed test.
- Woovi's and AbacatePay's auth schemes, webhook signature validation and SDKs were not re-verified (search budget ran out).
- Documentation quality for C6, Sicoob, Itaú, Bradesco, Santander and BB developer portals could not be assessed (portals not reached).

---

## 4. Prices in 2026: per Pix received, per Pix Automático charge, monthly or API fees, minimums

### Takeaway
- **Published prices:** AbacatePay (R$ 0,80 flat per charge, including Pix Automático), Woovi (about 0,80% per confirmed Pix, min R$ 0,50 / max R$ 5,00, no monthly fee) and Efí (R$ 3,50 per Pix Automático liquidado; 1,19% per ordinary API Pix).
- **Inter:** a 2025 report said R$ 0,50 per settled Pix Automático, not confirmed for 2026.
- **C6:** advertises Pix Automático receiving as free (May 2026).
- **Big banks, cooperatives, Celcoin and Transfeera:** no public prices; they say "tarifa competitiva" or quote on request.

### Cited Findings
- **BCB:** the payer can never be charged; the receiver's PSP sets the receiver's fee at its discretion. — [BCB FAQ (undated)](https://cdn-www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf)
- **Woovi:**
  - Pix Automático page: "Sem mensalidade e sem taxa de adesão. Por Pix Confirmado Taxa mínima de R$ 0,50 e máxima de R$ 5,00". It sends readers to the plans page for the full tariff, which was not seen. — [Woovi Pix Automático (undated)](https://woovi.com/produtos/pix-automatico/cpc/)
  - General article: "0,8% por transação paga". — [Woovi article (undated)](https://woovi.com/artigos/pix-para-recorrencia-por-que-usar-o-pix-em-assinaturas/)
  - Third-party: "A Woovi cobra 0,80% por Pix confirmado, com mínimo de R$ 0,50 e máximo de R$ 5,00, ou R$ 0,85 fixos no outro plano". — [Designmaster (undated)](https://www.designmaster.com.br/plugins/pix-woocommerce/)
- **AbacatePay:**
  - "R$ 0,80 por Pix pago", no monthly or sign-up fee; boleto R$ 2,50 when paid. — [AbacatePay (undated)](https://www.abacatepay.com/duvidas/como-funciona-a-abacatepay)
  - Pix Automático: "R$ 0,80 por cobrança, sem taxa de assinatura". — [AbacatePay Pix Automático (undated)](https://www.abacatepay.com/o-que-e/pix-automatico)
  - Card: 3,5% + R$ 0,60, and "cartão é sob consulta — a liberação não é automática". The search summary did not identify the exact page; this is the likely one. — [AbacatePay site (undated)](https://www.abacatepay.com/micro-saas)
  - A third-party guide warns to confirm the R$ 0,80 in the dashboard on the day of integration. — [CrazyStack (undated)](https://www.crazystack.com.br/blog/abacate-pay-virou-febre/)
- **Efí:**
  - "Tarifa padrão por Pix Automático liquidado: R$ 3,50", plus 1,19% per Pix received through the API. — [Efí tarifas (undated)](https://sejaefi.com.br/central-de-ajuda/tarifas-e-prazos/tarifas-cobradas-pela-gerencianet)
  - A third-party guide cites "na tabela de novembro de 2026 da Efí Bank… R$ 3,50 por Pix liquidado". — [Nação Digital (undated; cites Nov 2026 table)](https://nacao.digital/blog/pix-automatico/)
  - A gateway comparison says Efí was the only provider it read that published a Pix Automático price. — [Dardo (undated)](https://dardo.studio/pt/blog/gateway-de-pagamento/)
- **Inter:**
  - Monitor Mercantil (around launch, about a year old) reported Inter would charge "uma das menores tarifas por Pix liquidado do mercado, de R$ 0,50". Page fetch was blocked. — [Monitor Mercantil, ~2025 (pre-2026; unconfirmed for 2026)](https://monitormercantil.com.br/pix-automatico-inter-aposta-em-taxa-mais-competitiva-do-mercado/)
  - Inter's API Pix page says the integration is free but does not publish the receipt tariff. — [Designmaster comparison (undated)](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/); [Inter API Pix (undated)](https://inter.co/empresas/api-pix/)
  - A third party says Inter charges 0,9% on receipts by dynamic immediate QR code (min R$ 0,10, max R$ 1,50). — [Wise blog (undated)](https://wise.com/br/blog/banco-inter-cobra-pix-pj)
- **C6:** Pix Automático receiving is "gratuito" for PJ and "disponíveis gratuitamente para 100% da base". — [C6 blog, May 2026](https://www.c6bank.com.br/blog/pix-automatico-empresas)
- **Cora:** "QR Code Pix por API: 1% do valor da cobrança (máximo R$ 0,50 por cobrança paga)" (Cora Pro). — [Cora llms-full.txt (undated)](https://www.cora.com.br/llms-full.txt)
- **Itaú:** "tarifa competitiva para recebedores", with no amount published. — [Itaú BBA blog (undated)](https://blog.itau.com.br/ibba/o-que-pix-automatico-e-por-que-fazer-com-o-itau-bba)
- **Transfeera:** has a pricing page, but no Pix Automático values appeared in search. — [Transfeera planos e preços (undated)](https://transfeera.com/planos-e-precos/)
- **Market context:** each institution sets the receiver fee, fixed or percentage. — [TKI Tecnologia (2026)](https://tkitecnologia.io/blog/pix-guia-completo/) One estimate puts the break-even of Pix Automático vs alternatives at R$ 50–100 per charge, depending on provider. — [Nação Digital (undated)](https://nacao.digital/blog/pix-automatico/)

### Inferences
- **Estimated monthly Pix cost** at about 350 charges and R$ 35.000 per month (average R$ 100; plans R$ 79,90–129,90), assuming every customer pays by Pix (my arithmetic on the published rules):

| Option | Rule | Per charge (R$ 79,90 / R$ 129,90) | ≈ Monthly |
|---|---|---|---|
| Woovi Pix Automático | 0,80% (min 0,50 / max 5,00) | 0,64 / 1,04 | **≈ R$ 280** |
| Woovi fixed plan (third-party info) | R$ 0,85 | 0,85 | ≈ R$ 298 |
| AbacatePay Pix Automático | R$ 0,80 flat | 0,80 | **R$ 280** |
| Efí Pix Automático | R$ 3,50 flat | 3,50 | **R$ 1.225** (3,5% of revenue) |
| Efí ordinary API Pix (cobv/QR) | 1,19% | 0,95 / 1,55 | ≈ R$ 416 |
| Inter Pix Automático (2025 report, unconfirmed) | R$ 0,50 | 0,50 | ≈ R$ 175 |
| Inter dynamic QR (third party) | 0,9% (min 0,10 / max 1,50) | 0,72 / 1,17 | ≈ R$ 315 |
| Cora QR via API (Pix Automático receiving not available) | 1%, max R$ 0,50 | 0,50 | ≈ R$ 175 |
| C6 Pix Automático (advertised free; API unconfirmed) | R$ 0 | 0 | R$ 0 |

- **Differences:** the gap between R$ 0,50–0,80 and Efí's R$ 3,50 is about R$ 950 per month at this volume. Any customers who pay by card through the other provider lower the Pix figures proportionally.

### Gaps
- No 2026 Pix Automático price was found for Inter (official), Sicredi, Sicoob, Itaú, Bradesco, Santander, BB, Celcoin or Transfeera. These are likely negotiated or quoted on request.
- Woovi's plans page (the authoritative Pix Automático tariff) was not seen; the 0,80% figure is inferred from other Woovi and third-party pages.
- Whether AbacatePay's R$ 0,80 applies the same way to Pix Automático debits made after retries is unknown.
- One search summary cited a market average of R$ 0,20–0,50 per transaction for receivers, but the source couldn't be identified, so it is not used.

---

## 5. Onboarding: who is accepted (MEI, ME, LTDA, new CNPJ), whether a business account is needed, approval time, frequent rejection reasons

### Takeaway
- **Banks and cooperatives** need a PJ account at the institution, and some add a convênio or contract step: Sicredi (cooperative member plus a separate Pix Automático contract), BB (convênio), Bradesco (account manager), Itaú (API/CNAB clients).
- **Digital PJ accounts (Inter, Cora, C6)** take MEI, ME and LTDA with app-based approval in hours to 5 business days.
- **Gateways:** Woovi and AbacatePay published no acceptance criteria; both need Pix Automático switched on for the account.

### Cited Findings
- **Inter:**
  - Accepts "S/A de capital aberto ou fechado, EIRELLI, EPP, ME, MEI e LTDA"; for MEI you must already have an Inter personal account. — [Tecnoblog (undated)](https://tecnoblog.net/responde/como-abrir-uma-conta-pj-no-banco-inter-pessoa-juridica/); [Inter blog (undated)](https://blog.inter.co/abrir-conta-pj)
  - Response within up to 5 business days after documents and a selfie. — [same sources]
  - Pix Automático requires opening the free PJ account. — [Inter blog (2025)](https://blog.inter.co/pix-automatico-para-empresas/)
- **Cora:**
  - Serves "MEI, ME, EPP, LTDA e outras". Requirements: being a partner or legal representative, an active CNPJ, and a photo ID; opening is free. — [Cora Ajuda (undated)](https://www.cora.com.br/ajuda/sobre-a-cora/como-abrir-uma-conta-na-cora/)
  - Analysis takes a few hours to 2 business days. Rejection reasons: the person registering is not in the quadro societário, invalid documents, or an irregular CNPJ. — [Cora Ajuda, cadastro rejeitado (undated)](https://www.cora.com.br/ajuda/extrato-e-comprovantes/meu-cadastro-foi-rejeitado-e-agora/); [Cora blog, tempo de aprovação (undated)](https://www.cora.com.br/blog/tempo-de-aprovacao-conta-cora/)
- **C6:** C6 Empresas serves "EIRELLI, EI, ME, LTDA, S.A." plus condomínios, cooperativas and associações; MEI uses the separate C6 MEI account; no PF account is needed. — [C6 blog (undated)](https://www.c6bank.com.br/blog/tipos-de-empresa-para-conta-c6-bank)
- **Sicredi:** you must have Pix key(s) on a Sicredi account and start through your cooperative. Pix Automático needs its own contract. — [Sicredi guia técnico, 2026-01-13](https://www.sicredi.com.br/media/produtos/filer_public/2026/01/13/guia_tecnico_integracoes_apipix.pdf); [Sicredi contrato Pix Automático, 2026-02-18](https://www.sicredi.com.br/media/produtos/filer_public/2026/02/18/contrato_pix_automatico.pdf)
- **Banco do Brasil:** the company activates a convênio to manage receipts in BB Digital PJ. — [CNN Brasil, 2025 (pre-2026)](https://www.cnnbrasil.com.br/economia/macroeconomia/banco-do-brasil-amplia-pix-automatico-para-todos-os-clientes/) The boleto com Pix Automático needs BB's API de cobrança. — [IstoÉ Dinheiro, 2026-04-28](https://istoedinheiro.com.br/bb-lanca-boleto-com-pix-automatico-para-pagamentos-recorrentes)
- **Bradesco:** companies must contact their account manager to activate. — [Times Brasil, 2025 (pre-2026)](https://timesbrasil.com.br/empresas-e-negocios/bradesco-libera-pix-automatico-para-clientes-pessoa-fisica-e-pessoa-juridica/)
- **Itaú:** receivers only through API/CNAB. — [Itaú Empresas (undated)](https://www.itau.com.br/empresas/pix/pix-automatico)
- **Santander:** activation in the app or Internet Banking Empresas; API through the developer portal. — [Santander (undated)](https://www.santander.com.br/empresas/recebimentos/pix-automatico/)
- **Efí:** Pix Automático requires a Conta Digital Efí Empresas. — [Efí Dev (undated)](https://dev.efipay.com.br/en/docs/api-pix/pix-automatico/)
- **Woovi:** the feature must be enabled on the account before the API accepts `PIX_RECURRING`. — [Woovi Ajuda (undated)](https://ajuda.woovi.com/hc/duvidas-frequentes/articles/1793063295-campos-obrigatorios-para-criar-um-pix-automatico) Its legal entity is "Woovi Instituição de Pagamento LTDA". — [Woovi (undated)](https://woovi.com/en/articles/multicontas-woovi-a-solucao-definitiva-para-simplificar-e-otimizar-as-transacoes-financeiras-das-suas-empresas) No official page on accepted company types, required documents or review times was found.
- **AbacatePay:** Pix Automático must be enabled in the dashboard; cards are "sob consulta". — [AbacatePay changelog (undated)](https://docs.abacatepay.com/pages/changelog) No page on account approval criteria was found.
- **General (not provider-specific):**
  - Typical documents: CNPJ, partners' CPF, contrato social, ID, proof of address, selfie. Refusals usually come from a CNPJ that is inapto or suspenso. Timelines run from minutes to about 3 business days, up to 10 with pending items. — [InfinitePay blog (undated)](https://www.infinitepay.io/blog/abrir-conta-mei)
  - For comparison, Asaas reviews accounts within 48 hours after documents are sent. — [Asaas docs (undated)](https://docs.asaas.com/docs/aprova%C3%A7%C3%A3o-de-contas)

### Inferences
- **Where approval is most predictable:** at an institution where the business already has, or can quickly open, a PJ current account (Inter, C6, Sicredi or Sicoob if it is already a member, or its existing big bank). The receiving account and the Pix Automático contract then sit with an institution that already passed KYC on the company.
- **Gateways:** Woovi and AbacatePay run their own KYC with unpublished criteria. After the Asaas refusal, it seems prudent to apply to one gateway and one bank in parallel.
- **Big banks:** the relationship-manager and convênio steps (Bradesco, BB, Itaú) add lead time and likely negotiated fees, and they suit larger receivers better than a 350-customer club.

### Gaps
- Woovi's and AbacatePay's accepted company types (MEI/ME/LTDA, new CNPJ), required documents, review times and common rejection reasons were not found.
- Celcoin's and Transfeera's minimum volumes or contract requirements for small businesses were not found; both present themselves as B2B infrastructure, but no source states minimums.
- Whether a newly opened CNPJ is accepted for Pix Automático by any provider was not found in any source.
- Account-opening details (MEI vs LTDA, times) are from undated pages and may have changed.
