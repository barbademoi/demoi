-- BarberMeta 2.0 · navegador na nuvem (teste).
--
-- O dono entra no próprio sistema de gestão por um navegador que roda na
-- Browserbase e aparece ao vivo dentro do BarberMeta. Aqui fica, por
-- barbearia:
--   - o "contexto" da Browserbase, que guarda os cookies do login dele (a
--     senha nunca passa por aqui);
--   - a sessão aberta agora, com a chave de controle dela (só o servidor lê);
--   - a página do relatório que ele escolheu, para o "Atualizar".
--
-- Sem políticas de RLS: só a chave de serviço (rota /api/bm2/navegador) lê e
-- grava. A chave de controle da sessão não pode chegar ao aparelho.

create table if not exists public.bm2_navegador (
  barbearia_id      uuid primary key references public.barbearias(id) on delete cascade,
  contexto_id       text,
  sessao_id         text,
  sessao_chave      text,
  sessao_webdriver  text,
  sessao_conexao    text,
  sessao_expira     timestamptz,
  endereco_inicial  text,
  relatorio_url     text,
  relatorio_titulo  text,
  relatorio_em      timestamptz,
  atualizado_em     timestamptz not null default now()
);

alter table public.bm2_navegador enable row level security;

comment on table public.bm2_navegador is
  'Navegador na nuvem do 2.0: contexto (cookies do login), sessão aberta e página do relatório. Só a chave de serviço acessa.';
