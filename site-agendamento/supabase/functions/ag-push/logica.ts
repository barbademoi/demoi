// ag-push: manda as notificações do painel para o celular (Web Push, RFC 8030/8291/8292).
// Tudo com WebCrypto (funciona igual no Deno e no Node 22): cifra o aviso com as chaves de cada aparelho
// (o serviço de push do Google/Apple/Mozilla não consegue ler) e assina com a chave VAPID da barbearia.
// Testada no Node em testes/teste_ag_push.mjs.

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<any>;
export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

const te = new TextEncoder();

// ---------------------------------------------------------------- base64url
export function b64u(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function deB64u(txt: string): Uint8Array {
  const t = String(txt || "").replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "===".slice((t.length + 3) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function juntar(...partes: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.length; }
  return out;
}

// só os serviços de push dos navegadores (o banco confere o mesmo ao gravar o aparelho)
const ENDPOINT_OK =
  /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[!-~]*$/;
export function endpointOk(ep: unknown): boolean {
  return typeof ep === "string" && ep.length >= 30 && ep.length <= 1000 && ENDPOINT_OK.test(ep);
}

// ---------------------------------------------------------------- chaves VAPID (da barbearia)
export async function gerarChavesVapid(): Promise<{ publica: string; privada: JsonWebKey }> {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const jwk = await crypto.subtle.exportKey("jwk", par.privateKey);
  return { publica: b64u(pub), privada: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d } };
}

// Authorization: vapid t=<JWT ES256>, k=<chave pública>
export async function cabecalhoVapid(endpoint: string, publica: string, privada: JsonWebKey, assunto: string,
                                     agoraSeg = Math.floor(Date.now() / 1000)): Promise<string> {
  const chave = await crypto.subtle.importKey("jwk", { ...privada, kty: "EC", crv: "P-256", ext: true },
    { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const cab = b64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const corpo = b64u(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: agoraSeg + 12 * 3600, sub: assunto })));
  const assinatura = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, chave, te.encode(cab + "." + corpo)));
  return "vapid t=" + cab + "." + corpo + "." + b64u(assinatura) + ", k=" + publica;
}

// ---------------------------------------------------------------- cifra (RFC 8291, aes128gcm)
async function hkdf(sal: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: sal, info }, k, bytes * 8));
}

export async function cifrar(texto: string, p256dh: string, auth: string): Promise<Uint8Array> {
  const uaPub = deB64u(p256dh);
  const segredo = deB64u(auth);
  if (uaPub.length !== 65 || uaPub[0] !== 4 || segredo.length !== 16) throw new Error("chaves do aparelho");
  const chaveUa = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const efemera = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", efemera.publicKey));
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: chaveUa }, efemera.privateKey, 256));
  const ikm = await hkdf(segredo, ecdh, juntar(te.encode("WebPush: info\0"), uaPub, asPub), 32);
  const sal = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(sal, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(sal, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const chaveAes = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const claro = juntar(te.encode(texto), new Uint8Array([2]));   // 0x02 = último (e único) pedaço
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, chaveAes, claro));
  const rs = new Uint8Array([0, 0, 16, 0]);                       // 4096
  return juntar(sal, rs, new Uint8Array([65]), asPub, cifrado);
}

// o que vai dentro (o painel lê no service worker): título, texto, link, etiqueta e o aviso
export function conteudo(item: any): string {
  const corta = (s: unknown, n: number) => { const t = String(s ?? ""); return t.length > n ? t.slice(0, n - 1) + "…" : t; };
  return JSON.stringify({
    t: corta(item.titulo || "Demôi", 120), b: corta(item.texto, 600), u: String(item.url || "/").slice(0, 300),
    g: String(item.tag || "").slice(0, 64), i: item.aviso ?? null,
  });
}

// ---------------------------------------------------------------- envio de um aviso
export async function enviarUm(item: any, vapid: { publica: string; privada: JsonWebKey; assunto: string },
                               buscar: Buscar, timeoutMs = 10000): Promise<{ id: number; http: number | null; erro: string | null }> {
  const id = item.id;
  if (!endpointOk(item.endpoint)) return { id, http: 403, erro: "endereço de push não permitido" };
  let corpo: Uint8Array;
  try { corpo = await cifrar(conteudo(item), item.p256dh, item.auth); }
  catch { return { id, http: 400, erro: "chaves do aparelho inválidas" }; }
  const ttl = Math.max(0, Math.min(Number(item.ttl) || 21600, 2419200));
  const ctl = new AbortController();
  const relogio = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await buscar(item.endpoint, {
      method: "POST", signal: ctl.signal,
      headers: {
        "Content-Type": "application/octet-stream", "Content-Encoding": "aes128gcm",
        TTL: String(ttl), Urgency: item.urgencia === "normal" ? "normal" : "high",
        Authorization: await cabecalhoVapid(item.endpoint, vapid.publica, vapid.privada, vapid.assunto),
      },
      body: corpo,
    });
    let erro: string | null = null;
    if (!r.ok) { try { erro = (await r.text()).replace(/\s+/g, " ").slice(0, 200) || r.statusText || null; } catch { erro = r.statusText || null; } }
    else { try { await r.body?.cancel(); } catch { /* nada */ } }
    return { id, http: r.status, erro };
  } catch (e) {
    return { id, http: 0, erro: (e as Error)?.name === "AbortError" ? "tempo esgotado" : "sem conexão com o serviço de push" };
  } finally {
    clearTimeout(relogio);
  }
}

