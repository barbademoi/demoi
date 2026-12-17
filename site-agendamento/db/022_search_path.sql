-- 022: fixa o search_path das 8 funções auxiliares novas da 018 e da 021, que o verificador de segurança
-- do Supabase apontou (function_search_path_mutable). Não muda o que elas fazem: são funções simples,
-- sem acesso a tabelas, e já rodavam dentro de funções que fixam search_path = public.
-- Atenção: se uma migração futura recriar alguma delas (create or replace), ponha "set search_path = public"
-- na própria definição, senão o ajuste daqui se perde.
alter function ag_perms_lista() set search_path = public;
alter function ag_perms_padrao() set search_path = public;
alter function ag_perms_limpar(jsonb) set search_path = public;
alter function ag_pode(jsonb, text) set search_path = public;
alter function ag_push_eu() set search_path = public;
alter function ag_push_categoria(text) set search_path = public;
alter function ag_push_b64u(text) set search_path = public;
alter function ag_push_endpoint_ok(text) set search_path = public;
