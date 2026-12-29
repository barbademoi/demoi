-- 060: clube em "vaga a mais": o painel pergunta antes de marcar e a comanda fica sinalizada.
-- A vaga a mais existe para o cliente avulso. Quando um serviço do clube entra numa, o painel pergunta (opção em
-- Configurações › Clube) e o horário fica com clube_vaga = true, por qualquer caminho: agendar, remarcar, arrastar,
-- trocar o serviço, vender o plano. A marca continua na comanda mesmo se a vaga for apagada depois.
-- Nada muda para quem usa o painel de antes: a pergunta é uma consulta separada, feita só pelo painel novo.

alter table ag_agendamentos add column if not exists clube_vaga boolean not null default false;
alter table ag_config add column if not exists clube_vaga_perguntar boolean not null default true;
select ag_opcao_nova('clube_vaga_perguntar', 'sim_nao', p_nota => '060: perguntar antes de marcar clube em vaga a mais');

-- a marca, sempre calculada pelo banco
create or replace function ag_tg_clube_vaga() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.imp_mes_id is not null then return new; end if;   -- comanda que veio do relatório é travada
  -- mesmo lugar e já marcada: continua (mudar o tempo, ou a vaga ter sido apagada, não tira a marca)
  if tg_op = 'UPDATE' and old.clube_vaga and new.is_clube
     and (new.barbeiro_id, new.data, new.inicio) is not distinct from (old.barbeiro_id, old.data, old.inicio) then
    new.clube_vaga := true; return new;
  end if;
  new.clube_vaga := coalesce(new.is_clube, false) and exists(select 1 from ag_vagas v
     where v.barbearia_id = new.barbearia_id and v.barbeiro_id = new.barbeiro_id and v.data = new.data
       and v.inicio < new.fim and v.fim > new.inicio);
  return new;
end; $$;
revoke all on function ag_tg_clube_vaga() from public, anon, authenticated;
drop trigger if exists ag_clube_vaga on ag_agendamentos;
create trigger ag_clube_vaga before insert or update of barbeiro_id, data, inicio, fim, is_clube on ag_agendamentos
  for each row execute function ag_tg_clube_vaga();

-- os que já estão marcados daqui para a frente (só esta coluna muda: nenhum aviso sai)
update ag_agendamentos a set clube_vaga = true
 where a.is_clube and a.status = 'confirmado' and a.data >= ag_hoje() and a.imp_mes_id is null and not a.clube_vaga
   and exists(select 1 from ag_vagas v where v.barbearia_id = a.barbearia_id and v.barbeiro_id = a.barbeiro_id
                and v.data = a.data and v.inicio < a.fim and v.fim > a.inicio);