// ---------------------------------------------------------------- a função
export function criarHandler(dep: {
  rpc: Rpc; buscar?: Buscar; timeoutMs?: number; tempoMaxMs?: number; lote?: number; paralelo?: number;
  log?: (x: unknown) => void;
}) {
  const buscar = dep.buscar ?? ((u, i) => fetch(u, i));
  const log = dep.log ?? (() => {});
  const tempoMax = dep.tempoMaxMs ?? 20000, tamLote = dep.lote ?? 50, paralelo = Math.max(1, dep.paralelo ?? 10);
  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), {
    status, headers: { "Content-Type": "application/json" } });

  return async (req: Request): Promise<Response> => {
    if (req.method !== "POST") return json({ ok: false }, 405);
    const chave = req.headers.get("x-ag-push") || "";
    if (!/^[0-9a-f]{48}$/.test(chave)) return json({ ok: false }, 401);
    const inicio = Date.now();
    try {
      let v = await dep.rpc("ag_push_vapid", { p_chave: chave });
      if (!v?.ok) return json({ ok: false }, 401);
      if (!v.publica || !v.privada) {
        const novas = await gerarChavesVapid();
        v = await dep.rpc("ag_push_vapid_salvar", { p_chave: chave, p_publica: novas.publica, p_privada: novas.privada });
        if (!v?.ok || !v.publica || !v.privada) return json({ ok: false, motivo: "vapid" }, 500);
        log({ evento: "vapid_criada" });
      }
      const vapid = { publica: String(v.publica), privada: v.privada as JsonWebKey, assunto: String(v.assunto || "https://demoi-agendamento.vercel.app") };
      let enviados = 0, falhas = 0, voltas = 0;
      while (Date.now() - inicio < tempoMax && voltas < 20) {
        voltas++;
        const lote = await dep.rpc("ag_push_lote", { p_chave: chave, p_max: tamLote });
        const itens: any[] = Array.isArray(lote?.itens) ? lote.itens : [];
        if (!itens.length) break;
        const res: { id: number; http: number | null; erro: string | null }[] = [];
        for (let i = 0; i < itens.length; i += paralelo) {
          res.push(...await Promise.all(itens.slice(i, i + paralelo).map((it) => enviarUm(it, vapid, buscar, dep.timeoutMs))));
        }
        for (const r of res) (r.http && r.http >= 200 && r.http < 300) ? enviados++ : falhas++;
        await dep.rpc("ag_push_resultado", { p_chave: chave, p_res: res });
        if (itens.length < tamLote) break;
      }
      // depois, os avisos dos clientes (app do cliente: ag_app_lote / ag_app_resultado), no tempo que sobrar.
      // Fila separada: um erro aqui não atrapalha as notificações da equipe, que já saíram.
      const clientes = { enviados: 0, falhas: 0 };
      try {
        let voltasCli = 0;
        while (Date.now() - inicio < tempoMax && voltasCli < 20) {
          voltasCli++;
          const lote = await dep.rpc("ag_app_lote", { p_chave: chave, p_max: tamLote });
          const itens: any[] = lote?.ok && Array.isArray(lote?.itens) ? lote.itens : [];
          if (!itens.length) break;
          const res: { id: number; http: number | null; erro: string | null }[] = [];
          for (let i = 0; i < itens.length; i += paralelo) {
            res.push(...await Promise.all(itens.slice(i, i + paralelo).map((it) => enviarUm(it, vapid, buscar, dep.timeoutMs))));
          }
          for (const r of res) (r.http && r.http >= 200 && r.http < 300) ? clientes.enviados++ : clientes.falhas++;
          await dep.rpc("ag_app_resultado", { p_chave: chave, p_res: res });
          if (itens.length < tamLote) break;
        }
      } catch (e) {
        log({ evento: "erro_clientes", erro: String((e as Error)?.message || e).slice(0, 200) });
      }
      return json({ ok: true, enviados, falhas, clientes });
    } catch (e) {
      log({ evento: "erro", erro: String((e as Error)?.message || e).slice(0, 200) });
      return json({ ok: false }, 500);
    }
  };
}
