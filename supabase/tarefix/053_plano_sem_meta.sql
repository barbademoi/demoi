-- Item do plano sem meta: os produtos do catálogo que o barbeiro lança quando
-- vende (Turbo de Vendas do BarberMeta 2.0). Fica fora da meta e do nível,
-- mas a comissão conta no mês.
alter table tarefix.plano_vendas_itens add column if not exists sem_meta boolean not null default false;
comment on column tarefix.plano_vendas_itens.sem_meta is 'Item sem meta (produto do catálogo que o barbeiro lança quando vende): fica fora da meta e do nível, mas a comissão conta.';
