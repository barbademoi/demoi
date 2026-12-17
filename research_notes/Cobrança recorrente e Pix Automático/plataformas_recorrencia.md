# Brazilian recurring-billing platforms (cobrança recorrente / assinaturas) for card + Pix / Pix Automático: state as of December 2026

_Notes compiled on 2026-12-17. Caveats for the report writer:_
- _The session's network refused direct page fetches for www.iugu.com, marketing.iugu.com, dev.efipay.com.br, www.pagbrasil.com and www.letsmoney.com.br, so I stopped fetching after those five failures. Almost every figure below comes from search-engine summaries of the cited pages, not from reading the full pages. A number that appears in only one summary should be treated as "to confirm" on the provider's live price page or contract._
- _The shared web-search budget ran out before I could check Vindi's hosted payment page and customer card-update flow._
- _Many prices come from 2026 comparison blogs, several written by competitors (AbacatePay, Chargefy, Nação Digital, Mind Consulting, Hackceleration). They are marked "third-party". Official provider pages seen through search are marked "official"._
- _Date tags: "(2026-10)" is the publication or data date. "(undated)" means no date was visible. "[pre-2026, possibly outdated]" marks anything older than 2026._
- _No business name, person, city or other private data was used in any query._

## 1. Recurring card billing through the API (plans, subscriptions, automatic monthly charge, retries/dunning, card update, cancellation, customer portal)

### Takeaway
iugu, Vindi, Efí and Galax Pay (Celcoin) all have plan/subscription engines that charge a stored card automatically every month through the API. Vindi documents the most dunning features ("retentativa inteligente", retry on another stored card, automatic update of expired cards). iugu mentions a "régua de retentativa", and Efí's model is plan → subscription → pay with a reusable card token. None of the sources I could reach confirmed a self-service customer portal (card update or cancellation) for any of the four.

