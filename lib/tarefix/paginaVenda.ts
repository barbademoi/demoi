import { LANCAMENTO, PRECO_DEPOIS, PRECO_LANCAMENTO } from '@/lib/tarefix/extrafixLancamento'
import { precoDaCompra } from '@/lib/tarefix/extrafixCompraRegras'
import { dadosDaCompra } from '@/lib/meta/eventos'

/**
 * EXTRAFIX · página de venda (/extrafix/comprar) e calculadora (/extra).
 * Os HTML publicados são servidos como vieram; aqui só:
 * - as constantes do topo do script passam a ler da config do lançamento;
 * - fotos e vídeos apontam para a pasta pública deles;
 * - o formulário da página de venda fica ligado à compra (checkout da
 *   InfinitePay; Pix e cartão de reserva).
 * Regras puras (testáveis): cada troca precisa achar o texto, senão avisa.
 */

type Troca = [RegExp | string, string, string]

function trocar(html: string, trocas: Troca[], faltou: string[]): string {
  let s = html
  for (const [de, para, nome] of trocas) {
    const achou = typeof de === 'string' ? s.includes(de) : s.search(de) !== -1
    if (!achou) faltou.push(nome)
    else s = typeof de === 'string' ? s.split(de).join(para) : s.replace(de, para)
  }
  return s
}

const js = (v: string) => JSON.stringify(v)

const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || '415652621143755'

/**
 * O Pixel da Meta nas páginas servidas em HTML (/extrafix/comprar e /extra),
 * que não passam pelo components/MetaPixel do resto do site: PageView e,
 * na página de venda, o ViewContent com o preço da hora.
 */
export function trechoPixel(conteudo?: Record<string, unknown>, pixelId: string = PIXEL_ID): string {
  const id = /^\d{5,20}$/.test(pixelId) ? pixelId : '415652621143755'
  const vista = conteudo ? `fbq('track','ViewContent',${JSON.stringify(conteudo).replace(/</g, '\\u003c')});` : ''
  return (
    '<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};' +
    "if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;" +
    "s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');" +
    `fbq('init','${id}');fbq('track','PageView');${vista}</script>`
  )
}

/**
 * Liga o formulário da página (window.enviarPedido, chamado depois que ela
 * confere os campos): "Ir pro pagamento" → checkout da InfinitePay com o
 * preço da hora (Pix ou cartão). Sem checkout: Pix daqui, "Já paguei" e
 * "Pagar no cartão" → compra pendente e aviso no celular do admin.
 */
