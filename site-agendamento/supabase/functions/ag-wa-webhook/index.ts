// ag-wa-webhook: recebe os avisos da Z-API (resposta do cliente, mensagem
// entregue ou lida, celular conectou ou desconectou) e passa para o banco,
// na função ag_wa_receber, que confere a chave da barbearia e faz o resto.
//
// Endereço que vai no painel da Z-API (o painel do sistema mostra pronto):
//   https://<projeto>.supabase.co/functions/v1/ag-wa-webhook?b=<barbearia>&k=<chave>
//
// Publicada com verify_jwt = false (a Z-API não manda login do Supabase);
// quem protege é a chave k, que só o banco conhece. Não grava nem registra
// o conteúdo das mensagens.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHAVE = /^[0-9a-f]{32,128}$/i;
const LIMITE = 200_000; // bytes

const sb = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

function resposta(status: number, ok: boolean) {
  return new Response(JSON.stringify({ ok }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  // a Z-API pode testar o endereço antes de salvar
  if (req.method === "GET" || req.method === "HEAD") return resposta(200, true);
  if (req.method !== "POST") return resposta(405, false);

  const url = new URL(req.url);
  const b = url.searchParams.get("b") ?? "";
  const k = url.searchParams.get("k") ?? "";
  if (!UUID.test(b) || !CHAVE.test(k)) return resposta(401, false);

  if (Number(req.headers.get("content-length") ?? "0") > LIMITE) return resposta(413, false);
  let texto: string;
  try {
    texto = await req.text();
  } catch {
    return resposta(400, false);
  }
  if (texto.length > LIMITE) return resposta(413, false);
  let corpo: unknown;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return resposta(400, false);
  }

  const { data, error } = await sb.rpc("ag_wa_receber", {
    p_barbearia: b,
    p_chave: k,
    p_payload: corpo,
  });
  if (error) {
    // só o código do erro, nunca o conteúdo da mensagem
    console.error("ag_wa_receber falhou", error.code ?? "");
    return resposta(500, false);
  }
  if (!data || (data as { ok?: boolean }).ok !== true) return resposta(401, false);
  return resposta(200, true);
});