### Cited Findings
#### iugu
- The API documentation index lists sections "Cartão de Crédito (não PCI)", "Cartão de Crédito (PCI)", "Assinatura" and "Criar Método de Pagamento (não PCI)": [dev.iugu.com reference index](https://dev.iugu.com/reference/criar-email) (undated live docs; seen only as a search result).
- Plans are created in the dashboard under "Recebimento > Faturamento Automático (Assinaturas) > Planos > Novo", and the same page shows calls to `api.iugu.com/v1/invoices`: [iugu SaaS page](https://www.iugu.com/iugu-saas) (undated).
- iugu says its platform configures "regras de cobrança, recorrência, juros, multas e notificações" automatically: [iugu.com](https://iugu.com) (undated).
- iugu's Pix Automático material describes a subscription cycle that creates plans, tracks authorizations, triggers scheduled charges, applies a "régua de retentativa", reconciles payments and passes cancellations back to the client: [iugu guia Pix Automático](https://marketing.iugu.com/guiapixautomatico) (undated; the page was blocked here, so the content comes from a search summary).

#### Vindi (LWSA / Locaweb group)
- "Vindi Recorrência" is the subscription product. One retry option "repete a cobrança a partir de outro cartão que já tenha sido cadastrado no sistema", and smart retry "usa inteligência de dados para identificar a melhor forma de repetir a cobrança": [NFE.io, Vindi: o que é e como funciona?](https://nfe.io/blog/assinatura/vindi-o-que-e/) (undated).
- A 2026 comparison says Vindi includes "retentativa inteligente" in all plans: [Chargefy, Asaas, iugu e Vindi para recorrência](https://chargefy.io/blog/asaas-iugu-vindi-recorrencia) (2026; third-party, competitor-written).
- Card tokenization, automatic update of expired cards ("atualização automática de cartões vencidos") and a card-validity check are listed as plan features: [Mobills, Como funciona a Vindi](https://www.mobills.com.br/blog/negocios/como-funciona-vindi/) (undated).
- Integration-platform triggers for Vindi include declined charges, approved invoices, created invoices and created subscriptions: [Pluga, Webhooks + Vindi Recorrência](https://pluga.co/en/apps/pluga-webhooks/integration/vindi/) (undated).

#### Efí Bank (ex-Gerencianet)
- In the legacy Gerencianet API, the subscription flow is: create a plan, create the subscription from it, then pay it. "interval" sets the period in months, "repeats" limits the number of charges, and "trial_days" (card only) sets a free trial. Card payment is a separate call (paySubscription with "credit_card"): [Gerencianet legacy docs, Create subscription](https://gerencianet.github.io/documentation/docs/Assinaturas/CriandoAssinatura) (undated legacy docs from before the Efí rebrand [pre-2026, possibly outdated]).
- The Efí card `payment_token` stands in for the payer's card. Efí's JavaScript library generates it in the front end, and it "can be configured for single use or recurrent reuse": [Efí dev docs, Cartão](https://dev.efipay.com.br/en/docs/api-cobrancas/cartao/) (undated live docs).
- Efí's boleto page describes "assinaturas" as recurring boleto issuance. Card subscriptions are covered in the API docs above: [Efí, Boletos](https://sejaefi.com.br/efi-pay/boletos#solucoes) (undated, official).
- A 2026 comparison says Efí offers recurring billing by card, boletos and carnês, plus Pix Automático: [Hackceleration, Gateway de pagamento recorrente em 2026](https://hackceleration.com/pt/labs/funcionalidades/gateway-de-pagamento-recorrente) (2026; third-party).

#### Galax Pay (Celcoin; announced as "cel_cash" in 2023, current price page still says Galax Pay)
- The Celcoin developer reference has endpoints titled "Criar Assinatura (ou Contrato) Manual" and "Criar Assinatura (ou Contrato) com Plano pré-definido": [Celcoin developers, manual](https://developers.celcoin.com.br/reference/criar-assinatura-ou-contrato-manual); [Celcoin developers, plano pré-definido](https://developers.celcoin.com.br/reference/criar-assinatura-ou-contrato-com-plano-pr%C3%A9-definido) (undated; I saw only the titles, in search results).
- The price page is titled "Pagamento recorrente, cobrança recorrente por cartão de crédito" and advertises no monthly fee and activation within 48h: [Galax Pay Preços](https://galaxpay.celcoin.com.br/precos/) (undated, official; a 2026 guide warns that old Galax Pay material may not reflect the current product, see [Nação Digital](https://nacao.digital/blog/sistema-de-cobranca/), 2026).
- Celcoin announced that Galax Pay would be renamed "cel_cash" from 13/12/2023, with accounts migrated automatically: [Celcoin help center](https://ajuda-celpayments.celcoin.com.br/post/215) (2023 [pre-2026, possibly outdated]).

#### Other platforms
- PagBrasil: its PagStream® platform handles consent collection, scheduled billing and smart retries. Merchants set the recurrence frequency, free trial and promotional renewal values: [PagBrasil blog, Pix Automático e PagStream](https://www.pagbrasil.com/blog/pix/automatic-pix-and-pagstream-for-subscription-and-recurring-payments/) (undated, around 2025).
- Barte: offers one-off, installment and recurring charges by Pix, boleto and card: [B2B Stack, Barte](https://www.b2bstack.com.br/empresa/barte) (undated, third-party directory).
- Superlógica Assinaturas: an ERP for software, SaaS and recurring businesses, with automatic charges and reconciliation by boleto and card: [B2B Stack, Superlógica Assinaturas](https://www.b2bstack.com.br/product/superlogica-assinaturas) (undated, third-party directory).
- PagHiper: no subscription or recurrence product found. Its known offer is boleto and Pix: [Nuvemshop help, PagHiper](https://atendimento.nuvemshop.com.br/pt_BR/12335-paghiper/como-instalar-o-paghiper-na-minha-nuvemshop) (undated).
- Woovi: Pix only. It has its own "Assinaturas / Cobrança Recorrente" product and also offers Pix Automático: [Woovi, Pix subscription](https://woovi.com/en/pix/pix-subscription) (undated, official).

#### Asaas (reference only; the account was rejected)
- For card subscriptions Asaas charges the card automatically on the due date. For boleto and Pix comum it generates the charge and the customer pays it: [Hackceleration](https://hackceleration.com/pt/labs/funcionalidades/gateway-de-pagamento-recorrente) (2026; third-party).
- If the card limit cannot be verified, the subscription becomes overdue with no new attempts, and the payer has to open the invoice and enter a valid card again: [Asaas blog, cobrança recorrente](https://blog.asaas.com/cobranca-recorrente-no-asaas) (undated; attribution among the listed Asaas pages is approximate).
- Asaas has an API endpoint that updates a subscription's card without charging it immediately: [Asaas docs](https://docs.asaas.com/reference/atualizar-cartao-de-credito-assinatura) (undated).

### Inferences
- With any of the four main candidates, the club's monthly card charges could run server-side from an edge function once a card token exists. They differ mainly on dunning depth (Vindi strongest on paper), monthly fee (only Vindi clearly charges one) and Pix Automático (see question 2).
- No source confirmed a hosted "atualizar cartão" page or customer portal for iugu, Efí or Galax Pay. The business should expect to build its own card-update page, which tokenizes the new card client-side (iugu JS or Efí JS) and calls the provider's change-payment-method endpoint. A provider's hosted invoice or payment page might cover this; ask in the sales call.

### Gaps
- Retry schedules (number of attempts and intervals) for iugu, Efí and Galax Pay were not found.
- A customer portal with self-service card update and cancellation was not confirmed for any of the four.
- Vindi's hosted checkout / payment page was not checked because the search budget ran out.

## 2. Pix: one-off Pix with webhook, Pix Automático (available? since when? via API?), boleto/bolepix fallback

### Takeaway
Pix Automático has existed since 16 June 2025. The Banco Central only lets legal-entity receivers with a CNPJ active for at least six months, and with no signs of fraud, collect through it, and that rule applies at every provider. Among the platforms researched, Pix Automático through the API is confirmed for Efí, iugu (journeys 3 and 4), PagBrasil (from launch day), Asaas (journeys 3 and 4) and Woovi. Vindi has announced it (date unclear, probably 2026). Galax Pay/Celcoin is unconfirmed. Only Efí publishes a Pix Automático fee: R$ 3,50 per settled payment.

### Cited Findings
#### Regulatory baseline (applies to every provider)
- Pix Automático debuted on 16 June 2025: [O Povo](https://www.opovo.com.br/noticias/economia/2025/06/16/pix-automatico-estreia-com-promessas-de-velocidade-e-seguranca-entenda.html) (2025-06-16 [pre-2026]); [Agência Sebrae](https://agenciasebrae.com.br/inovacao-e-tecnologia/pix-automatico-comeca-na-segunda-feira-16-pequenos-precisam-contratar-o-servico-junto-aos-bancos/) (2025-06 [pre-2026]). The launch was postponed before finally happening on 16 June 2025: [Dock](https://dock.tech/?p=22655) (undated).
- Resolução BCB nº 482 (published 5 June 2025) says Pix Automático may only be offered to legal-entity receivers with a CNPJ active for at least six months and no signs of fraud. PSPs must check the CNPJ registration date and the CPF status of partners and administrators. The name on the charge must be identical to the Receita Federal record: [Agência Brasil](https://agenciabrasil.ebc.com.br/economia/noticia/2025-06/bc-publica-regras-para-evitar-fraudes-por-empresas-no-pix-automatico) (2025-06 [pre-2026; I found no later change]); [Mobile Time](https://www.mobiletime.com.br/noticias/09/06/2025/pix-automatico-regras-bc/) (2025-06-09 [pre-2026]).
- Providers apply the rule. Asaas offers Pix Automático only to PJ accounts with a CNPJ active for at least six months, an approved account and no fraud indicators in DICT: [Asaas blog, Pix Automático](https://blog.asaas.com/release/pix-automatico/amp/) (undated, 2025/2026).
- The payer cannot be charged a fee ("É vedada a cobrança de tarifa do usuário pagador"). The receiving PSP may charge the receiver at its discretion: [BCB, FAQ participantes Pix Automático](https://cdn-www.bcb.gov.br/content/estabilidadefinanceira/pix/pix-automatico-FAQ-participantes.pdf) (undated, official).
- Bank benchmark: Santander publishes a ceiling of R$ 4,50 per event for companies, in its table valid from September 2026: [Design Master, Pix Automático para empresas](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/) (2026).
- "Assinatura com Pix" is not Pix Automático. At Asaas, a subscription with billingType = PIX "is not equivalent to Pix Automático": it is a monthly Pix charge the customer has to pay: [Asaas docs, Diferença entre Pix Automático e Assinaturas](https://docs.asaas.com/docs/diferen%C3%A7a-entre-pix-autom%C3%A1tico-e-assinaturas) (undated). The same distinction applies to every provider.
- Journeys: iugu says the Banco Central defines journeys 3 and 4 for this use: [iugu guia Pix Automático](https://marketing.iugu.com/guiapixautomatico) (undated). The Asaas API uses Jornada 3, in which consent is captured when the first charge is paid: [Asaas docs, Pix Automático](https://docs.asaas.com/docs/pix-automatico) (undated).

#### Efí
- Pix Automático requires a "Conta Digital Efí Empresas". The docs cover recurrences and webhook configuration: [Efí dev docs, Pix Automático](https://dev.efipay.com.br/en/docs/api-pix/pix-automatico/) (undated live docs).
- The official tariff page lists "Tarifa padrão para um Pix Automático liquidado: R$ 3,50". Regular Pix costs 1,19% of the amount received via API, and is free in the app up to 30 receipts a month: [Efí, Quais são as tarifas cobradas](https://sejaefi.com.br/central-de-ajuda/tarifas-e-prazos/tarifas-cobradas-pela-gerencianet) (undated live official page, seen via search 2026-12). The R$ 3,50 figure is also reported by [Albato](https://albato.com/br/blog/publications/cobranca-recorrente-pix-boleto) (November 2026 table) and [Mind Consulting](https://mindconsulting.com.br/2026/12/melhor-gateway-pagamento-pix-2026/) (2026-12).
- Boleto: the page is titled "Emissão de boleto bancário com Pix grátis". Issuing is free and the fee applies only to settled boletos. Money is released in 1 business day for barcode payments, or instantly when the boleto is paid by Pix: [Efí, Boletos](https://sejaefi.com.br/efi-pay/boletos#solucoes) (undated, official).
- Pix webhooks use mTLS and check Efí's origin IP: [Efí dev docs, Webhooks Pix](https://dev.efipay.com.br/en/docs/api-pix/webhooks/) (undated).

#### iugu
- There are two Pix Automático API models. In the first, the orchestration comes ready, so integration is lighter. In the second ("motor próprio"), the client controls the recurrence logic and triggers each charge, while iugu provides the rail (authorization and settlement). Journeys 3 and 4 are supported, and the first charge is required to activate the recurrence: [iugu guia Pix Automático](https://marketing.iugu.com/guiapixautomatico) (undated; content via search summary).
- iugu "afirma suportar Pix Automático", but there is no public fee table: [Albato](https://albato.com/br/blog/publications/cobranca-recorrente-pix-boleto) (2026-11; third-party).
- Regular Pix costs 0,99% on the "plano Essencial": [Quasa](https://quasa.io/pt/media/asaas-ou-iugu-tarifa-publicada-vence-ate-o-volume-pedir-proposta) (values checked 2026-10; third-party).

#### Vindi
- Vindi, the LWSA group's financial-services unit, "passa a oferecer o Pix Automático". It is integrated with clients' existing billing tools, so authorizations, payments and cancellations can be followed in one place: [LetsMoney](https://www.letsmoney.com.br/noticias/vindi-passa-oferecer-pix-automatico-cobrancas-recorrentes/) (publication date not visible; the image URL suggests June 2026, unconfirmed).
- Vindi API clients could already accept regular Pix, but Pix was not yet enabled for plugins such as Magento, Shopify and WooCommerce: [NFE.io, Pix Vindi](https://nfe.io/blog/financeiro/pix-vindi/) (undated, probably pre-2026).
- Regular Pix costs 0,95% (minimum R$ 1,60) and boleto R$ 2,99 per issue: [Nação Digital, Como escolher gateway](https://nacao.digital/blog/como-escolher-gateway-de-pagamento/) (2026; third-party).

#### Galax Pay / Celcoin
- Official price page: for PF / empresário individual, receiving by key or static QR is free, "QR dinâmico (Pix Cobrança)" costs R$ 1,50 and "boleto via Pix" R$ 2,99. For other company types, key/QR receipts cost R$ 1,50. Boleto costs R$ 1,99 per paid boleto, cleared in 1 business day: [Galax Pay Preços](https://galaxpay.celcoin.com.br/precos/) (undated, possibly old).
- I found no announcement that Galax Pay or cel_cash launched Pix Automático. In 2022, Celcoin's CEO named "Pix Recorrente" as one of Galax Pay's next focuses: [NeoFeed](https://neofeed.com.br/startups/apos-aporte-de-r-55-milhoes-celcoin-faz-1a-aquisicao-da-sua-historia/) (2022 [pre-2026, possibly outdated]). A 2026 article on gym software claims Galax Pay offers "Pix recorrente" via Pix Automático at 0,4–0,8%: [GestãoFitness](https://gestaofitness.net/academia/tecnologia/integracao-pagamento) (2026; low reliability, unverified).

#### PagBrasil
- Pix Automático is available via API, PagBrasil Checkout, Shopify, VTEX, payment links and PagStream: [PagBrasil, Automatic Pix](https://www.pagbrasil.com/payment-methods/automatic-pix/) (undated, official).
- Merchants on PagBrasil's API could be fully operational from launch day, 16 June 2025: [The Paypers](https://thepaypers.com/payments/news/pagbrasil-completes-the-integration-of-pix-automatico-on-its-platform) (2025-06 [pre-2026]).
- PagBrasil reports that Pix Automático transaction volume grew 182% from Q4 2025 to Q1 2026 (vendor figure): [PagBrasil case page](https://www.pagbrasil.com/lp/cases/automatic-pix/) (2026).
- PagBrasil's CEO says Pix Automático is cheaper for merchants than credit cards, without giving numbers: [Brazil Economy](https://brazileconomy.com.br/financas/2025/05/pix-automatico-deve-dominar-pagamentos-recorrentes-diz-ceo-da-pagbrasil/) (2025-05 [pre-2026]).
- PagBrasil already ran a recurring Pix service in 2021, before Pix Automático existed: [Mobile Time](https://www.mobiletime.com.br/noticias/01/06/2021/pagbrasil-lanca-servico-de-pagamento-recorrente-via-pix/) (2021-06-01 [pre-2026]).

#### Woovi
- Woovi offers Pix Automático, where the customer authorizes once in the bank app, alongside its own Subscriptions/Recurring Billing: [Woovi, Pix subscription](https://woovi.com/en/pix/pix-subscription) (undated). It charges 0,8% per paid transaction with no monthly fee, but does not say whether the 0,8% applies to Pix Automático: [Woovi, Pix para recorrência](https://woovi.com/en/articles/pix-para-recorrencia) (undated, official).

#### Asaas (reference)
- Asaas offers Pix Automático in journeys 3 and 4. Subscriptions created via API now offer Pix Automático to the payer without changes to the integration: [Asaas blog](https://blog.asaas.com/?p=279314) (undated); [Asaas docs, oferta automática](https://docs.asaas.com/docs/oferta-automática-de-pix-automático-em-assinaturas-via-api) (undated).
- A 2026 comparison says Asaas's Pix Automático "não possui custo adicional": [Hackceleration](https://hackceleration.com/pt/labs/funcionalidades/gateway-de-pagamento-recorrente) (2026; third-party, not verified with Asaas). The R$ 1,99 often quoted for Asaas is for regular Pix received, not Pix Automático: [Nação Digital, Pix Automático](https://nacao.digital/blog/pix-automatico/) (2026; third-party).

#### Others
- PagHiper: Pix costs R$ 0,99 per paid Pix and boleto R$ 2,39 per paid boleto on the Nuvemshop integration page, which says fees are set per merchant: [Nuvemshop help](https://atendimento.nuvemshop.com.br/pt_BR/12335-paghiper/como-instalar-o-paghiper-na-minha-nuvemshop) (undated). Another listing gives boleto at R$ 1,99 per paid boleto and Pix as "negotiated directly with PagHiper": [Adobe Commerce Marketplace](https://commercemarketplace.adobe.com/paghiper-module-magento2.html) (undated). No Pix Automático found.
- Barte, Superlógica, Zoop and Cobre Fácil: no Pix Automático information found (see Gaps).

### Inferences
- Check the six-month CNPJ rule first. If the CNPJ is younger than six months, no provider can switch on Pix Automático yet. Until then the club would need card plus a monthly Pix Cobrança (dynamic QR with webhook, plus a WhatsApp reminder).
- Efí's flat R$ 3,50 makes Pix Automático dearer than Efí's own regular Pix (1,19%) for any ticket below about R$ 294 (3,50 / 0,0119). On R$ 79,90–129,90 plans, R$ 3,50 is 4,4%–2,7% of the ticket, about the same as a card charge. Its value is automation and lower churn, not lower fees.
- Vindi's R$ 1,60 Pix minimum applies to every one of the club's tickets (0,95% of R$ 129,90 = R$ 1,23, which is below R$ 1,60).

### Gaps
- Pix Automático fees for iugu, Vindi, Asaas, PagBrasil and Woovi are not published or were not found.
- Galax Pay/Celcoin support for Pix Automático is unconfirmed.
- I did not find Vindi's exact Pix Automático launch date, nor whether it is available via API on every plan.
- Unverified leads from 2026 comparisons, which the search summary did not tie to a specific page: Efí's Pix Automático reportedly needs a "homologação separada"; "about 85% of banks supported Pix Automático in April 2026"; one guide says Pix Automático was "lançada em janeiro de 2026 (Resolução BC nº 422/2025)", which contradicts the June 2025 press coverage and is probably an error; another cites a 0,22–0,35% Pix Automático fee through PSPs.
- O Povo also said receivers must be registered in Open Finance as payment initiators. That looks like a misreading, since Agência Brasil and Mobile Time do not repeat it: [O Povo](https://www.opovo.com.br/noticias/economia/2025/06/16/pix-automatico-estreia-com-promessas-de-velocidade-e-seguranca-entenda.html) (2025-06-16 [pre-2026]).

## 3. Integration: REST API quality, webhooks (events, signature/authentication), sandbox, hosted checkout or tokenization, SDKs, documentation

### Takeaway
iugu and Efí both document card tokenization that keeps card data off the merchant's servers: iugu's "não PCI" card flow, and Efí's JS-generated `payment_token`, which can be reused for recurring charges. Vindi lists tokenization as a feature, but I could not confirm its client-side flow. Barte has a web SDK for secure card capture. Webhook models differ. Efí's billing notifications carry only a token that you use to fetch the details, and its Pix webhooks use mTLS. Vindi's API uses Basic auth with webhooks. Zoop sends an authorization string and stops after 3 failed deliveries.

### Cited Findings
#### iugu
- The docs separate "Cartão de Crédito (não PCI)" from "Cartão de Crédito (PCI)" and include "Criar Método de Pagamento (não PCI)": [dev.iugu.com](https://dev.iugu.com/reference/criar-email) (undated).
- iugu's official Java library shows a PaymentToken being created for CREDIT_CARD: [iugu-java on GitHub](https://github.com/iugu/iugu-java) (undated).
- iugu says no data it transmits contains card information, and cards are stored on a server with no human access: [iugu, Simplificando a API (PDF)](https://www.iugu.com/hubfs/Materiais%20ricos/Infogr%C3%A1ficos/Simplificando%20a%20API.pdf) (undated).
- A third-party Angular wrapper uses iugu's JS SDK: [ngx-iugu (npm)](https://www.npmjs.com/package/ngx-iugu) (undated).

#### Vindi
- Vindi describes a REST API combined with webhooks: [Vindi, "Todas as soluções financeiras em um só lugar" (PDF)](https://blog.vindi.com.br/wp-content/uploads/2024/11/Todas-as-solucoes-financeiras-em-um-so-lugar_-100_-sob-medida-para-o-seu-negocio-nov-2024.pdf) (2024-11 [pre-2026, possibly outdated]). One client's back office is "100% integrado via Webhook com a Vindi": [Case Qive (PDF)](https://blog.vindi.com.br/wp-content/uploads/2024/11/Case-Qive-Vindi.pdf) (2024-11 [pre-2026]).
- Base URL https://app.vindi.com.br/api/v1 with Basic authentication, and endpoints such as /invoices, /transactions and /charges: [LinkAPI, Vindi connector](https://developers.linkapi.solutions/docs/vindi) (undated, third-party).
- Community SDKs (not official) default to a sandbox base URL and have a webhook-secret setting: [vindi-rails](https://gemdocs.org/gems/vindi-rails/0.5.0/); [rvindi](https://github.com/wedsonlima/rvindi) (undated).
- The VTEX integration asks for a Vindi "Application Key" and "Application Token": [VTEX help, Vindi gateway](https://help.vtex.com/en/docs/tutorials/setting-up-vindi-gateway) (undated).
- Vindi's 2026 partner deck describes its payment API as built for scale: [Vindi partner presentation 2026 (PDF)](https://blog.vindi.com.br/wp-content/uploads/2026/04/Parceiros-Apresentacao-Institucional-Vindi-2026.pdf) (2026-04).

#### Efí
- The `payment_token` is generated in the front end with Efí's JS library and can be single-use or reusable: [Efí dev docs, Cartão](https://dev.efipay.com.br/en/docs/api-cobrancas/cartao/) (undated).
- Billing (API Cobranças) notifications are a POST carrying only a notification token, sent when a charge changes status. The system then queries Efí for the details: [Efí dev docs, Notificações](https://dev.efipay.com.br/en/docs/api-cobrancas/notificacoes/) (undated).
- Pix webhooks use mTLS plus a check on Efí's origin IP: [Efí dev docs, Webhooks Pix](https://dev.efipay.com.br/en/docs/api-pix/webhooks/). The payment webhooks (bill payment API) also use mTLS: [Efí dev docs, Pagamento de contas webhooks](https://dev.efipay.com.br/en/docs/api-pagamento-de-contas/webhooks/) (undated).

#### Galax Pay / Celcoin
- Legacy v1 docs: "API para Emissão de Boletos e Cobrança Recorrente por Cartão de Crédito": [docv1.galaxpay.com.br](https://docv1.galaxpay.com.br/) (undated, legacy). The subscription endpoints now appear under Celcoin's developer portal: [developers.celcoin.com.br](https://developers.celcoin.com.br/reference/criar-assinatura-ou-contrato-manual) (undated).

#### Barte
- Web SDK page "capturar dados do cartão com segurança": [Barte docs](https://docs.barte.com/sdks/sdk-web/capturar-dados-do-cartao-com-seguranca) (undated, official).

#### Zoop
- Webhooks are registered via the API, and Zoop returns an authorization string with each delivery. It stops after three failed attempts, keeps failed events for 45 days (available only through a replay API) and may send the same event more than once: [Hookdeck, Guide to Zoop webhooks](https://hookdeck.com/webhooks/platforms/guide-to-zoop-webhooks-features-and-best-practices) (undated, third-party).

#### PagBrasil
- Integration options: API, PagBrasil Checkout, Shopify, VTEX, payment links and PagStream: [PagBrasil, Automatic Pix](https://www.pagbrasil.com/payment-methods/automatic-pix/) (undated).

#### Asaas (reference)
- Pix Automático webhooks track the lifecycle of authorizations and recurring charges, and the docs recommend idempotent handling: [Asaas docs, Fluxos de Webhook do Pix Automático](https://docs.asaas.com/docs/fluxos-de-webhook) (undated). There is a card tokenization endpoint: [Asaas docs, Tokenização](https://docs.asaas.com/docs/tokenizacao-de-cartao-de-credito) (undated).

### Inferences
- Efí's "notification token, then fetch" model suits Deno edge functions: the webhook carries no sensitive data, and the function confirms authenticity by calling Efí back with its own credentials. Pix webhooks that require mTLS may be hard to receive on a serverless edge function. Ask Efí whether a non-mTLS option with IP/secret validation exists. I recall Efí docs offering one, but I did not verify it here.
- iugu and Efí both meet the "card data never touches our servers" requirement through client-side tokenization. General PCI DSS guidance, not researched here: a provider-hosted payment page or iframe usually qualifies for SAQ A, while a merchant page that loads the provider's JS to tokenize card fields is often classed as SAQ A-EP. Confirm with the chosen provider which SAQ its checkout or tokenization option allows.
- Vindi's Basic-auth API key must stay server-side (in edge function secrets). Card capture on the static site would need Vindi's public-key/tokenization flow or a hosted page, and neither was confirmed.

### Gaps
- I did not find the webhook signature/HMAC schemes for iugu and Vindi, nor official sandbox details for iugu and Vindi.
- Hosted checkout/payment pages (iugu invoice page, Efí "Link de pagamento", Vindi payment page) were not confirmed from sources.
- Official SDK lists (Node/Deno/TypeScript) were not confirmed for any platform.

## 4. Prices in 2026 (monthly fee, recurring card fee, Pix, Pix Automático, boleto, settlement/anticipation, per-subscription fees, minimums)

### Takeaway
Efí and Galax Pay are the simplest on price, with no monthly fee. Efí charges about 3,49% on card, 1,19% on Pix via API and R$ 3,50 per Pix Automático. Galax Pay charges 3,49% + R$ 0,69 on card, R$ 1,50 on Pix and R$ 1,99 per boleto. iugu's "Essencial" rates are competitive (card 3,34% + R$ 0,40, Pix 0,99%, boleto R$ 2,19), but its monthly fee is not public. Vindi adds a plan of about R$ 299/month to card fees from 2,75% + R$ 0,39 (30-day settlement). Asaas, for reference: card 2,99% + R$ 0,49, Pix/boleto R$ 1,99.

### Cited Findings
Summary table (details and sources in the bullets below):

| Platform | Monthly fee | Card (à vista / recurring) | Pix (one-off) | Pix Automático | Boleto | Card settlement |
|---|---|---|---|---|---|---|
| Asaas (reference) | none | 2,99% + R$ 0,49 (promo 1,99% + R$ 0,49 for 3 months) | R$ 1,99 (promo R$ 0,99 for 3 months) | no published fee; one comparison says "sem custo adicional" | R$ 1,99 | 32 days; Pix immediate |
| iugu (plano Essencial) | not published | 3,34% + R$ 0,40 processing | 0,99% | supported, no public fee | R$ 2,19 + R$ 0,40 processing | not found |
| Vindi | Essential R$ 299; Pro R$ 499; Premium/Corporate R$ 1.119; Enterprise sob consulta (an undated source differs, see below) | 2,75% (30 days) or 3,25% (14 days) + R$ 0,39 per approved transaction | 0,95% (min R$ 1,60) | offered; no public fee | R$ 2,99 per issue | 30 or 14 days, depending on rate |
| Efí Bank | none | 3,49% à vista; 3,99% 2–6x; 4,39% 7–12x (third-party) | 1,19% via API; free in app up to 30/month | R$ 3,50 per settled payment (official) | R$ 3,45 per paid boleto (third-party); issuing free | not found |
| Galax Pay (Celcoin) | none per price page | 3,49% + R$ 0,69 | R$ 1,50 (dynamic QR) | unconfirmed | R$ 1,99 per paid boleto; "boleto via Pix" R$ 2,99 | not found |
| PagHiper | not found | no card found | R$ 0,99 per paid Pix (Nuvemshop page) | not found | R$ 1,99–2,39 per paid boleto | n/a |
| Woovi | none | no card | 0,8% | offered; fee not stated | n/a | n/a |
| PagBrasil, Barte, Zoop, Superlógica, Cobre Fácil | not published | not found | not found | not found | not found | not found |

- Asaas: the price page lists Pix and boleto at R$ 1,99 (R$ 0,99 for 3 months) and card à vista at R$ 0,49 + 2,99%, marked as standard fees to be checked in the account: [Asaas, Preços e taxas](https://www.asaas.com:443/precos-e-taxas) (undated official page, via search summary). The 3-month promo (R$ 0,99 Pix/boleto; 1,99% + R$ 0,49 card) comes from [Quasa](https://quasa.io/pt/media/asaas-ou-iugu-tarifa-publicada-vence-ate-o-volume-pedir-proposta) (2026-10). Card is received 32 days after payment and Pix immediately: [Asaas, cobrança cartão](https://www.asaas.com/cobranca-cartao); [Asaas blog, taxas](https://blog.asaas.com/taxas-asaas/) (undated). An Asaas post advertises 100 free Pix a month, without saying whether that covers Pix Automático: [Asaas blog](https://blog.asaas.com/?p=279460) (undated).
- iugu: the commercial page showed, for "plano Essencial", 0,99% on Pix, R$ 2,19 per boleto, 3,34% per card transaction and R$ 0,40 processing per boleto or card, checked in October 2026: [Quasa](https://quasa.io/pt/media/asaas-ou-iugu-tarifa-publicada-vence-ate-o-volume-pedir-proposta) (2026-10; third-party). Other comparisons in the same search disagree: one says iugu sells monthly plans with fees "sob consulta", another gives card "a partir de 2,49%", and another mentions "Essencial + Split" at R$ 1,00 per subconta. See [Chargefy](https://chargefy.io/blog/asaas-iugu-vindi-recorrencia) and [Nuvemshop](https://www.nuvemshop.com.br/blog/gateway-de-pagamento/) (2026; the summary did not tie each claim to a specific page). The R$ 149/month, R$ 2,50 boleto and R$ 1,50 Pix figures seen online belong to a WHMCS module reseller, not to iugu: [Edvan.com.br](https://edvan.com.br/iugupix) (undated).
- Vindi: Essential R$ 299, Pro R$ 499, Premium/Corporate R$ 1.119 per month, Enterprise sob consulta. Card from 2,75% (30-day settlement) or 3,25% (14 days) + R$ 0,39 per approved transaction ("pode ser isenta", per Vindi). Pix 0,95% (min R$ 1,60), boleto R$ 2,99: [Nação Digital, Sistema de cobrança](https://nacao.digital/blog/sistema-de-cobranca/); [Nação Digital, Como escolher gateway](https://nacao.digital/blog/como-escolher-gateway-de-pagamento/) (2026; third-party). The official page exists, but the search cache showed an older version of it: [Vindi Preços](https://vindi.com.br/precos/). Conflicting undated source: a plan "a partir de R$ 199 por mês ou R$ 2.030 por ano" (name cut off), Pro from R$ 499/month or R$ 5.089/year "para empresas com faturamento mensal entre R$ 250 mil e R$ 850 mil", and Premium from R$ 1.399/month or R$ 14.269/year: [Mobills](https://www.mobills.com.br/blog/negocios/como-funciona-vindi/) (undated, possibly outdated).
- Efí: official tariff page: Pix Automático R$ 3,50 per settled payment, Pix via API 1,19%, Pix in the app free up to 30 receipts a month, boleto a fixed fee per paid boleto (amount not visible in the summary): [Efí tarifas](https://sejaefi.com.br/central-de-ajuda/tarifas-e-prazos/tarifas-cobradas-pela-gerencianet) (undated live page). Third-party 2026: no monthly fee, boleto R$ 3,45, card à vista 3,49%: [Hackceleration](https://hackceleration.com/pt/labs/funcionalidades/gateway-de-pagamento-recorrente) (2026). Card 3,99% (2–6x) and 4,39% (7–12x), with recurring subscription charges free beyond the card percentage: [Nação Digital](https://nacao.digital/blog/sistema-de-cobranca/) / [Albato](https://albato.com/br/blog/publications/cobranca-recorrente-pix-boleto) (2026; the summary did not tie this to one page).
- Galax Pay: card 3,49% + R$ 0,69 per transaction with no monthly fee and activation within 48h. Boleto R$ 1,99 per paid boleto, cleared in 1 business day. Pix: dynamic QR R$ 1,50, "boleto via Pix" R$ 2,99, key/static QR free for PF/EI and R$ 1,50 for other companies: [Galax Pay Preços](https://galaxpay.celcoin.com.br/precos/) (undated, possibly old). Galax Pay's blog says it charges PJ at most R$ 2,99 per Pix: [Galax Pay blog](https://www.galaxpay.com.br/post/por-que-bancos-e-fintechs-cobram-pelo-pix-pj-/525) (undated). A partner page promises at most 2,5% on recurring card charges à vista, probably an old or partner-specific deal: [MikWeb](https://www.mikweb.com.br/galaxpay/) (undated). A 2026 guide says the monthly fee is "não publicada": [Nação Digital](https://nacao.digital/blog/sistema-de-cobranca/) (2026).
- Market context: the Pix Automático fee is "negociada comercialmente" between the company and its bank and is generally lower than boleto or card costs: [Serasa Experian](https://www.serasaexperian.com.br/conteudos/pix-automatico/) (undated). Santander's ceiling is R$ 4,50 per event: [Design Master](https://www.designmaster.com.br/plugins/pix-automatico-para-empresas/) (2026).

### Inferences
Monthly cost estimate for 350 charges at an average of R$ 100 (about R$ 35.000/month), using the figures above. It excludes anticipation, chargebacks and taxes.
- **All by card:** Asaas 2,99% × 35.000 + 350 × 0,49 = 1.046,50 + 171,50 ≈ **R$ 1.218 (≈ 3,5%)**. Efí 3,49% × 35.000 ≈ **R$ 1.221,50 (≈ 3,5%)**, assuming no fixed per-transaction fee (not confirmed). iugu Essencial 1.169 + 140 = **R$ 1.309 (≈ 3,7%) plus the unknown monthly fee**. Vindi Essential with 30-day settlement: 962,50 + 136,50 + 299 ≈ **R$ 1.398 (≈ 4,0%)**, or about **R$ 1.573 (≈ 4,5%)** with 14-day settlement at 3,25%. Galax Pay 1.221,50 + 241,50 = **R$ 1.463 (≈ 4,2%)**.
- **Card fee per charge on the R$ 79,90 / R$ 129,90 plans:** Vindi R$ 2,59 / R$ 3,96 (plus about R$ 0,85 per subscriber of plan fee at 350 subscribers). Efí R$ 2,79 / R$ 4,53. Asaas R$ 2,88 / R$ 4,37. iugu R$ 3,07 / R$ 4,74. Galax Pay R$ 3,48 / R$ 5,22.
- **All by one-off Pix (Pix Cobrança):** Woovi 0,8% ≈ R$ 280. iugu 0,99% ≈ R$ 346,50 plus fee. Efí API 1,19% ≈ R$ 416,50. Galax Pay R$ 1,50 × 350 = R$ 525. Vindi R$ 1,60 × 350 = R$ 560 plus the R$ 299 plan. Asaas R$ 1,99 × 350 = R$ 696,50.
- **All by Pix Automático:** Efí R$ 3,50 × 350 = R$ 1.225, about the same as card. The other providers do not publish a price.
- At this volume the cheapest and dearest card setups differ by roughly R$ 175–355 a month. The larger cost drivers are likely failed-payment churn (dunning quality) and any fixed monthly plan fee.

### Gaps
- I could not read iugu's monthly fee or Vindi's current official table directly (pages blocked or cached).
- Card settlement times and antecipação fees for Efí, iugu and Galax Pay were not found.
- No per-subscription or per-customer fees were found for any platform, apart from iugu's R$ 1,00 per subconta for Split (not tied to a page).
- I could not confirm whether Efí charges a fixed per-transaction fee on card. One comparison cited Efí boleto at R$ 0,99 and card at 4,49% (not tied to a page; possibly promotional or older).

## 5. Onboarding (who is accepted, documents, approval time, rejection/block reasons) and Reclame Aqui reputation 2025–2026

### Takeaway
I could not confirm any provider's own onboarding criteria (MEI/ME/LTDA, new CNPJ, documents, approval time) from its pages; only generic market guidance turned up. On Reclame Aqui (Feb–Jul 2026), Vindi has RA1000 and 9,5/10 with 98,1% resolved. Galax Pay shows 8,7 and RA1000 in an undated third-party figure. Efí scores 7,6 with 282 complaints and a 7d18h average response, including account closures with retained balances. iugu has 2026 complaints about withdrawal blocks, but I found no overall score.

### Cited Findings
#### Platform-specific
- Efí: Pix Automático requires a Conta Digital Efí Empresas: [Efí dev docs](https://dev.efipay.com.br/en/docs/api-pix/pix-automatico/) (undated).
- Efí on Reclame Aqui: verified-company seal, average score 7,6, average response time 7 days 18 hours, 282 complaints evaluated in the period 01/02/2026–31/07/2026: [Reclame Aqui, Efí](https://www.reclameaqui.com.br/empresa/efi/) (2026). In a July 2026 complaint, the customer says their accounts were closed and the balance retained, with 30 days to withdraw it. Efí replied that it is a BCB-regulated payment institution following prevention and security rules: [Reclame Aqui complaint](https://www.reclameaqui.com.br/efi/cancelaram-minhas-contas-e-retiveram-meu-saldo-se-eu-nao-retirar-em-30-dias-vao-excluir-conta-com-saldo-e-tudo_FFlvY_s4VgzXOYNI/) (2026-07).
- Vindi on Reclame Aqui: RA1000 seal, average 9,5/10, 98,1% of complaints resolved, period 01/02/2026–31/07/2026. The top complaint category is "cobrança indevida" (49,7%): [Reclame Aqui, Vindi](https://www.reclameaqui.com.br/empresa/vindi/) (2026).
- Galax Pay on Reclame Aqui: 8,7/10, RA1000 seal, 99% of complaints answered, 94% solved, 71,6% would do business again: [iDinheiro](https://www.idinheiro.com.br/negocios/galax-pay/) (undated third-party; not confirmed on Reclame Aqui itself). The price page promises activation within 48h: [Galax Pay Preços](https://galaxpay.celcoin.com.br/precos/) (undated).
- iugu complaints in 2026:
  - Account blocked at withdrawal after the customer asked for a fee review; iugu's reply confirmed the block: [Reclame Aqui](https://www.reclameaqui.com.br/iugu/conta-bloqueada-para-saque-apos-solicitacao-de-revisao-de-tarifas_VNnBNAq1DsWPDB77/) (2026-06).
  - Daily and monthly withdrawal limits on an iugu account opened through an ERP, raised after the customer asked: [Reclame Aqui](https://www.reclameaqui.com.br/egs-sistemas/problemas-com-limites-de-saque-e-transferencia-na-conta-digital-iugu-vinculada-ao-erp-egs-sistemas_DGPsNCS8Zq68m_BK/) (2026-03).
  - Account closure: [Reclame Aqui](https://www.reclameaqui.com.br/iugu/encerramento-de-conta-corrente-iugu_gh1khSDchNejgdxg/) (2026-07).
- iugu company health:
  - First profit and +41% revenue in 2024: [Brazil Economy](https://brazileconomy.com.br/2025/04/com-lucro-inedito-e-receita-recorde-fintech-iugu-mira-lideranca-em-tecnologia-financeira/) (2025-04 [pre-2026]).
  - New CRO hired: [iugu press release](https://www.iugu.com/hubfs/Fevereiro_Press%20release_iugu%20-%20Chegada%20novas%20executivas.pdf) (2026-02).
  - New CFO & CSO announced: [iugu press release](https://www.iugu.com/hubfs/Abril_2026_Press%20release_Anuncio%20do%20novo%20CFO.pdf) (2026-04).
  - iugu has an onboarding document titled "Welcome Page – SMB – Varejo", which suggests it serves small retail merchants: [iugu PDF](https://www.iugu.com/hubfs/Welcome_Page_-_SMB_-_Varejo%20(1).pdf) (undated; only the title was seen).
- Vindi belongs to LWSA: [Vindi partner presentation 2026](https://blog.vindi.com.br/wp-content/uploads/2026/04/Parceiros-Apresentacao-Institucional-Vindi-2026.pdf) (2026-04). Celcoin bought Galax Pay in January 2022: [Startupi](https://startupi.com.br/2022/01/celcoin-adquire-startup-mineira-especializada-na-gestao-de-pagamentos-recorrentes/) (2022 [pre-2026]).

#### Generic market guidance (not provider-specific)
- Typical MEI account documents: active CNPJ, CCMEI, RG or CNH, CPF, recent proof of address, e-mail and phone. Common rejection reasons: unresolved fiscal pendencies at the Receita Federal, a suspended or inconsistent CNPJ, a "CNPJ recém-aberto", and illegible documents or a poor selfie. The selfie must be of the legal representative listed in the QSA. Approval takes from 5 minutes to 10 business days depending on the institution: [InfinitePay blog, Abrir conta MEI](https://www.infinitepay.io/blog/abrir-conta-mei); [InfinitePay blog, conta digital PJ](https://infinitepay.io/blog/qual-conta-digital-mais-facil-de-abrir-pj) (2026, a May 2026 guide per the summary; which of these two pages each point came from is uncertain).
- Cora: approval in up to 5 business days, and an irregular CNPJ at the Receita Federal blocks approval until it is fixed: [Cora help](https://www.cora.com.br/ajuda/extrato-e-comprovantes/meu-cadastro-foi-rejeitado-e-agora/) (undated).

### Inferences
- Vindi's "cobrança indevida" share probably comes from end customers of Vindi's merchants complaining about charges, which is typical for a billing processor, rather than from merchants complaining about Vindi.
- The Asaas rejection: if possible, the business should ask Asaas for the reason. If it is CNPJ-related (age, irregularity, CNAE, QSA mismatch), the same problem can come back at Efí, iugu, Vindi and Galax Pay, which all run KYC as regulated institutions or through partners. Applying to two providers in parallel lowers the timeline risk.
- Efí's 7,6 score and its complaints about account closures with retained balances are the main reputational caveat on an otherwise strong cost and API fit. Vindi has the best reputation of the group.

### Gaps
- Provider-specific acceptance rules (MEI vs LTDA, new CNPJ), document lists, approval times and rejection reasons were not found for iugu, Vindi, Efí, Galax Pay, PagBrasil or Barte.
- iugu's overall Reclame Aqui score was not found. Reputation for PagBrasil, Barte, Woovi and PagHiper was not researched (search budget).
- The Galax Pay Reclame Aqui figures were not confirmed on Reclame Aqui itself, and their date is unknown.

## 6. Fit for a small business with ~350 monthly subscribers

### Takeaway
Best fits for about 350 monthly subscribers:
- **Efí:** no monthly fee, a published Pix Automático price and an API with a reusable card token; weaker reputation.
- **iugu:** strong API and Pix Automático with two integration models; monthly fee unknown, and some 2026 complaints about blocked withdrawals.
- **Vindi:** the most mature subscription and dunning features and the best reputation, but a plan of about R$ 299+/month.
- **Galax Pay/Celcoin:** built for subscriptions and no monthly fee, but Pix Automático unconfirmed.

PagBrasil, Barte and Zoop look aimed at larger e-commerce, B2B or platforms. PagHiper and Woovi are Pix/boleto-only complements.

### Cited Findings
- Vindi's Pro plan targets companies with monthly revenue of R$ 250 mil–850 mil: [Mobills](https://www.mobills.com.br/blog/negocios/como-funciona-vindi/) (undated, possibly outdated).
- Barte is described as a "fintech de meios de pagamento para grandes empresas". It moved R$ 1,5 bi in 2023, went from 2 mil to 5 mil clients in three months, and serves clients such as Monte Carlo, Housi, Mash and Sallve: [Forbes Brasil](https://forbes.com.br/forbes-collab/2025/03/barte-fintech-de-meios-de-pagamento-para-grandes-empresas-e-um-dos-cases-de-crescimentos-mais-acelerado-dos-ultimos-anos/) (2025-03 [pre-2026, possibly outdated]). It is a B2B platform combining payments with access to capital, founded in November 2021: [Finsiders](https://finsidersbrasil.com.br/2023/03/06/barte-capta-r-16-milhoes-para-escalar-plataforma-de-pagamentos-b2b/) (2023-03 [pre-2026]). It also raised R$ 65 mi aimed at SMEs' cash flow: [Startups.com.br](https://startups.com.br/noticias/barte-levanta-r-65-mi-para-ajudar-pmes-com-gestao-e-fluxo-de-caixa/) (date not visible).
- PagBrasil sells through its API, Shopify, VTEX and payment links, with no public pricing; it points merchants to its sales team: [PagBrasil, Automatic Pix](https://www.pagbrasil.com/payment-methods/automatic-pix/) (undated).
- Zoop's 2026-era messaging is about embedded "pagamentos invisíveis" for businesses. I found no direct small-merchant offer: [Startups.com.br](https://startups.com.br/negocios/fintech/zoop-no-web-summit-pagamentos-invisiveis-impacto-real-nos-negocios/) (date not visible).
- Galax Pay: no monthly fee, activation within 48h: [Galax Pay Preços](https://galaxpay.celcoin.com.br/precos/) (undated). Efí: no monthly fee: [Hackceleration](https://hackceleration.com/pt/labs/funcionalidades/gateway-de-pagamento-recorrente) (2026).
- Superlógica Assinaturas targets software, SaaS and recurring-revenue companies: [B2B Stack](https://www.b2bstack.com.br/product/superlogica-assinaturas) (undated).

### Inferences
- Suggested order for this profile (card plus Pix/Pix Automático via API, about 350 subscribers, small technical team):
  1. **Efí.** Lowest fixed cost, public prices, Pix Automático live with a price, and reusable card tokens. Build effort is moderate (notification-token model; mTLS on Pix webhooks). The risk is reputational (7,6 score, account-closure complaints).
  2. **iugu.** The best "own engine" Pix Automático option and a non-PCI card flow. It needs a quote for the monthly fee and a careful reading of the 2026 complaints about blocked withdrawals.
  3. **Vindi.** The best dunning and reputation. The roughly R$ 300/month extra (about 0,85% of revenue) can pay for itself if smart retries cut involuntary churn. Confirm that Pix Automático works via API on the Essential plan.
  4. **Galax Pay/Celcoin.** Cheap and built for subscriptions, but Pix Automático support and the current branding/docs (Galax Pay vs cel_cash vs Celcoin developers) need confirming.
- Hybrid option: card subscriptions on one provider plus Woovi for Pix (0,8%, offers Pix Automático). This gives the lowest Pix cost, at the price of two integrations and two reconciliations.
- PagBrasil, Barte and Zoop probably need a sales contact or contract and are not a good first try at this size. Superlógica is an ERP-style product with no public price. Cobre Fácil could not be assessed because no information was found. PagHiper has no card subscriptions, so it could only complement another provider for boleto/Pix.

### Gaps
- Minimum volumes or contract requirements for PagBrasil, Barte, Zoop and Superlógica were not found.
- Cobre Fácil: no information found at all.
- AbacatePay appeared in 2026 comparisons as offering "Assinaturas + Pix Automático", but the claim was not tied to a page and comes from vendor-written content: [AbacatePay blog, Melhores APIs de pagamento](https://www.abacatepay.com/blog/melhores-apis-de-pagamento-brasil) (2026). Worth a follow-up check.
- General gateways (Pagar.me, Mercado Pago, Stripe, PagBank, Cielo) were outside this scope and not researched here.
