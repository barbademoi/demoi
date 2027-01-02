-- 068: quem tem cartão cadastrado no Agenda Serviço (AS Pay) não recebe o aviso de vencimento antes nem no dia; só o de atraso.
--  * ag_assinantes.cartao_la: marca na ficha do assinante (ação assinante_cartao, acesso do clube). Quem sai e volta começa sem a marca.
--  * ag_wa_config.cobranca_pula_cartao: liga e desliga a regra em Clube › Mensagens (começa ligada).
--  * Vale para o lembrete e a cobrança no dia, no WhatsApp e no app. A cobrança de atraso sai como para os outros. O aviso de cartão recusado continua à mão, pela ficha.
-- Pode rodar de novo. Nenhum assinante é marcado aqui.
alter table ag_assinantes add column if not exists cartao_la boolean not null default false;
alter table ag_wa_config add column if not exists cobranca_pula_cartao boolean not null default true;

create or replace function ag_cob_pula_cartao(b uuid, p_chave text) returns boolean
language sql stable set search_path = public as $$
  select coalesce((select c.cobranca_pula_cartao from ag_wa_config c where c.barbearia_id = b), true)
     and exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = p_chave and s.cartao_la and not s.excluido) $$;

create or replace function ag_assin_volta() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.excluido and not new.excluido then new.saiu_em := null; new.cartao_la := false; end if;
  return new;
end; $$;

create or replace function ag_wa_cobrancas(p_b uuid) returns int
language plpgsql security definer set search_path = public as $$
declare c ag_wa_config; r record; v_tipo text; v_hoje date := ag_hoje(); n int := 0;
begin
  select * into c from ag_wa_config where barbearia_id = p_b;
  if c.barbearia_id is null or not c.ligado or c.cobranca_rodou is not distinct from v_hoje
     or ag_agora()::time < c.cobranca_hora then return 0; end if;
  update ag_wa_config set cobranca_rodou = v_hoje where barbearia_id = p_b;
  for r in select x.* from ag_cob_ciclos(p_b, v_hoje - greatest(c.cobranca_depois, 0), v_hoje + greatest(c.cobranca_antes, 0)) x
            where x.tipo = 'mensalidade' and x.cobranca = 'manual' and x.status in ('aberta','vencida')
              and x.assinante_status in ('ativo','inadimplente')
              -- 033: quem veio da lista do Agenda Serviço não recebe cobrança enquanto ele ainda cobra
              and (coalesce((select g.importados_online from ag_pag_config g where g.barbearia_id = p_b), false)
                   or not exists(select 1 from ag_assinantes s where s.barbearia_id = p_b and s.telefone_chave = x.chave
                                  and not s.excluido and s.imp_lote is not null)) loop
    v_tipo := case when c.cobranca_antes > 0 and r.vencimento = v_hoje + c.cobranca_antes then 'cobranca_antes'
                   when c.cobranca_no_dia and r.vencimento = v_hoje then 'cobranca_dia'
                   when c.cobranca_depois > 0 and r.vencimento = v_hoje - c.cobranca_depois then 'cobranca_atraso' end;
    continue when v_tipo is null;
    continue when v_tipo <> 'cobranca_atraso' and ag_cob_pula_cartao(p_b, r.chave);   -- 068
    if ag_wa_por(p_b, v_tipo, null, r.chave || '|' || r.vencimento || '|' || coalesce(r.competencia::text, ''),
                 'cob:' || v_tipo || ':' || r.chave || ':' || r.vencimento, r.telefone, r.nome, null, now(),
                 (v_hoje + c.janela_fim) at time zone 'America/Sao_Paulo') is not null then
      n := n + 1;
    end if;
  end loop;
  return n;
end; $$;

create or replace function ag_app_tick() returns jsonb
language plpgsql security definer set search_path = public as $$
declare c ag_app_config; a ag_agendamentos; r record; v_agora timestamp := ag_agora(); v_hoje date := ag_hoje();
        n_l int := 0; n_v int := 0; n_m int := 0; v_tipo text; v_tit text; v_txt text; v_casa text;
        v_lem timestamp; v_acordou boolean := false;
