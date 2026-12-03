import { LANCAMENTO, PRECO_DEPOIS, PRECO_LANCAMENTO } from '@/lib/tarefix/extrafixLancamento'

/**
 * EXTRAFIX · página de venda (/extrafix/comprar) e calculadora (/extra).
 * Os HTML publicados são servidos como vieram; aqui só:
 * - as constantes do topo do script passam a ler da config do lançamento;
 * - fotos e vídeos apontam para a pasta pública deles;
 * - o formulário da página de venda fica ligado à compra (Pix e cartão).
 * Regras puras (testáveis): cada troca precisa achar o texto, senão avisa.
 */

type Troca = [RegExp | string, string, string]

function trocar(html: string, trocas: Troca[], faltou: string[]): string {
  let s = html
  for (const [de, para, nome] of trocas) {
    const antes = s
    s = typeof de === 'string' ? s.split(de).join(para) : s.replace(de, para)
    if (s === antes) faltou.push(nome)
  }
  return s
}

const js = (v: string) => JSON.stringify(v)

/** Script que liga o formulário: "Gerar o Pix" → Pix com o preço da hora; "Já paguei" e cartão → compra pendente. */
export const SCRIPT_COMPRA = `
  // Compra (ligado ao servidor): Pix com o preço da hora; "Já paguei" e cartão salvam a compra pendente
  const qs = new URLSearchParams(location.search);
  const ORIGEM = qs.get("o") || "";
  const AGORA_TESTE = qs.get("agora") || "";
  const form = $("form"), msg = $("f-msg"), fbtn = $("f-btn"), cartao = $("cartao");
  const dados = (forma) => ({ barbearia: $("f-barb").value, dono: $("f-dono").value, whatsapp: $("f-zap").value, email: $("f-mail").value, barbeiros: $("f-qtd").value, origem: ORIGEM, forma: forma || "pix", site: "" });
  const post = (url, corpo) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ agora: AGORA_TESTE }, corpo)) }).then((r) => r.json());
  const el = (tag, props, filhos) => { const e = document.createElement(tag); Object.assign(e, props || {}); (filhos || []).forEach((f) => e.appendChild(typeof f === "string" ? document.createTextNode(f) : f)); return e; };
  const aviso = (t, erro) => { msg.hidden = false; msg.replaceChildren(el("span", { textContent: t, style: erro ? "color:#ffb4b4;font-weight:600" : "" })); };
  let precoVisto = null;
  const pronto = () => {
    form.replaceChildren(
      el("p", { style: "font:800 28px/1.1 'Inter Tight',Inter,sans-serif;color:var(--neon);margin:6px 0 0", textContent: "Pedido recebido!" }),
      el("p", { style: "color:var(--soft);margin:0", textContent: "Assim que eu conferir o pagamento, o seu acesso chega no WhatsApp." })
    );
  };
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const t0 = fbtn.textContent;
    fbtn.disabled = true; fbtn.textContent = "Gerando o Pix…";
    try {
      const r = await post("/extrafix/comprar/pix", { dados: dados("pix") });
      if (!r.ok) return aviso(r.erro || "Não deu certo. Tente de novo.", true);
      precoVisto = r.valor;
      msg.hidden = false;
      const filhos = [];
      if (r.copiaECola) {
        if (r.qr) filhos.push(el("div", { style: "background:#fff;border-radius:16px;padding:12px;width:fit-content;margin:4px auto" }, [el("img", { src: r.qr, alt: "QR Code do Pix de " + r.rotulo, width: 208, height: 208 })]));
        const area = el("textarea", { readOnly: true, value: r.copiaECola, rows: 3, style: "width:100%;border-radius:14px;border:1px solid var(--line);background:#0f0f11;color:var(--ink);font:500 12px/1.5 ui-monospace,monospace;padding:10px 12px;resize:none" });
        area.addEventListener("focus", () => area.select());
        const copiar = el("button", { type: "button", className: "btn2", textContent: "Copiar o código do Pix", style: "width:100%;background:none;cursor:pointer" });
        copiar.addEventListener("click", async () => { try { await navigator.clipboard.writeText(r.copiaECola); copiar.textContent = "Copiado ✓ Agora cole no app do banco"; } catch (e) { area.focus(); } });
        filhos.push(el("label", { textContent: "Pix copia e cola" }, [area]), copiar, el("p", { className: "fine", style: "margin:0", textContent: "Confira no banco: " + (r.recebedor ? r.recebedor + " · " : "") + r.rotuloCentavos }));
      } else {
        filhos.push(el("p", { style: "margin:0;color:var(--soft)", textContent: "O Pix está indisponível agora. Me chama no WhatsApp (35) 99824-8211 que eu te mando." }));
      }
      const paguei = el("button", { type: "button", className: "btn", textContent: "Já paguei", style: "margin-top:4px" });
      paguei.addEventListener("click", async () => {
        paguei.disabled = true; paguei.textContent = "Registrando…";
        try {
          const g = await post("/extrafix/comprar/registrar", { dados: dados("pix"), precoVisto });
          if (!g.ok) { paguei.disabled = false; paguei.textContent = "Já paguei"; return aviso(g.erro || "Não deu certo. Tente de novo.", true); }
          pronto();
        } catch (e) { paguei.disabled = false; paguei.textContent = "Já paguei"; aviso("Sem conexão. Tente de novo.", true); }
      });
      if (r.copiaECola) filhos.push(paguei);
      msg.replaceChildren(...filhos);
      msg.style.display = "grid"; msg.style.gap = "10px";
      fbtn.hidden = true;
    } catch (e) { aviso("Sem conexão. Tente de novo.", true); }
    finally { fbtn.disabled = false; fbtn.textContent = t0; }
  });
  cartao.addEventListener("click", async (ev) => {
    if (!cartao.getAttribute("href")) return;
    ev.preventDefault();
    if (!form.reportValidity()) return;
    const t0 = cartao.textContent, destino = cartao.getAttribute("href");
    cartao.textContent = "Abrindo o pagamento no cartão…";
    try {
      const g = await post("/extrafix/comprar/registrar", { dados: dados("cartao"), precoVisto });
      if (!g.ok) { cartao.textContent = t0; return aviso(g.erro || "Não deu certo. Tente de novo.", true); }
      location.href = destino;
    } catch (e) { cartao.textContent = t0; aviso("Sem conexão. Tente de novo.", true); }
  });
`