export function scriptCompra(linkCartao: string, emailLogado: string = ''): string {
  return `
(function () {
  "use strict";
  var LINK_CARTAO = ${js(linkCartao)};
  var EMAIL_LOGADO = ${js(emailLogado).replace(/</g, '\\u003c')};
  var AGORA_TESTE = "";
  try { AGORA_TESTE = new URLSearchParams(location.search).get("agora") || ""; } catch (e) {}
  var $ = function (id) { return document.getElementById(id); };
  // logado em algum app (mesmo login): o e-mail já vem preenchido, e a compra cai na mesma conta
  try { var fe = $("f-email"); if (EMAIL_LOGADO && fe && !fe.value) fe.value = EMAIL_LOGADO; } catch (e) {}
  var el = function (tag, props, filhos) {
    var e = document.createElement(tag);
    Object.assign(e, props || {});
    (filhos || []).forEach(function (f) { e.appendChild(typeof f === "string" ? document.createTextNode(f) : f); });
    return e;
  };
  var post = function (url, corpo) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ agora: AGORA_TESTE }, corpo)) }).then(function (r) { return r.json(); });
  };
  var paraServidor = function (d, forma) {
    return { barbearia: d.barbearia, dono: d.dono, whatsapp: d.whatsapp, email: d.email, barbeiros: d.equipe, origem: d.origem, forma: forma, site: "" };
  };
  var BTN2 = "width:100%;background:none;border:0;cursor:pointer;font-family:inherit";

  function pronto(painel) {
    painel.replaceChildren(
      el("p", { style: "font:800 28px/1.1 var(--fd);color:var(--g);margin:0", textContent: "Pedido recebido!" }),
      el("p", { style: "color:var(--tx2);margin:0", textContent: "Assim que eu conferir o pagamento, o seu acesso chega no seu WhatsApp." })
    );
    painel.scrollIntoView({ block: "nearest" });
  }

  function mostrarPagamento(d, r) {
    var form = $("form");
    var velho = $("pagar"); if (velho) velho.remove();
    var painel = el("div", { id: "pagar", style: "display:grid;gap:14px" });
    var erro = el("p", { className: "err", hidden: true, style: "text-align:center" });
    var falha = function (t) { erro.textContent = t; erro.hidden = false; };
    var registrar = function (forma, botao, depois) {
      var t0 = botao.textContent;
      botao.disabled = true; botao.textContent = forma === "cartao" ? "Abrindo o cartão…" : "Registrando…"; erro.hidden = true;
      post("/extrafix/comprar/registrar", { dados: paraServidor(d, forma), precoVisto: r.valor })
        .then(function (g) {
          if (!g.ok) { botao.disabled = false; botao.textContent = t0; return falha(g.erro || "Não deu certo. Tenta de novo."); }
          depois();
        })
        .catch(function () { botao.disabled = false; botao.textContent = t0; falha("Sem conexão. Tenta de novo."); });
    };
    painel.appendChild(el("p", { style: "font:800 26px/1.15 var(--fd);letter-spacing:-.01em;margin:0", textContent: "Pague " + r.rotulo + " no Pix" }));
    if (r.copiaECola) {
      if (r.qr) painel.appendChild(el("div", { style: "background:#fff;border-radius:16px;padding:12px;width:fit-content;margin:0 auto" }, [el("img", { src: r.qr, alt: "QR Code do Pix de " + r.rotulo, width: 208, height: 208 })]));
      var area = el("textarea", { readOnly: true, value: r.copiaECola, rows: 3, style: "width:100%;border-radius:12px;border:1px solid #2E2E33;background:#0E0E10;color:#fff;font:500 12px/1.5 ui-monospace,monospace;padding:10px 12px;resize:none" });
      area.addEventListener("focus", function () { area.select(); });
      var copiar = el("button", { type: "button", className: "btn2", textContent: "Copiar o código do Pix", style: BTN2 });
      copiar.addEventListener("click", function () {
        var ok = function () { copiar.textContent = "Copiado ✓ Agora cole no app do banco"; };
        if (navigator.clipboard) navigator.clipboard.writeText(r.copiaECola).then(ok, function () { area.focus(); });
        else area.focus();
      });
      painel.appendChild(el("div", { className: "fld" }, [el("label", { textContent: "Pix copia e cola" }), area]));
      painel.appendChild(copiar);
      painel.appendChild(el("p", { className: "fine", style: "margin:0;text-align:center", textContent: "Confira no banco: " + (r.recebedor ? r.recebedor + " · " : "") + r.rotuloCentavos }));
      var paguei = el("button", { type: "button", className: "btn", textContent: "Já paguei" });
      paguei.addEventListener("click", function () { registrar("pix", paguei, function () { pronto(painel); }); });
      painel.appendChild(paguei);
    } else if (!LINK_CARTAO) {
      painel.appendChild(el("p", { style: "margin:0;color:var(--tx2)", textContent: "O Pix está indisponível agora. Me chama no WhatsApp (35) 99824-8211 que eu te mando." }));
    }
    if (LINK_CARTAO) {
      var cartao = el("button", { type: "button", className: r.copiaECola ? "btn2" : "btn", textContent: r.copiaECola ? "Prefiro pagar no cartão" : "Pagar " + r.rotulo + " no cartão", style: r.copiaECola ? BTN2 : "" });
      cartao.addEventListener("click", function () { registrar("cartao", cartao, function () { location.href = LINK_CARTAO; }); });
      painel.appendChild(cartao);
    }
    painel.appendChild(erro);
    var voltar = el("button", { type: "button", textContent: "Corrigir meus dados", style: "background:none;border:0;color:var(--tx2);text-decoration:underline;cursor:pointer;font:inherit;font-size:15px;padding:6px" });
    voltar.addEventListener("click", function () { painel.remove(); form.hidden = false; $("f-enviar").focus(); });
    painel.appendChild(voltar);
    form.hidden = true;
    form.parentNode.insertBefore(painel, form.nextSibling);
    painel.scrollIntoView({ block: "nearest" });
  }

  var T0 = "";
  // voltou do checkout pelo "voltar" do navegador: o botão volta ao normal
  window.addEventListener("pageshow", function (e) {
    var btn = $("f-enviar");
    if (e.persisted && btn && T0) { btn.disabled = false; btn.textContent = T0; }
  });

  window.enviarPedido = function (d) {
    var btn = $("f-enviar"), msg = $("f-msg");
    if (btn.disabled) return;
    var t0 = T0 = btn.textContent;
    var aviso = function (t) { msg.textContent = t; msg.style.color = "#ff8a82"; msg.hidden = false; };
    var solta = function () { btn.disabled = false; btn.textContent = t0; };
    btn.disabled = true; btn.textContent = "Abrindo o pagamento…"; msg.hidden = true;
    // 1º checkout da InfinitePay (Pix ou cartão); sem ele, o Pix daqui
    post("/extrafix/comprar/checkout", { dados: paraServidor(d, "pix") })
      .then(function (c) {
        if (c.ok && c.url) { location.href = c.url; return; }
        if (!c.semCheckout) { solta(); return aviso(c.erro || "Não deu certo. Tenta de novo."); }
        return post("/extrafix/comprar/pix", { dados: paraServidor(d, "pix") }).then(function (r) {
          solta();
          if (!r.ok) return aviso(r.erro || "Não deu certo. Tenta de novo.");
          mostrarPagamento(d, r);
        });
      })
      .catch(function () { solta(); aviso("Sem conexão. Tenta de novo."); });
  };
})();
`
}