begin
  delete from ag_app_fila where criado_em < now() - interval '15 days';
  delete from ag_app_inscricoes where not ativo and atualizado_em < now() - interval '60 days';
  delete from ag_app_novos where em < now() - interval '1 day';
  for c in select * from ag_app_config where modo <> 'desligado' loop
    v_casa := ag_app_casa(c.barbearia_id);
    -- cada parte por conta própria: um erro numa não para as outras (nem os próximos minutos)
    -- lembrete antes do horário: na hora (até 30 minutos de atraso), nunca de madrugada (ag_app_hora_lembrete).
    -- Como no WhatsApp, só para quem marcou pelo menos 1 hora antes da hora do lembrete (quem marcou em cima da
    -- hora acabou de ver a confirmação).
    begin
    if c.lembrete_min > 0 then
      for a in select x.* from ag_agendamentos x
                cross join lateral (select ag_app_hora_lembrete(x.data + x.inicio, c.lembrete_min) as t) h
                where x.barbearia_id = c.barbearia_id and x.status = 'confirmado' and x.imp_mes_id is null
                  and x.data between v_hoje and v_hoje + 8
                  and h.t <= v_agora
                  and h.t > v_agora - interval '30 minutes'
                  and (x.data + x.inicio) > v_agora + interval '10 minutes'
                  and x.criado_em + interval '1 hour' <= h.t at time zone 'America/Sao_Paulo'
                  and ag_app_tem(x.barbearia_id, x.cliente_chave)
      loop
        n_l := n_l + ag_app_por(a.barbearia_id, a.cliente_chave, 'lembrete', a.id, ag_app_ref(a),
          'lembrete:' || a.id || ':' || ag_app_ref(a),
          'Seu horário é ' || ag_app_quando(a.data, a.inicio, true),
          coalesce('Com ' || ag_n_barb(a.barbeiro_id) || ' na ', 'Na ') || v_casa || '. Toque para ver ou remarcar.',
          '/?horarios=1', 'ag-' || a.id, now(), (a.data + a.inicio) at time zone 'America/Sao_Paulo');
      end loop;
    end if;
    exception when others then raise warning 'ag_app_tick lembrete: %', sqlerrm;
    end;
    -- lembrete na véspera, na hora escolhida (como no WhatsApp: para quem marcou pelo menos 2 horas antes,
    -- e não sai se o lembrete do dia cair a menos de 30 minutos dele)
    begin
    if c.vespera and v_agora::time >= c.vespera_hora and v_agora::time < c.vespera_hora + interval '30 minutes' then
      for a in select x.* from ag_agendamentos x
                where x.barbearia_id = c.barbearia_id and x.status = 'confirmado' and x.imp_mes_id is null
                  and x.data = v_hoje + 1
                  and x.criado_em + interval '2 hours' <= (v_hoje + c.vespera_hora) at time zone 'America/Sao_Paulo'
                  and (c.lembrete_min = 0
                       or abs(extract(epoch from ag_app_hora_lembrete(x.data + x.inicio, c.lembrete_min)
                                                 - (v_hoje + c.vespera_hora))) >= 1800)
                  and ag_app_tem(x.barbearia_id, x.cliente_chave)
      loop
        n_v := n_v + ag_app_por(a.barbearia_id, a.cliente_chave, 'vespera', a.id, ag_app_ref(a),
          'vespera:' || a.id || ':' || ag_app_ref(a),
          'Lembrete: amanhã às ' || to_char(a.inicio, 'HH24:MI'),
          coalesce('Com ' || ag_n_barb(a.barbeiro_id) || ' na ', 'Na ') || v_casa || '. Toque para ver ou remarcar.',
          '/?horarios=1', 'ag-' || a.id, now(), (a.data + a.inicio) at time zone 'America/Sao_Paulo');
      end loop;
    end if;
    exception when others then raise warning 'ag_app_tick vespera: %', sqlerrm;
    end;
    -- mensalidade do clube (uma vez por dia, na hora escolhida, e só até as 21h): as mesmas regras do WhatsApp
    begin
    if c.avisar_mensalidade and c.mens_rodou is distinct from v_hoje and v_agora::time >= c.mens_hora
       and v_agora::time < time '21:00' then
      update ag_app_config set mens_rodou = v_hoje where barbearia_id = c.barbearia_id;
      for r in select x.* from ag_cob_ciclos(c.barbearia_id, v_hoje - greatest(c.mens_depois, 0), v_hoje + greatest(c.mens_antes, 0)) x
                where x.tipo = 'mensalidade' and x.cobranca = 'manual' and x.status in ('aberta', 'vencida')
                  and x.assinante_status in ('ativo', 'inadimplente')
                  -- quem veio da lista do Agenda Serviço não recebe cobrança enquanto ele ainda cobra (como no WhatsApp)
                  and (coalesce((select g.importados_online from ag_pag_config g where g.barbearia_id = c.barbearia_id), false)
                       or not exists(select 1 from ag_assinantes s where s.barbearia_id = c.barbearia_id
                                      and s.telefone_chave = x.chave and not s.excluido and s.imp_lote is not null))
                  and ag_app_tem(c.barbearia_id, x.chave)
      loop
        v_tipo := case when c.mens_antes > 0 and r.vencimento = v_hoje + c.mens_antes then 'mens_antes'
                       when c.mens_no_dia and r.vencimento = v_hoje then 'mens_dia'
                       when c.mens_depois > 0 and r.vencimento = v_hoje - c.mens_depois then 'mens_atraso' end;
        continue when v_tipo is null;
        continue when v_tipo <> 'mens_atraso' and ag_cob_pula_cartao(c.barbearia_id, r.chave);   -- 068
        v_tit := case v_tipo
                   when 'mens_antes' then case when c.mens_antes = 1 then 'Sua mensalidade vence amanhã'
                                               else 'Sua mensalidade vence em ' || c.mens_antes || ' dias' end
                   when 'mens_dia' then 'Sua mensalidade vence hoje'
                   else 'Mensalidade em aberto' end;
        v_txt := case when v_tipo = 'mens_atraso'
                        then 'Sua mensalidade de ' || ag_wa_brl(r.valor) || ' venceu dia ' || to_char(r.vencimento, 'DD/MM') || '.'
                        else 'Plano ' || coalesce(r.plano, 'do clube') || ' · ' || ag_wa_brl(r.valor)
                             || ' · vence dia ' || to_char(r.vencimento, 'DD/MM') || '.' end
              || case when ag_pag_clube_on(c.barbearia_id, r.chave) then ' Toque para pagar.'
                      else ' Você pode pagar na barbearia.' end;
        n_m := n_m + ag_app_por(c.barbearia_id, r.chave, v_tipo, null,
          r.chave || '|' || r.vencimento || '|' || coalesce(r.competencia::text, ''),
          'mens:' || v_tipo || ':' || r.chave || ':' || r.vencimento,
          v_tit, v_txt, '/?pagar=1', 'mens', now(),
          (v_hoje + time '21:00') at time zone 'America/Sao_Paulo');
      end loop;
    end if;
    exception when others then raise warning 'ag_app_tick mensalidade: %', sqlerrm;
    end;
  end loop;
  -- o que o painel ou o cliente desligou não sai (nem acorda a função)
  perform ag_app_anular_desligados();
  -- acorda a função quando há aviso para sair (ou um que ficou preso)
  if exists(select 1 from ag_app_fila where status = 'pendente' and enviar_em <= now())
     or exists(select 1 from ag_app_fila where status = 'enviando' and pego_em < now() - interval '2 minutes') then
    perform ag_push_acordar(); v_acordou := true;
  end if;
  return jsonb_build_object('lembretes', n_l, 'vespera', n_v, 'mensalidade', n_m, 'acordou', v_acordou);