/** A página de venda pronta para servir. */
export function montarPaginaVenda(html: string, linkCartao: string): { html: string; faltou: string[] } {
  const faltou: string[] = []
  const pasta = '/extrafix/pagina/'
  const s = trocar(
    html,
    [
      [/(src|poster)="(?!https?:|\/|data:)([^"]+\.(?:mp4|jpg|jpeg|png|webp))"/g, `$1="${pasta}$2"`, 'fotos e vídeos'],
      [/const GRUPO = "[^"]*";/, `const GRUPO = ${js(LANCAMENTO.grupo)};`, 'GRUPO'],
      [/const LINK_CARTAO = "[^"]*";/, `const LINK_CARTAO = ${js(linkCartao)};`, 'LINK_CARTAO'],
      [/const ABERTURA = new Date\("[^"]*"\);/, `const ABERTURA = new Date(${js(LANCAMENTO.abertura)});`, 'ABERTURA'],
      [/const FECHAMENTO = new Date\("[^"]*"\);/, `const FECHAMENTO = new Date(${js(LANCAMENTO.fechamento)});`, 'FECHAMENTO'],
      [/const AOVIVO = new Date\("[^"]*"\);/, `const AOVIVO = new Date(${js(LANCAMENTO.limiteAoVivo)});`, 'AOVIVO'],
      [/const preco = depois \? "[^"]*" : "[^"]*";/, `const preco = depois ? ${js(PRECO_DEPOIS)} : ${js(PRECO_LANCAMENTO)};`, 'preços (texto)'],
      [/const PRECO_EXTRAFIX = agora >= FECHAMENTO \? \d+ : \d+;/, `const PRECO_EXTRAFIX = agora >= FECHAMENTO ? ${LANCAMENTO.precoDepoisCentavos / 100} : ${LANCAMENTO.precoLancamentoCentavos / 100};`, 'preços (número)'],
      [/\$\("form"\)\.addEventListener\("submit", ev => \{ ev\.preventDefault\(\); \$\("f-msg"\)\.hidden = false; \}\);/, SCRIPT_COMPRA.replace(/\$/g, '$$$$'), 'formulário'],
      ['</head>', '<link rel="icon" href="/extrafix/icon.svg" type="image/svg+xml">\n<link rel="icon" href="/extrafix/favicon-32.png" sizes="32x32" type="image/png">\n<link rel="apple-touch-icon" href="/extrafix/apple-touch-icon.png">\n</head>', 'ícone'],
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
      [/const agora = new Date\(\);/, 'let agora = new Date(); try { const q = new URLSearchParams(location.search).get("agora"); if (q && !isNaN(new Date(q))) agora = new Date(q); } catch (e) {}', '?agora='],
    ],
    faltou
  )
  return { html: s, faltou }
}
