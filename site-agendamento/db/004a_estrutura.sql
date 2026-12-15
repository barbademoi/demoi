-- ============================================================================
-- 004a — ESTRUTURA do sistema interno completo (tudo isolado em tabelas ag_*)
-- Só cria tabelas NOVAS e acrescenta colunas em tabelas ag_* deste projeto.
-- Nenhuma tabela do BarberMeta é tocada.
-- ============================================================================

-- ---------- colunas novas (tabelas ag_* criadas por este projeto) ----------
alter table ag_config
  add column if not exists dias_a_frente          int     not null default 21,
  add column if not exists comissao_desconta_taxa boolean not null default false,
  add column if not exists fila_limite_dia        int     not null default 3,
  add column if not exists barbearia_nome         text    not null default 'Demôi Barbearia';

alter table ag_barbeiros
  add column if not exists telefone         text,
  add column if not exists site             boolean      not null default true,
  add column if not exists comissao_servico numeric(5,2) not null default 50,
  add column if not exists comissao_produto numeric(5,2) not null default 20,
  add column if not exists comissao_clube   numeric(5,2) not null default 50;

alter table ag_servicos
  add column if not exists comissao_pct numeric(5,2),          -- null = herda do profissional
  add column if not exists descricao    text,
  add column if not exists site         boolean not null default true;

alter table ag_barbeiro_servico
  add column if not exists faz boolean not null default true;  -- false = esse barbeiro não faz

alter table ag_agendamentos
  add column if not exists encaixe        boolean       not null default false,
  add column if not exists recorrencia_id uuid,
  add column if not exists desconto       numeric(10,2) not null default 0,
  add column if not exists total          numeric(10,2),
  add column if not exists concluido_em   timestamptz,
  add column if not exists atualizado_em  timestamptz   not null default now();

alter table ag_agendamento_servicos
  add column if not exists is_clube       boolean not null default false,
  add column if not exists valor_final    numeric(10,2),
  add column if not exists comissao_pct   numeric(5,2),
  add column if not exists comissao_valor numeric(10,2);
update ag_agendamento_servicos i set is_clube = true
  from ag_servicos s where s.id = i.servico_id and s.is_clube and not i.is_clube;

alter table ag_assinantes
  add column if not exists plano_id       uuid,
  add column if not exists valor          numeric(10,2),
  add column if not exists dia_vencimento int,
  add column if not exists obs            text;

-- ---------- tabelas novas ----------
create table if not exists ag_clientes(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  nome text, telefone text,
  chave text not null,                 -- DDD + 8 últimos dígitos
  nascimento date, email text, obs text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique(barbearia_id, chave)
);

create table if not exists ag_formas_pagamento(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  nome text not null,
  taxa_pct numeric(5,2) not null default 0,     -- custo da maquininha
  ativo boolean not null default true,
  ordem int not null default 0
);

