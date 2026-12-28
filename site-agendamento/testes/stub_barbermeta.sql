-- Tabelas do BarberMeta usadas pela ligação (056), só no banco LOCAL de teste: mesmas colunas, tipos e travas das reais.
create table if not exists barbearias(id uuid primary key, nome text, dia_fechamento int default 1, modo_meta text default 'comissao', base_meta text default 'comissao');
insert into barbearias(id, nome, modo_meta, base_meta) values ('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7', 'Barbearia de teste', 'ambos', 'comissao') on conflict do nothing;
create table if not exists lancamentos(id uuid primary key default gen_random_uuid(), barbearia_id uuid not null references barbearias(id), barbeiro_id uuid not null references barbeiros(id),
  mes int not null check (mes between 1 and 12), ano int not null check (ano >= 2024), comissao_acumulada numeric(12,2) not null default 0,
  modo text not null default 'direto' check (modo in ('direto','calculado')), faturamento numeric(12,2), perc_assinatura numeric(5,2), perc_servico numeric(5,2), perc_produto numeric(5,2),
  updated_at timestamptz not null default now(), created_at timestamptz not null default now(), numero_atendimentos int not null default 0 check (numero_atendimentos >= 0),
  valor_faturamento numeric(12,2), valor_comissao numeric(12,2), unique (barbearia_id, barbeiro_id, mes, ano));
create table if not exists lancamentos_diarios(id uuid primary key default gen_random_uuid(), barbearia_id uuid references barbearias(id), barbeiro_id uuid references barbeiros(id), data date not null,
  valor numeric(10,2) not null default 0, criado_em timestamptz default now(), atualizado_em timestamptz default now(), faturamento_geral numeric(10,2) default 0,
  numero_atendimentos int not null default 0, atendimentos_geral int not null default 0, valor_faturamento numeric(12,2), valor_comissao numeric(12,2), unique (barbeiro_id, data));
create table if not exists metas(id uuid primary key default gen_random_uuid(), barbearia_id uuid not null references barbearias(id), mes int not null, ano int not null,
  meta_coletiva numeric(12,2) not null default 0, premio_coletivo text, created_at timestamptz not null default now(), faturamento_acumulado numeric(12,2) default 0,
  numero_atendimentos int not null default 0, meta_coletiva_bronze numeric(12,2) not null default 0, meta_coletiva_prata numeric(12,2) not null default 0,
  premio_coletivo_bronze text, premio_coletivo_prata text, unique (barbearia_id, mes, ano));
create table if not exists metas_individuais(id uuid primary key default gen_random_uuid(), meta_id uuid not null references metas(id) on delete cascade, barbeiro_id uuid not null references barbeiros(id),
  bronze_comm numeric(12,2) not null default 0, bronze_premio text, prata_comm numeric(12,2) not null default 0, prata_premio text, ouro_comm numeric(12,2) not null default 0, ouro_premio text,
  created_at timestamptz not null default now(), unique (meta_id, barbeiro_id));
create table if not exists meses_fechados(id uuid primary key default gen_random_uuid(), barbearia_id uuid not null references barbearias(id), mes int not null, ano int not null,
  fechado_em timestamptz not null default now(), fechado_por uuid, unique (barbearia_id, mes, ano));
create table if not exists bm2_faturamento_partes(barbearia_id uuid not null references barbearias(id), ano smallint not null, mes smallint not null check (mes between 1 and 12),
  dados jsonb not null default '{}', atualizado_em timestamptz not null default now(), primary key (barbearia_id, ano, mes));
create table if not exists bm2_visitas(id uuid primary key default gen_random_uuid(), barbearia_id uuid not null references barbearias(id), data date not null, hora text not null default '',
  cliente text not null, cliente_chave text not null, barbeiro_id uuid references barbeiros(id), barbeiro_nome text not null default '', servicos jsonb not null default '[]', produtos jsonb not null default '[]',
  valor numeric(12,2) not null default 0, assinatura boolean not null default false, criada_em timestamptz not null default now(), unique (barbearia_id, data, hora, cliente_chave, barbeiro_nome));
create table if not exists bm2_clube(id uuid primary key default gen_random_uuid(), barbearia_id uuid not null references barbearias(id), nome text not null check (char_length(nome) between 2 and 60),
  telefone text check (telefone is null or char_length(telefone) <= 20), plano text check (plano is null or char_length(plano) <= 40), valor numeric(10,2) not null default 0 check (valor >= 0),
  barbeiro_id uuid references barbeiros(id), desde date not null default current_date, ultima_visita date, status text not null default 'ativo' check (status in ('ativo','cancelado')),
  cancelado_em date, criado_em timestamptz not null default now());
create table if not exists campanha(id uuid primary key default gen_random_uuid(), barbearia_id uuid not null references barbearias(id), mes int not null, ano int not null, min_pontos int not null default 800,
  bonus_assin_qtd int not null default 10, bonus_assin_valor numeric(10,2) not null default 200, created_at timestamptz default now(), ativo boolean not null default true, min_pontos_recep int not null default 400,
  regras_personalizadas text, quem_lanca text not null default 'barbeiro', unique (barbearia_id, mes, ano));
create table if not exists campanha_servicos(id uuid primary key default gen_random_uuid(), campanha_id uuid not null references campanha(id) on delete cascade, emoji text not null default '⭐', nome text not null,
  pontos int not null default 10, created_at timestamptz default now(), conta_como_assinatura boolean not null default false, eh_servico_feedback boolean not null default false);
create table if not exists controle_diario(id uuid primary key default gen_random_uuid(), barbeiro_id uuid not null references barbeiros(id), campanha_id uuid not null references campanha(id), data date not null,
  servico_id uuid not null references campanha_servicos(id), quantidade int not null default 0, lancado_por text not null default 'barbeiro' check (lancado_por in ('dono','barbeiro','vendas')),
  created_at timestamptz default now(), editado_por text, editado_em timestamptz, unique (barbeiro_id, data, servico_id));
create table if not exists dias_sem_pontuacao(id uuid primary key default gen_random_uuid(), barbearia_id uuid, barbeiro_id uuid, data date, created_at timestamptz default now());
create table if not exists push_enviadas(id uuid primary key default gen_random_uuid(), barbearia_id uuid, destino text not null, tipo text not null, marco text not null, enviada_em timestamptz not null default now(), unique (destino, marco));
create table if not exists bm2_vendas_ligacao(barbearia_id uuid primary key references barbearias(id), empresa_id uuid not null, desde date not null default current_date, ativo boolean not null default true,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table if not exists bm2_vendas_mapa(barbearia_id uuid not null references barbearias(id), catalogo_id uuid not null, servico_chave text, manual boolean not null default false,
  atualizado_em timestamptz not null default now(), primary key (barbearia_id, catalogo_id));
create schema if not exists tarefix;
create table if not exists tarefix.extrafix_catalogo(id uuid primary key default gen_random_uuid(), empresa_id uuid not null, nome text not null, natureza text, preco numeric, comissao_pct numeric, comissao numeric,
  rapido boolean, frase text, ativo boolean not null default true, ordem int, criado_em timestamptz default now(), incluso_clube boolean);
