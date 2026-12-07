-- CENTRAL DE VENDAS (painel do admin no BarberMeta, /admin/vendas)
-- - produtos_avulsos: consultoria individual, mentoria de 6 meses e o que
--   vier. Cada um pode ter página de pagamento própria (/comprar/p/<slug>,
--   InfinitePay) e/ou ser lançado à mão.
-- - vendas_externas: venda lançada à mão (cobrada por fora) e o histórico da
--   Hotmart importado do arquivo (transacao única: importar de novo não duplica).
-- - vendas.produto aceita 'avulso' (venda de produto avulso pelo checkout
--   próprio; o produto fica em detalhes.produto_id).
-- Só o servidor (service role) lê e grava: RLS ligado e nenhuma política.

create table if not exists tarefix.produtos_avulsos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 2 and 60),
  nome text not null check (char_length(nome) between 2 and 80),
  descricao text not null default '' check (char_length(descricao) <= 400),
  preco_centavos integer not null check (preco_centavos between 100 and 10000000),
  checkout boolean not null default true,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table tarefix.produtos_avulsos enable row level security;

create table if not exists tarefix.vendas_externas (
  id uuid primary key default gen_random_uuid(),
  origem text not null check (origem in ('manual', 'hotmart')),
  produto text not null check (char_length(produto) between 1 and 120),
  produto_id uuid references tarefix.produtos_avulsos(id) on delete set null,
  cliente text not null default '',
  email text,
  whatsapp text,
  valor_centavos integer not null check (valor_centavos >= 0),
  -- o que sobrou depois das taxas (Hotmart: a comissão do produtor)
  liquido_centavos integer check (liquido_centavos is null or liquido_centavos >= 0),
  status text not null default 'pago' check (status in ('pago', 'pendente', 'reembolsado', 'cancelado')),
  forma text,
  data timestamptz not null default now(),
  transacao text unique,
  observacao text,
  criado_em timestamptz not null default now()
);
create index if not exists vendas_externas_data_idx on tarefix.vendas_externas (data desc);
alter table tarefix.vendas_externas enable row level security;

revoke all on tarefix.produtos_avulsos, tarefix.vendas_externas from anon, authenticated;
grant all on tarefix.produtos_avulsos, tarefix.vendas_externas to service_role;

alter table tarefix.vendas drop constraint if exists vendas_produto_check;
alter table tarefix.vendas add constraint vendas_produto_check
  check (produto = any (array['tarefix', 'extrafix', 'barbermeta', 'plus', 'unidade', 'combo', 'unidade-bm', 'avulso']));
