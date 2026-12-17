// ag-pagamento: link de pagamento da InfinitePay (Pix e cartão) e conferência dos pagamentos.
// A lógica fica em logica.ts (testada no Node, em testes/teste_ag_pagamento.mjs).
//
// Publicada com verify_jwt = false: o site e a InfinitePay não mandam login do Supabase.
// Quem protege: o banco decide o valor e quem pode gerar cada link (ag_pag_preparar confere a senha do
// painel ou o acesso da equipe; no site, o telefone do cliente), e todo pagamento é conferido na
// InfinitePay (/payment_check) antes de valer.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { criarHandler } from "./logica.ts";

const URL_PROJETO = Deno.env.get("SUPABASE_URL")!;
const sb = createClient(URL_PROJETO, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error("banco");
  return data;
}

Deno.serve(criarHandler({ rpc, funcaoUrl: URL_PROJETO + "/functions/v1/ag-pagamento" }));
