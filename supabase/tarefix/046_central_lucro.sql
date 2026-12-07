-- CENTRAL DEMÔI FIRE: lucro líquido
-- - central_config (linha única): as taxas de cada forma de pagamento, em %.
--   Pix, cartão à vista e parcelado (juros pagos pelo cliente) do checkout
--   próprio (InfinitePay), a das vendas registradas à mão e a da Hotmart
--   (só para as vendas da Hotmart sem o líquido gravado).
-- - custos: o que sai do bolso (tráfego, ferramentas, equipe...). Um custo
--   recorrente repete todo mês no mesmo dia, até `fim` (sem fim = sempre).
--   origem 'meta_ads' fica pronta para puxar o gasto do Gerenciador depois.
-- Só o servidor (service role) lê e grava: RLS ligado e nenhuma política.

create table if not exists tarefix.central_config (
  id smallint primary key default 1 check (id = 1),
  taxa_pix numeric(5,2) not null default 0 check (taxa_pix between 0 and 50),
  taxa_cartao numeric(5,2) not null default 4.20 check (taxa_cartao between 0 and 50),
  taxa_parcelado numeric(5,2) not null default 4.20 check (taxa_parcelado between 0 and 50),
  taxa_manual numeric(5,2) not null default 0 check (taxa_manual between 0 and 50),
  taxa_hotmart numeric(5,2) not null default 9.90 check (taxa_hotmart between 0 and 50),
  atualizado_em timestamptz not null default now()
);
insert into tarefix.central_config (id) values (1) on conflict (id) do nothing;
alter table tarefix.central_config enable row level security;

create table if not exists tarefix.custos (
  id uuid primary key default gen_random_uuid(),
  data date not null,
  descricao text not null check (char_length(descricao) between 1 and 120),
  categoria text not null default 'outros'
    check (categoria in ('trafego', 'ferramentas', 'equipe', 'comissoes', 'impostos', 'outros')),
  valor_centavos integer not null check (valor_centavos between 1 and 100000000),
  recorrente boolean not null default false,
  fim date,
  origem text not null default 'manual' check (origem in ('manual', 'meta_ads')),
  criado_em timestamptz not null default now(),
  check (fim is null or fim >= data)
);
create index if not exists custos_data_idx on tarefix.custos (data desc);
alter table tarefix.custos enable row level security;

revoke all on tarefix.central_config, tarefix.custos from anon, authenticated;
grant all on tarefix.central_config, tarefix.custos to service_role;
