// ag-foto: entrega a foto de um serviço para o site e o painel (<img src=".../functions/v1/ag-foto?s=<id>&v=<versão>">).
// A foto fica no banco (ag_servico_fotos, trancada); só esta função lê, com a chave de serviço (ag_foto_servico).
// Quando a foto muda, muda a versão (v) e o endereço: com a versão certa, o navegador guarda a foto por um ano.
// Testada no Node em testes/teste_ag_foto.mjs.

export type Rpc = (fn: string, args: Record<string, unknown>) => Promise<any>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VERSAO = /^[0-9a-f]{6,32}$/;
const TIPOS = new Set(["image/webp", "image/jpeg", "image/png"]);

// cabeçalhos de toda resposta: qualquer site pode mostrar a imagem, e o navegador não adivinha outro tipo
const BASE: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Cross-Origin-Resource-Policy": "cross-origin",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Referrer-Policy": "no-referrer",
};

export function deB64(txt: string): Uint8Array {
  const bin = atob(String(txt || "").replace(/[^A-Za-z0-9+/=]/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// confere o tipo pelos primeiros bytes (igual ao banco): WebP, JPEG ou PNG
export function tipoPelosBytes(b: Uint8Array): string | null {
  const ini = (bytes: number[], de = 0) => bytes.every((x, i) => b[de + i] === x);
  if (b.length >= 12 && ini([0x52, 0x49, 0x46, 0x46]) && ini([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (b.length >= 3 && ini([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (b.length >= 8 && ini([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  return null;
}

function resposta(status: number, cab: Record<string, string>, corpo: BodyInit | null = null): Response {
  return new Response(corpo, { status, headers: { ...BASE, ...cab } });
}

export function criarHandler(dep: { rpc: Rpc; log?: (x: unknown) => void }) {
  const log = dep.log || (() => {});
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") {
      return resposta(204, { "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS", "Access-Control-Max-Age": "86400" });
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      return resposta(405, { Allow: "GET, HEAD, OPTIONS", "Cache-Control": "no-store" });
    }
    const u = new URL(req.url);
    const s = (u.searchParams.get("s") || "").toLowerCase();
    const v = (u.searchParams.get("v") || "").toLowerCase();
    if (!UUID.test(s) || (v !== "" && !VERSAO.test(v))) return resposta(400, { "Cache-Control": "no-store" });

    let f: any;
    try {
      f = await dep.rpc("ag_foto_servico", { p_servico: s });
    } catch {
      log({ ag_foto: "erro no banco" });
      return resposta(502, { "Cache-Control": "no-store" });
    }
    if (!f || typeof f !== "object" || !TIPOS.has(f.mime) || typeof f.dados !== "string" || typeof f.versao !== "string") {
      return resposta(404, { "Cache-Control": "public, max-age=60" });
    }
    const bytes = deB64(f.dados);
    if (tipoPelosBytes(bytes) !== f.mime) {
      log({ ag_foto: "tipo não confere" });
      return resposta(404, { "Cache-Control": "no-store" });
    }
    const etag = '"' + f.versao + '"';
    const cab: Record<string, string> = {
      "Content-Type": f.mime,
      ETag: etag,
      // versão certa no endereço: guarda por um ano; sem versão ou versão velha: confere de novo em 5 minutos
      "Cache-Control": v === f.versao ? "public, max-age=31536000, immutable" : "public, max-age=300",
    };
    const inm = req.headers.get("if-none-match") || "";
    if (inm.split(",").map((x) => x.trim().replace(/^W\//, "")).includes(etag)) return resposta(304, cab);
    return resposta(200, cab, req.method === "HEAD" ? null : bytes);
  };
}
