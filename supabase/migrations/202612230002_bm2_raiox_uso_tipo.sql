-- Raio-x: cada arquivo é lido num pedido próprio ('arquivo') e o raio-x
-- junta tudo no fim ('raio'). Cada tipo tem o seu limite por endereço.
alter table public.bm2_raiox_uso add column if not exists tipo text not null default 'raio';
alter table public.bm2_raiox_uso drop constraint if exists bm2_raiox_uso_tipo_check;
alter table public.bm2_raiox_uso add constraint bm2_raiox_uso_tipo_check check (tipo in ('raio', 'arquivo'));
create index if not exists bm2_raiox_uso_ip_tipo_idx on public.bm2_raiox_uso (ip_hash, tipo, criado_em desc);