end; $$;

create or replace function ag_x_clube_msgs(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare c ag_wa_config;
begin
  select * into c from ag_wa_config where barbearia_id = b;
  return jsonb_build_object('ok', true,
    'config', jsonb_build_object(
      'cobranca_antes', coalesce(c.cobranca_antes, 3), 'cobranca_no_dia', coalesce(c.cobranca_no_dia, true),
      'cobranca_depois', coalesce(c.cobranca_depois, 3), 'cobranca_pula_cartao', coalesce(c.cobranca_pula_cartao, true),   -- 068
      'cobranca_hora', to_char(coalesce(c.cobranca_hora, '10:00'::time), 'HH24:MI')),
    'whatsapp', jsonb_build_object(
      'conectado', coalesce(c.instancia is not null and c.token is not null
                            and coalesce(c.status_conexao, '') not in ('desconectado', 'erro'), false),
      'ligado', coalesce(c.ligado, false), 'modo_teste', coalesce(c.modo_teste, true),
      'janela_ini', to_char(coalesce(c.janela_ini, '08:00'::time), 'HH24:MI'),
      'janela_fim', to_char(coalesce(c.janela_fim, '20:00'::time), 'HH24:MI')),
    'textos', (select jsonb_agg(jsonb_build_object('tipo', t, 'nome', ag_wa_nome_tipo(t), 'texto', ag_wa_texto(c, t),
                                                    'padrao', ag_wa_padrao(t),
                                                    'mudou', coalesce(btrim(c.textos->>t), '') <> '') order by o)
                 from unnest(array['cobranca_antes','cobranca_dia','cobranca_atraso','clube_recusa']) with ordinality u(t, o)),
    'assinantes', (select jsonb_build_object(
        'cartao_la', count(*) filter (where s.cartao_la),   -- 068
        'manual', count(*) filter (where s.cobranca = 'manual'),
        'agenda_servico', count(*) filter (where s.cobranca is distinct from 'manual'),
        -- 033: cobrança manual que veio da lista do Agenda Serviço: fora das cobranças automáticas até ligar "importados_online"
        'importados', count(*) filter (where s.cobranca = 'manual' and s.imp_lote is not null
                                         and not coalesce((select g.importados_online from ag_pag_config g where g.barbearia_id = b), false)))
      from ag_assinantes s where s.barbearia_id = b and not s.excluido and s.status in ('ativo', 'inadimplente')),
    -- mensagens do clube que saíram hoje (lembrete, cobranças e cartão recusado)
    'hoje', (select count(*) from ag_wa_saida s
              where s.barbearia_id = b and s.tipo in ('cobranca_antes','cobranca_dia','cobranca_atraso','clube_recusa')
                and s.status in ('enviando','enviado','entregue','lido')
                and s.enviado_em >= ag_hoje()::timestamp at time zone 'America/Sao_Paulo'));
end; $$;

create or replace function ag_x_clube_msgs_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare c ag_wa_config; v_antes int; v_depois int; v_dia boolean; v_hora time; v_txt jsonb; k text; v text;
begin
  insert into ag_wa_config(barbearia_id) values (b) on conflict (barbearia_id) do nothing;
  select * into c from ag_wa_config where barbearia_id = b for update;
  v_antes := c.cobranca_antes; v_depois := c.cobranca_depois; v_dia := c.cobranca_no_dia; v_hora := c.cobranca_hora;
  v_txt := coalesce(c.textos, '{}'::jsonb);
  if d ? 'cobranca_antes' then
    if coalesce(d->>'cobranca_antes', '') !~ '^[0-9]{1,2}$' or (d->>'cobranca_antes')::int > 15 then
      return jsonb_build_object('ok', false, 'motivo', 'cobranca_antes'); end if;
    v_antes := (d->>'cobranca_antes')::int;
  end if;
  if d ? 'cobranca_depois' then
    if coalesce(d->>'cobranca_depois', '') !~ '^[0-9]{1,2}$' or (d->>'cobranca_depois')::int > 30 then
      return jsonb_build_object('ok', false, 'motivo', 'cobranca_depois'); end if;
    v_depois := (d->>'cobranca_depois')::int;
  end if;
  if d ? 'cobranca_no_dia' then
    if jsonb_typeof(d->'cobranca_no_dia') is distinct from 'boolean' then
      return jsonb_build_object('ok', false, 'motivo', 'cobranca_no_dia'); end if;
    v_dia := (d->>'cobranca_no_dia')::boolean;
  end if;
  if d ? 'cobranca_pula_cartao' then   -- 068
    if jsonb_typeof(d->'cobranca_pula_cartao') is distinct from 'boolean' then
      return jsonb_build_object('ok', false, 'motivo', 'cobranca_pula_cartao'); end if;
  end if;
  if d ? 'cobranca_hora' then
    if coalesce(d->>'cobranca_hora', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:00)?$' then
      return jsonb_build_object('ok', false, 'motivo', 'cobranca_hora'); end if;
    v_hora := (d->>'cobranca_hora')::time;
    -- dentro do horário de envio do WhatsApp: depois do fim, as mensagens do dia não sairiam mais
    if v_hora < c.janela_ini or v_hora >= c.janela_fim then
      return jsonb_build_object('ok', false, 'motivo', 'cobranca_hora_janela',
        'janela_ini', to_char(c.janela_ini, 'HH24:MI'), 'janela_fim', to_char(c.janela_fim, 'HH24:MI')); end if;
  end if;
  if d ? 'textos' then
    if jsonb_typeof(d->'textos') is distinct from 'object' then return jsonb_build_object('ok', false, 'motivo', 'texto'); end if;
    for k in select jsonb_object_keys(d->'textos') loop
      -- aqui só os textos do clube; os outros ficam na tela do WhatsApp
      continue when not (k = any(array['cobranca_antes','cobranca_dia','cobranca_atraso','clube_recusa']));
      if jsonb_typeof(d->'textos'->k) not in ('string', 'null') then return jsonb_build_object('ok', false, 'motivo', 'texto'); end if;
      v := btrim(coalesce(d->'textos'->>k, ''));
      if length(v) > 1000 then return jsonb_build_object('ok', false, 'motivo', 'texto_longo'); end if;
      if v = '' or v = ag_wa_padrao(k) then v_txt := v_txt - k; else v_txt := v_txt || jsonb_build_object(k, v); end if;
    end loop;
  end if;
  update ag_wa_config set cobranca_antes = v_antes, cobranca_depois = v_depois, cobranca_no_dia = v_dia,
         cobranca_hora = v_hora, textos = v_txt,
         cobranca_pula_cartao = coalesce((d->>'cobranca_pula_cartao')::boolean, c.cobranca_pula_cartao), atualizado_em = now()
   where barbearia_id = b;
  return jsonb_build_object('ok', true, 'cobranca_antes', v_antes, 'cobranca_no_dia', v_dia,
                            'cobranca_depois', v_depois, 'cobranca_hora', to_char(v_hora, 'HH24:MI'));
end; $$;

create or replace function ag_x_assinantes(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare q text := nullif(btrim(coalesce(d->>'busca','')),''); dg text; v_st text := nullif(d->>'status',''); v jsonb;
  v_vm jsonb;   -- vencidas por contrato (chave -> quantidade), calculado uma vez só
  v_at jsonb;   -- só as vencidas há mais dias que a carência: é o que conta como atraso
  v_car int := coalesce((select g.atraso_carencia from ag_config g where g.barbearia_id = b), 0);
begin
  dg := regexp_replace(coalesce(q,''), '\D', '', 'g');
  select coalesce(jsonb_object_agg(z.chave, z.n), '{}'::jsonb),
         coalesce(jsonb_object_agg(z.chave, z.na) filter (where z.na > 0), '{}'::jsonb)
    into v_vm, v_at
    from (select c.chave, count(*) n, count(*) filter (where c.vencimento < ag_hoje() - v_car) na
            from ag_cob_ciclos(b, ag_hoje() - 400, ag_hoje() - 1) c
           where c.status = 'vencida' group by c.chave) z;
  select coalesce(jsonb_agg(z.j order by z.nm), '[]'::jsonb) into v from (
    select lower(coalesce(a.nome,'')) nm, jsonb_build_object('chave',a.telefone_chave,'nome',a.nome,'telefone',a.telefone,
      'fones',(select count(*) from ag_assinante_fones f where f.assinante_id = a.id),
      'plano_id',a.plano_id,'plano',coalesce(p.nome,a.plano),'valor',a.valor,'valor_mensal',coalesce(a.valor,p.preco),
      'cortesia',coalesce(a.valor,p.preco,0) = 0,
      'dia_vencimento',a.dia_vencimento,'desde',a.desde,'status',a.status,'obs',a.obs,
      'recorrencia',a.recorrencia,'cobranca',a.cobranca,'forma_pagamento',a.forma_pagamento,'qtd_cobrancas',a.qtd_cobrancas,
      'pausado_desde',a.pausado_desde,'cancelado_em',a.cancelado_em,'importado',a.importado,'cartao_la',a.cartao_la,
      'vencidas', coalesce((v_vm->>a.telefone_chave)::int, 0), 'atrasado', v_at ? a.telefone_chave,
      'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(ag_chaves_plano(b, a.telefone_chave))
                     and g.is_clube and g.status = 'confirmado' and g.data >= ag_hoje() and g.data < ag_hoje() + 7),
      'ultimo_receb', (select max(r.data) from ag_clube_receb r where r.barbearia_id = b and r.assinante_chave = a.telefone_chave)) j
      from ag_assinantes a left join ag_planos p on p.id = a.plano_id
     where a.barbearia_id = b and not a.excluido
       and (v_st is null
            or (v_st = 'inadimplente' and (a.status = 'inadimplente' or (a.status = 'ativo' and v_at ? a.telefone_chave)))
            or (v_st = 'ativo' and a.status = 'ativo' and not v_at ? a.telefone_chave)
            or (v_st = 'cortesia' and a.status in ('ativo','inadimplente') and coalesce(a.valor,p.preco,0) = 0)   -- 040
            or (v_st = 'cartao_la' and a.cartao_la and a.status <> 'cancelado')   -- 068
            or (v_st not in ('ativo','inadimplente','cortesia','cartao_la') and a.status = v_st))
       and (q is null or a.nome ilike '%' || q || '%'
            or (length(dg) >= 8 and right(a.telefone_chave, 8) = right(dg, 8))
            or (length(dg) between 4 and 7 and a.telefone_chave like '%' || dg || '%')
            or exists(select 1 from ag_assinante_fones f where f.assinante_id = a.id
                         and (f.nome ilike '%' || q || '%'
                              or (length(dg) >= 8 and right(f.telefone_chave, 8) = right(dg, 8))
                              or (length(dg) between 4 and 7 and f.telefone_chave like '%' || dg || '%'))))
     order by lower(coalesce(a.nome,'')) limit 1500) z;
  return jsonb_build_object('ok', true, 'itens', v,
    'resumo', (select jsonb_build_object(
        'ativos', count(*) filter (where a2.status = 'ativo' and not v_at ? a2.telefone_chave),
        'inadimplentes', count(*) filter (where a2.status = 'inadimplente' or (a2.status = 'ativo' and v_at ? a2.telefone_chave)),
        'pausados', count(*) filter (where a2.status = 'pausado'),
        'cancelados', count(*) filter (where a2.status = 'cancelado'),
        'cortesias', count(*) filter (where a2.status in ('ativo','inadimplente') and coalesce(a2.valor, p2.preco, 0) = 0),
        'cartao_la', count(*) filter (where a2.cartao_la and a2.status <> 'cancelado'),   -- 068
        'mensal', coalesce(sum(coalesce(a2.valor, p2.preco)) filter (where a2.status = 'ativo' and not v_at ? a2.telefone_chave), 0))
      from ag_assinantes a2 left join ag_planos p2 on p2.id = a2.plano_id
     where a2.barbearia_id = b and not a2.excluido));
end; $$;

create or replace function ag_x_assinante(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := nullif(d->>'chave',''); a record; v_chs text[]; v_hoje date := ag_hoje(); v_agora timestamp := ag_agora();
  v_de date := coalesce(ag_cob_data(d->>'de'), ag_mes(ag_hoje()));
  v_ate date := coalesce(ag_cob_data(d->>'ate'), (ag_mes(ag_hoje()) + interval '1 month' - interval '1 day')::date);
  v_uso jsonb; v_serv jsonb; v_cob jsonb; v_at jsonb; v_receb numeric; v_prev numeric; v_min numeric; v_feitas int;
  v_pad boolean := ag_clube_horas_padrao(b);   -- 048
begin
  if v_ate < v_de or v_ate - v_de > 731 then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  select s.*, coalesce(p.nome, s.plano) plano_nome, p.preco plano_preco into a
    from ag_assinantes s left join ag_planos p on p.id = s.plano_id
   where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido;
  if not found then return jsonb_build_object('ok',false,'motivo','assinante'); end if;
  v_chs := ag_chaves_plano(b, v_ch);

  with g as (
    select g.id, g.data, sum(ag_clube_min(v_pad, i.duracao_min, sv.duracao_min)) mins   -- 048
      from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
      left join ag_servicos sv on sv.id = i.servico_id
     where g.barbearia_id = b and g.cliente_chave = any(v_chs) and g.data between v_de and v_ate and i.is_clube
       and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))
       and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
     group by g.id, g.data
  ), gap as (
    select x.data - lag(x.data) over (order by x.data) dias from (select distinct data from g) x
  )
  select jsonb_build_object('minutos', coalesce(sum(g.mins), 0), 'atendimentos', count(*),
           'retorno_dias', (select round(avg(gap.dias)::numeric, 1) from gap where gap.dias is not null))
    into v_uso from g;
  v_min := (v_uso->>'minutos')::numeric;
  select coalesce(sum(r.valor), 0) into v_receb from ag_clube_receb r
   where r.barbearia_id = b and r.assinante_chave = v_ch and r.data between v_de and v_ate;
  select coalesce(sum(c.valor), 0) into v_prev from ag_cob_ciclos(b, v_de, v_ate, v_ch) c where c.status <> 'cancelada';
  v_uso := v_uso || jsonb_build_object('recebido', v_receb, 'previsto', v_prev,
    'valor_hora', case when v_min > 0 then round(v_receb / (v_min / 60.0), 2) else 0 end,
    'valor_hora_previsto', case when v_min > 0 then round(v_prev / (v_min / 60.0), 2) else 0 end,
    'semanas', greatest(1, round((v_ate - v_de + 1) / 7.0, 1)));

  select coalesce(jsonb_agg(jsonb_build_object('nome', z.nome, 'qtd', z.n) order by z.n desc, z.nome), '[]'::jsonb) into v_serv
    from (select i.nome, count(*) n from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.cliente_chave = any(v_chs) and g.data between v_de and v_ate and i.is_clube
             and not (v_pad and ag_clube_sem_nome(g.imp_mes_id, i.servico_id, i.nome))   -- 048
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome) z;

  -- cobranças: até 2 anos para trás e os próximos 2 meses
  select coalesce(jsonb_agg(to_jsonb(z) order by z.vencimento desc), '[]'::jsonb) into v_cob
    from (select * from ag_cob_ciclos(b, greatest(coalesce(a.desde, v_hoje), v_hoje - 730), v_hoje + 62, v_ch) c
           order by c.vencimento desc limit 40) z;
  select count(*) into v_feitas from ag_cob_ciclos(b, coalesce(a.desde, v_hoje), v_hoje, v_ch) c where c.tipo = 'mensalidade';

  select coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'data', z.data, 'inicio', to_char(z.inicio, 'HH24:MI'),
           'fim', to_char(z.fim, 'HH24:MI'), 'status', z.status, 'is_clube', z.is_clube, 'barbeiro', z.barbeiro, 'servicos', z.servicos, 'cliente', z.cliente)
           order by z.data desc, z.inicio desc), '[]'::jsonb) into v_at
    from (select g.id, g.data, g.inicio, g.fim, g.status, g.is_clube, coalesce(br.apelido, br.nome) barbeiro,
                 g.cliente_nome cliente,
                 (select string_agg(i.nome, ' + ' order by i.tipo desc, i.nome) from ag_agendamento_servicos i where i.agendamento_id = g.id) servicos
            from ag_agendamentos g join ag_barbeiros br on br.id = g.barbeiro_id
           where g.barbearia_id = b and g.cliente_chave = any(v_chs)
           order by g.data desc, g.inicio desc limit 40) z;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate, 'hoje', v_hoje,
    'assinante', jsonb_build_object('chave', a.telefone_chave, 'nome', a.nome, 'telefone', a.telefone, 'plano_id', a.plano_id,
       'plano', a.plano_nome, 'valor', a.valor, 'valor_mensal', coalesce(a.valor, a.plano_preco), 'dia_vencimento', a.dia_vencimento,
       'cortesia', coalesce(a.valor, a.plano_preco, 0) = 0, 'cortesia_desde', a.cortesia_desde,
       'desde', a.desde, 'status', a.status, 'atrasado', (ag_atraso(b, a.telefone_chave) is not null), 'obs', a.obs, 'recorrencia', a.recorrencia, 'cobranca', a.cobranca,
       'forma_pagamento', a.forma_pagamento, 'qtd_cobrancas', a.qtd_cobrancas, 'pausado_desde', a.pausado_desde,
       'limite_clube', a.limite_clube, 'cartao_la', a.cartao_la,   -- 067
       'cancelado_em', a.cancelado_em, 'importado', a.importado, 'cobrancas_feitas', v_feitas,
       'clube_7d', (select count(*) from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = any(v_chs)
                     and g.is_clube and g.status = 'confirmado' and g.data >= v_hoje and g.data < v_hoje + 7)),
    'uso', v_uso, 'servicos', v_serv, 'cobrancas', v_cob, 'atendimentos', v_at,
    'fones', (select coalesce(jsonb_agg(jsonb_build_object('nome', f.nome, 'telefone', f.telefone,
                'chave', f.telefone_chave) order by f.criado_em), '[]'::jsonb)
                from ag_assinante_fones f where f.assinante_id = a.id));
end; $$;

-- painel, ficha do assinante: d = {chave, tem: true|false}
create or replace function ag_x_assinante_cartao(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  if jsonb_typeof(d->'tem') is distinct from 'boolean' then return jsonb_build_object('ok', false, 'motivo', 'dados'); end if;
  update ag_assinantes set cartao_la = (d->>'tem')::boolean
   where barbearia_id = b and telefone_chave = nullif(d->>'chave', '') and not excluido;
  if not found then return jsonb_build_object('ok', false, 'motivo', 'assinante'); end if;
  return jsonb_build_object('ok', true, 'tem', (d->>'tem')::boolean);
end; $$;
select ag_acao_nova('assinante_cartao', 'acesso', '{clube}', p_nota => '068 cartão cadastrado no Agenda Serviço');
revoke all on function ag_cob_pula_cartao(uuid, text), ag_assin_volta(), ag_wa_cobrancas(uuid), ag_x_clube_msgs(uuid, jsonb),
  ag_x_clube_msgs_salvar(uuid, jsonb), ag_x_assinantes(uuid, jsonb), ag_x_assinante(uuid, jsonb),
  ag_x_assinante_cartao(uuid, jsonb) from public, anon, authenticated;