create table if not exists ag_pagamentos(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  agendamento_id uuid references ag_agendamentos(id) on delete cascade,
  venda_ref uuid,                                -- venda de balcão (sem agendamento)
  data date not null,
  forma_id uuid,
  forma_nome text not null,
  valor numeric(10,2) not null,
  taxa_pct numeric(5,2) not null default 0,
  taxa_valor numeric(10,2) not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists ag_pag_data on ag_pagamentos(barbearia_id, data);
create index if not exists ag_pag_ag   on ag_pagamentos(agendamento_id);

create table if not exists ag_produtos(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  nome text not null,
  preco numeric(10,2) not null default 0,
  custo numeric(10,2),
  estoque int,                                   -- null = não controla
  comissao_pct numeric(5,2),                     -- null = herda do profissional
  ativo boolean not null default true,
  ordem int not null default 0
);

create table if not exists ag_vendas_produtos(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  agendamento_id uuid references ag_agendamentos(id) on delete cascade,
  venda_ref uuid,
  barbeiro_id uuid references ag_barbeiros(id) on delete set null,
  data date not null,
  produto_id uuid,
  nome text not null,
  qtd int not null default 1,
  preco_unit numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  valor_final numeric(10,2) not null default 0,
  comissao_pct numeric(5,2) not null default 0,
  comissao_valor numeric(10,2) not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists ag_vp_data on ag_vendas_produtos(barbearia_id, data);
create index if not exists ag_vp_ag   on ag_vendas_produtos(agendamento_id);

create table if not exists ag_caixa_mov(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  data date not null,
  tipo text not null check (tipo in ('entrada','saida','abertura')),
  forma_nome text not null default 'Dinheiro',
  valor numeric(10,2) not null,
  descricao text,
  criado_em timestamptz not null default now()
);
create index if not exists ag_cx_data on ag_caixa_mov(barbearia_id, data);

create table if not exists ag_caixa_fech(
  barbearia_id uuid not null,
  data date not null,
  dinheiro_esperado numeric(10,2),
  dinheiro_contado numeric(10,2),
  obs text,
  fechado_em timestamptz not null default now(),
  primary key(barbearia_id, data)
);

create table if not exists ag_planos(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  nome text not null,
  preco numeric(10,2) not null default 0,
  servicos uuid[] not null default '{}',         -- serviços do clube que o plano libera
  descricao text,
  visivel text not null default 'todos',         -- todos | link
  ativo boolean not null default true,
  ordem int not null default 0
);

create table if not exists ag_clube_receb(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  data date not null,
  valor numeric(10,2) not null,
  assinante_chave text,                          -- null = total lançado de uma vez
  forma_nome text,
  descricao text,
  criado_em timestamptz not null default now()
);
create index if not exists ag_cr_data on ag_clube_receb(barbearia_id, data);

create table if not exists ag_templates(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  chave text not null,
  nome text not null,
  texto text not null,
  ativo boolean not null default true,
  ordem int not null default 0,
  unique(barbearia_id, chave)
);

create table if not exists ag_admin_falhas(
  id bigserial primary key,
  barbearia_id uuid not null,
  em timestamptz not null default now()
);
create index if not exists ag_af_em on ag_admin_falhas(barbearia_id, em);

-- ---------- segurança: tabelas novas sem acesso público ----------
alter table ag_clientes         enable row level security;
alter table ag_formas_pagamento enable row level security;
alter table ag_pagamentos       enable row level security;
alter table ag_produtos         enable row level security;
alter table ag_vendas_produtos  enable row level security;
alter table ag_caixa_mov        enable row level security;
alter table ag_caixa_fech       enable row level security;
alter table ag_planos           enable row level security;
alter table ag_clube_receb      enable row level security;
alter table ag_templates        enable row level security;
alter table ag_admin_falhas     enable row level security;
revoke all on ag_clientes, ag_formas_pagamento, ag_pagamentos, ag_produtos, ag_vendas_produtos,
              ag_caixa_mov, ag_caixa_fech, ag_planos, ag_clube_receb, ag_templates, ag_admin_falhas
  from anon, authenticated;
revoke all on sequence ag_admin_falhas_id_seq from anon, authenticated;

-- catálogo público: só as colunas que o site precisa (comissão, telefone do
-- barbeiro e afins deixam de ser legíveis pelo público)
revoke select on ag_barbeiros from anon, authenticated;
grant  select (id, barbearia_id, nome, apelido, foto_url, ordem, ativo, site)
  on ag_barbeiros to anon, authenticated;
revoke select on ag_servicos from anon, authenticated;
grant  select (id, barbearia_id, nome, duracao_min, preco, is_clube, is_adicional, categoria, ativo, ordem, descricao, site)
  on ag_servicos to anon, authenticated;
revoke select on ag_config from anon, authenticated;
grant  select (barbearia_id, fechamento, passo_min, clube_limite, clube_janela_dias, antecedencia_min,
               cancelar_antecedencia_min, remarcar_antecedencia_min, fila_ativa, tema, dias_a_frente, barbearia_nome)
  on ag_config to anon, authenticated;
-- motivo dos bloqueios ("Vou no banco") não precisa ser público: o site usa ag_horarios_livres
revoke select on ag_bloqueios from anon, authenticated;
drop policy if exists ag_bloq_sel on ag_bloqueios;

drop policy if exists ag_barb_sel on ag_barbeiros;
create policy ag_barb_sel on ag_barbeiros for select to anon, authenticated using (ativo and site);
drop policy if exists ag_serv_sel on ag_servicos;
create policy ag_serv_sel on ag_servicos  for select to anon, authenticated using (ativo and site);

-- ---------- dados iniciais da Demôi (só se ainda não existirem) ----------
do $$
declare b uuid := '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
        s_cab uuid; s_bar uuid; s_cb uuid;
begin
  if not exists(select 1 from ag_formas_pagamento where barbearia_id=b) then
    insert into ag_formas_pagamento(barbearia_id,nome,taxa_pct,ordem) values
      (b,'Dinheiro',0,1),(b,'Pix',0,2),(b,'Cartão Débito',0.99,3),(b,'Cartão Crédito',2.50,4);
  end if;

  select id into s_cab from ag_servicos where barbearia_id=b and is_clube and lower(nome)='cabelo clube';
  select id into s_bar from ag_servicos where barbearia_id=b and is_clube and lower(nome)='barba clube';
  select id into s_cb  from ag_servicos where barbearia_id=b and is_clube and lower(nome)='cabelo + barba clube';
  if not exists(select 1 from ag_planos where barbearia_id=b) then
    insert into ag_planos(barbearia_id,nome,preco,servicos,visivel,ordem) values
      (b,'Cabelo (ilimitado)',        79.90, array_remove(array[s_cab],null),             'todos',1),
      (b,'Barba (ilimitado)',         84.90, array_remove(array[s_bar],null),             'todos',2),
      (b,'Cabelo + Barba (ilimitado)',129.90, array_remove(array[s_cab,s_bar,s_cb],null), 'todos',3),
      (b,'Pac. Cabelo e Barba CH',    109.90, array_remove(array[s_cab,s_bar,s_cb],null), 'link', 4);
  end if;

  if not exists(select 1 from ag_templates where barbearia_id=b) then
    insert into ag_templates(barbearia_id,chave,nome,texto,ordem) values
      (b,'confirmacao','Confirmação',
       'Olá, {primeiro_nome}! Seu horário na Demôi está confirmado: {dia_semana}, {data} às {hora}, com {barbeiro}. Serviço: {servicos}. Qualquer coisa, é só chamar aqui.',1),
      (b,'lembrete','Lembrete',
       'Oi, {primeiro_nome}! Passando pra lembrar do seu horário {quando} às {hora} com {barbeiro}. Te esperamos na Demôi!',2),
      (b,'fila','Fila de espera',
       'Oi, {primeiro_nome}! Aqui é da Demôi. Você entrou na nossa fila de espera para {data}. Abriu um horário: quer que eu reserve pra você?',3),
      (b,'falta','Faltou',
       'Oi, {primeiro_nome}, sentimos sua falta hoje às {hora}. Quer remarcar? É só me dizer o melhor dia.',4),
      (b,'pos','Pós-atendimento',
       'Valeu pela visita, {primeiro_nome}! Se curtiu o resultado, marca a gente no Instagram. Até a próxima!',5),
      (b,'clube','Clube',
       'Oi, {primeiro_nome}! Aqui é da Demôi, sobre o seu plano {plano} do Clube.',6);
  end if;
end $$;

-- assinantes que já existem: liga o texto do plano ao plano cadastrado
update ag_assinantes a set plano_id = p.id
  from ag_planos p
 where a.plano_id is null and p.barbearia_id = a.barbearia_id
   and lower(btrim(p.nome)) = lower(btrim(a.plano));
update ag_assinantes a set plano_id = (
    select p.id from ag_planos p
     where p.barbearia_id = a.barbearia_id
       and case when lower(a.plano) like '%cabelo%' and lower(a.plano) like '%barba%'
                  then lower(p.nome) like '%cabelo%' and lower(p.nome) like '%barba%'
                when lower(a.plano) like '%barba%'
                  then lower(p.nome) like '%barba%' and lower(p.nome) not like '%cabelo%'
                when lower(a.plano) like '%cabelo%'
                  then lower(p.nome) like '%cabelo%' and lower(p.nome) not like '%barba%'
                else false end
     order by p.ordem limit 1)
 where a.plano_id is null;

-- clientes: monta a base a partir do que já existe
insert into ag_clientes(barbearia_id, nome, telefone, chave, criado_em)
select distinct on (barbearia_id, cliente_chave) barbearia_id, cliente_nome, cliente_telefone, cliente_chave, criado_em
  from ag_agendamentos where length(cliente_chave) >= 10
 order by barbearia_id, cliente_chave, criado_em desc
on conflict (barbearia_id, chave) do nothing;
insert into ag_clientes(barbearia_id, nome, telefone, chave)
select barbearia_id, nome, telefone, telefone_chave from ag_assinantes where length(telefone_chave) >= 10
on conflict (barbearia_id, chave) do nothing;
