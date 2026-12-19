// ag-push: manda as notificações do painel para o celular do dono e da equipe (Web Push)
// e, depois, os avisos do app do cliente (ag_app_lote / ag_app_resultado, migração 034).
// A lógica fica em logica.ts (testada no Node, em testes/teste_ag_push.mjs).
//
// Publicada com verify_jwt = false: quem chama é o próprio banco (pg_net), com o cabeçalho x-ag-push.
// Quem protege: sem a chave certa (guardada só no banco, em ag_push_sistema), o banco não entrega nada
// (ag_push_vapid / ag_push_lote / ag_push_resultado / ag_app_lote / ag_app_resultado conferem a chave). A chave privada VAPID é criada
// aqui na primeira vez e fica só no banco; nada é escrito no log além de contagens.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { criarHandler } from "./logica.ts";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

async function rpc(fn: string, args: Record<string, unknown>) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error("banco");
  return data;
}

Deno.serve(criarHandler({ rpc, log: (x) => console.log(JSON.stringify(x)) }));
