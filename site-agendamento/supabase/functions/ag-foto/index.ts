// ag-foto: entrega a foto de cada serviço (site e painel). A lógica fica em logica.ts
// (testada no Node, em testes/teste_ag_foto.mjs).
//
// Publicada com verify_jwt = false: quem pede é a tag <img> do site e do painel, sem cabeçalho de login.
// Só lê: devolve a foto de um serviço pelo id e nada mais (a foto é pública, aparece no site).
// Nada é escrito no log além de avisos curtos sem dados.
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