-- o painel pergunta antes: "este horário do clube cai numa vaga a mais?" (só leitura)
-- d: id (horário que já existe) e/ou barbeiro_id, data, inicio, servicos, repetir_semanas, repetir_vezes
create or replace function ag_x_clube_vaga_ver(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare ag ag_agendamentos; v_barb uuid; v_data date; v_ini time; v_dur int; v_fim int; v_clube boolean; v_servs uuid[];
  v_sem int := greatest(coalesce(ag_int(d->>'repetir_semanas'), 0), 0);
  v_vezes int := least(greatest(coalesce(ag_int(d->>'repetir_vezes'), 1), 1), 52);
  v_vagas jsonb;
begin
  if not coalesce((select c.clube_vaga_perguntar from ag_config c where c.barbearia_id = b), true) then
    return jsonb_build_object('ok', true, 'perguntar', false); end if;
  if ag_uuid(d->>'id') is not null then
    select * into ag from ag_agendamentos where id = ag_uuid(d->>'id') and barbearia_id = b;
    if ag.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  end if;
  v_barb := coalesce(ag_uuid(d->>'barbeiro_id'), ag.barbeiro_id);
  v_data := coalesce(nullif(d->>'data','')::date, ag.data);
  v_ini  := coalesce(nullif(d->>'inicio','')::time, ag.inicio);
  if v_barb is null or v_data is null or v_ini is null then return jsonb_build_object('ok', true, 'perguntar', false); end if;
  if jsonb_typeof(d->'servicos') = 'array' then
    select array_agg(ag_uuid(x)) into v_servs from jsonb_array_elements_text(d->'servicos') x;
    select coalesce(bool_or(s.is_clube), false), coalesce(sum(ag_dur(v_barb, s.id)), 0)::int into v_clube, v_dur
      from ag_servicos s where s.barbearia_id = b and s.id = any(v_servs);
  else
    v_clube := coalesce(ag.is_clube, false);
    select coalesce(sum(case when i.servico_id is not null then ag_dur(v_barb, i.servico_id) else i.duracao_min end), 0)::int
      into v_dur from ag_agendamento_servicos i where i.agendamento_id = ag.id;
  end if;
  if coalesce(ag.tempo_manual, false) or v_dur <= 0 then v_dur := coalesce(ag.duracao_min, greatest(v_dur, 5)); end if;
  -- já está sinalizado nesse mesmo lugar: já foi perguntado
  if not v_clube or (coalesce(ag.clube_vaga, false) and (v_barb, v_data, v_ini) is not distinct from (ag.barbeiro_id, ag.data, ag.inicio)) then
    return jsonb_build_object('ok', true, 'perguntar', false); end if;
  if v_sem = 0 then v_vezes := 1; end if;
  v_fim := ag_t2m(v_ini) + v_dur;
  select jsonb_agg(jsonb_build_object('data', v.data, 'inicio', to_char(v.inicio, 'HH24:MI'), 'fim', to_char(v.fim, 'HH24:MI'))
                   order by v.data, v.inicio) into v_vagas
    from ag_vagas v
   where v.barbearia_id = b and v.barbeiro_id = v_barb
     and v.data in (select v_data + k * v_sem * 7 from generate_series(0, v_vezes - 1) k)
     and ag_t2m(v.inicio) < v_fim and ag_t2m(v.fim) > ag_t2m(v_ini);
  return jsonb_build_object('ok', true, 'perguntar', v_vagas is not null, 'vagas', coalesce(v_vagas, '[]'::jsonb));
end; $$;
select ag_acao_nova('clube_vaga_ver', 'acesso', '{agendar,remarcar,finalizar,clube,vender_plano}', 'comanda',
                    p_nota => '060: o horário do clube cai numa vaga a mais?');

-- o dia da agenda, igual ao de antes, com a marca em cada horário
create or replace function ag_x_dia(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_data date := coalesce(nullif(d->>'data','')::date, ag_hoje()); v_cob jsonb;
begin
  -- assinantes com horário no dia que têm mensalidade em aberto até o dia, ou contrato inadimplente
  select coalesce(jsonb_object_agg(x.ch, x.j), '{}'::jsonb) into v_cob from (
    select g.ch ch,
           jsonb_build_object('contrato', s.status, 'qtd', coalesce(p.qtd, 0), 'valor', coalesce(p.valor, 0),
                              'vencimento', p.venc,
                              'atrasado', ag_atraso(b, s.telefone_chave) is not null) j   -- 033: com a carência
      from (select distinct a.cliente_chave ch from ag_agendamentos a
             where a.barbearia_id = b and a.data = v_data and a.status in ('confirmado','concluido')
               and a.imp_mes_id is null) g
      join ag_assinantes s on s.barbearia_id = b and s.telefone_chave = ag_titular(b, g.ch) and not s.excluido
      left join lateral (select count(*) qtd, sum(c.valor) valor, min(c.vencimento) venc
                           from ag_cob_ciclos(b, v_data - 400, v_data, s.telefone_chave) c
                          where c.status in ('aberta','vencida')) p on true
     where s.status = 'inadimplente' or p.qtd > 0
  ) x;

  return jsonb_build_object('ok', true, 'data', v_data, 'dow', extract(dow from v_data)::int,
    'agendamentos', coalesce((select jsonb_agg(jsonb_build_object(
        'id',a.id,'barbeiro_id',a.barbeiro_id,'inicio',to_char(a.inicio,'HH24:MI'),'fim',to_char(a.fim,'HH24:MI'),
        'duracao_min',a.duracao_min,'tempo_manual',a.tempo_manual,'cliente_nome',a.cliente_nome,'cliente_telefone',a.cliente_telefone,
        'cliente_chave',a.cliente_chave,'is_clube',a.is_clube,'status',a.status,'origem',a.origem,'obs',a.obs,
        'encaixe',a.encaixe,'clube_vaga',a.clube_vaga,'recorrente',a.recorrencia_id is not null,'desconto',a.desconto,'total',a.total,
        'credito_usado',a.credito_usado,'a_receber',a.a_receber,'imp',a.imp_mes_id is not null,
        'credito_disp', case when a.status = 'confirmado' then (ag_cred_info(b, a.cliente_chave)->>'saldo')::numeric end,
        'assinante', a.imp_mes_id is null and exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = ag_titular(b, a.cliente_chave)
                              and s.status = 'ativo' and not s.excluido),
        'clube_cob', case when a.status in ('confirmado','concluido') then v_cob -> a.cliente_chave end,
        'desc_membro', a.status = 'confirmado' and exists(select 1 from ag_assinantes s where s.barbearia_id = b
                         and s.telefone_chave = ag_titular(b, a.cliente_chave) and s.status in ('ativo','inadimplente') and not s.excluido)
                       and ag_membro_desc(b, a.cliente_chave),
        'servicos', coalesce((select jsonb_agg(jsonb_build_object('servico_id',i.servico_id,'nome',i.nome,'preco',i.preco,
                                     'duracao_min',i.duracao_min,'tipo',i.tipo,'is_clube',i.is_clube,'valor_final',i.valor_final)
                                     order by i.tipo desc, i.nome)
                                from ag_agendamento_servicos i where i.agendamento_id = a.id),'[]'::jsonb),
        'produtos', coalesce((select jsonb_agg(jsonb_build_object('nome',v.nome,'qtd',v.qtd,'total',v.total,
                                     'barbeiro_id',v.barbeiro_id,'barbearia',v.barbeiro_id is null))
                                from ag_vendas_produtos v where v.agendamento_id = a.id),'[]'::jsonb),
        'pagamentos', coalesce((select jsonb_agg(jsonb_build_object('forma_nome',p.forma_nome,'valor',p.valor,'online',p.checkout_id is not null))
                                from ag_pagamentos p where p.agendamento_id = a.id),'[]'::jsonb)
      ) order by a.inicio) from ag_agendamentos a where a.barbearia_id = b and a.data = v_data),'[]'::jsonb),
    'bloqueios', coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'barbeiro_id',x.barbeiro_id,
        'inicio',to_char(x.inicio,'HH24:MI'),'fim',to_char(x.fim,'HH24:MI'),'motivo',x.motivo,
        'recorrente',x.recorrencia_id is not null) order by x.inicio)
      from ag_bloqueios x where x.barbearia_id = b and x.data = v_data),'[]'::jsonb),
    'vagas', coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'barbeiro_id',v.barbeiro_id,
        'inicio',to_char(v.inicio,'HH24:MI'),'fim',to_char(v.fim,'HH24:MI'),'visivel',v.visivel,'obs',v.obs,
        'recorrente',v.recorrencia_id is not null) order by v.inicio)
      from ag_vagas v where v.barbearia_id = b and v.data = v_data),'[]'::jsonb),
    'resumo', (select jsonb_build_object(
        'agendados',  count(*) filter (where g.status = 'confirmado'),
        'concluidos', count(*) filter (where g.status = 'concluido'),
        'cancelados', count(*) filter (where g.status = 'cancelado'),
        'faltas',     count(*) filter (where g.status = 'nao_compareceu'),
        'faturado', (select coalesce(sum(p.valor),0) from ag_pagamentos p where p.barbearia_id = b and p.data = v_data))
      from ag_agendamentos g where g.barbearia_id = b and g.data = v_data)
  );
end; $$;
