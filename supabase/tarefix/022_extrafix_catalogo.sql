-- =====================================================================
-- TAREFIX — 022 · EXTRAFIX: catálogo de serviços e produtos da barbearia
-- O dono cadastra cada serviço extra e cada produto com o preço e a
-- comissão do barbeiro (em R$ fixo ou % do preço; produto costuma ter
-- comissão diferente). Os planos dos barbeiros puxam do catálogo.
-- =====================================================================

create table if not exists tarefix.extrafix_catalogo (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references tarefix.empresas(id) on delete cascade,
  nome          text not null,
  natureza      text not null default 'servico' check (natureza in ('servico', 'produto')),
  preco         numeric(10,2),
  comissao_pct  numeric(5,2),
  comissao      numeric(10,2),
  rapido        boolean not null default true,
  frase         text,
  ativo         boolean not null default true,
  ordem         integer not null default 0,
  criado_em     timestamptz not null default now()
);
create index if not exists extrafix_catalogo_empresa on tarefix.extrafix_catalogo (empresa_id, natureza, ordem);

alter table tarefix.extrafix_catalogo enable row level security;
drop policy if exists extrafix_catalogo_dono on tarefix.extrafix_catalogo;
create policy extrafix_catalogo_dono on tarefix.extrafix_catalogo for all to authenticated
  using (empresa_id = tarefix.minha_empresa()) with check (empresa_id = tarefix.minha_empresa());
grant select, insert, update, delete on tarefix.extrafix_catalogo to authenticated;
grant all on tarefix.extrafix_catalogo to service_role;
revoke all on tarefix.extrafix_catalogo from anon;

alter table tarefix.plano_vendas_itens add column if not exists catalogo_id uuid references tarefix.extrafix_catalogo(id) on delete set null;
alter table tarefix.plano_vendas_itens add column if not exists preco numeric(10,2);
alter table tarefix.plano_vendas_itens add column if not exists natureza text not null default 'servico';

-- Quem já tinha plano: cria o catálogo a partir dos serviços que já existem
-- (preço = comissão ÷ 50%, o mesmo valor cheio de antes) e liga os itens a ele.
insert into tarefix.extrafix_catalogo (empresa_id, nome, natureza, preco, comissao, rapido, ordem)
select i.empresa_id, min(i.titulo), 'servico',
       case when max(i.comissao) > 0 then round(max(i.comissao) / 0.5, 2) end,
       max(i.comissao), bool_or(i.rapido), min(i.ordem)
  from tarefix.plano_vendas_itens i
 where not exists (select 1 from tarefix.extrafix_catalogo c where c.empresa_id = i.empresa_id and lower(c.nome) = lower(i.titulo))
 group by i.empresa_id, lower(i.titulo);

update tarefix.plano_vendas_itens i
   set catalogo_id = c.id, preco = c.preco
  from tarefix.extrafix_catalogo c
 where c.empresa_id = i.empresa_id and lower(c.nome) = lower(i.titulo) and i.catalogo_id is null;