/** A página de venda pronta para servir. */
export function montarPaginaVenda(html: string, linkCartao: string, emailLogado: string = '', agora: Date = new Date()): { html: string; faltou: string[] } {
  const faltou: string[] = []
  const pasta = '/extrafix/pagina/'
  const s = trocar(
    html,
    [
      [/(src|poster)="(?!https?:|\/|data:)([^"]+\.(?:mp4|jpg|jpeg|png|webp))"/g, `$1="${pasta}$2"`, 'fotos e vídeos'],
      [/ABERTURA: "[^"]*",/, `ABERTURA: ${js(LANCAMENTO.abertura)},`, 'ABERTURA'],
      [/LIMITE_AO_VIVO: "[^"]*",/, `LIMITE_AO_VIVO: ${js(LANCAMENTO.limiteAoVivo)},`, 'LIMITE_AO_VIVO'],
      [/FECHAMENTO: "[^"]*",/, `FECHAMENTO: ${js(LANCAMENTO.fechamento)},`, 'FECHAMENTO'],
      [/PRECO_LANCAMENTO: \d+,/, `PRECO_LANCAMENTO: ${LANCAMENTO.precoLancamentoCentavos / 100},`, 'PRECO_LANCAMENTO'],
      [/PRECO_DEPOIS: \d+,/, `PRECO_DEPOIS: ${LANCAMENTO.precoDepoisCentavos / 100},`, 'PRECO_DEPOIS'],
      [/LINK_GRUPO: "[^"]*",/, `LINK_GRUPO: ${js(LANCAMENTO.grupo)},`, 'LINK_GRUPO'],
      [/LINK_CHECKOUT: "[^"]*",[^\n]*/, `LINK_CHECKOUT: ${js(linkCartao)},`, 'LINK_CHECKOUT'],
      [/<link rel="icon" href="data:[^"]*">/, '<link rel="icon" href="/extrafix/icon.svg" type="image/svg+xml">\n<link rel="icon" href="/extrafix/favicon-32.png" sizes="32x32" type="image/png">\n<link rel="apple-touch-icon" href="/extrafix/apple-touch-icon.png">', 'ícone'],
      ['</head>', `${trechoPixel(dadosDaCompra({ valorCentavos: precoDaCompra(agora) ?? LANCAMENTO.precoDepoisCentavos, produto: 'Extrafix', conteudoId: 'extrafix' }))}\n</head>`, 'pixel'],
      ['</body>', `<script>${scriptCompra(linkCartao, emailLogado)}</script>\n</body>`, 'formulário'],
    ],
    faltou
  )
  return { html: s, faltou }
}

/** A calculadora pronta para servir (constantes da config, medição e ?agora=). */
export function montarCalculadora(html: string, supabase: { url: string; chave: string }): { html: string; faltou: string[] } {
  const faltou: string[] = []
  const s = trocar(
    html,
    [
      [/(src|poster)="extrafix-celular\./g, '$1="/extra/extrafix-celular.', 'vídeo'],
      [/const LINK_GRUPO = "[^"]*";/, `const LINK_GRUPO = ${js(LANCAMENTO.grupo)};`, 'LINK_GRUPO'],
      [/const LINK_PAGINA = "[^"]*";/, `const LINK_PAGINA = ${js(`${LANCAMENTO.pagina}?o=calculadora`)};`, 'LINK_PAGINA'],
      [/const ABERTURA = new Date\("[^"]*"\);/, `const ABERTURA = new Date(${js(LANCAMENTO.abertura)});`, 'ABERTURA'],
      [/const FECHAMENTO = new Date\("[^"]*"\);/, `const FECHAMENTO = new Date(${js(LANCAMENTO.fechamento)});`, 'FECHAMENTO'],
      [/const SUPABASE_URL = "[^"]*";/, `const SUPABASE_URL = ${js(supabase.url)};`, 'SUPABASE_URL'],
      [/const SUPABASE_KEY = "[^"]*";/, `const SUPABASE_KEY = ${js(supabase.chave)};`, 'SUPABASE_KEY'],
      // ?agora= simula a hora (só muda o botão; não mexe em preço nem compra)
      ['</head>', `${trechoPixel()}\n</head>`, 'pixel'],
      [/const agora = new Date\(\);/, 'let agora = new Date(); try { const q = new URLSearchParams(location.search).get("agora"); if (q && !isNaN(new Date(q))) agora = new Date(q); } catch (e) {}', '?agora='],
    ],
    faltou
  )
  return { html: s, faltou }
}
