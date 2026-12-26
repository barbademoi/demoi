-- ============================================================================
-- 046: MENSALIDADE DO CLUBE: VENCIMENTO NA COMANDA E TAXA DA FORMA DE PAGAMENTO
--
-- 1. A comanda do assinante mostra o dia do vencimento do plano (a próxima mensalidade que
--    ainda não foi recebida) e deixa receber adiantado. O painel já pede a ficha do cliente
--    ao abrir a comanda; ela passa a trazer o plano e a próxima mensalidade ('plano').
-- 2. Ao receber uma mensalidade com uma forma de pagamento, a taxa da forma fica guardada no
--    recebimento, pelo mesmo critério da comanda (valor x taxa da forma), entra em "Taxas"
--    no Relatório e sai do "Fica pra casa". O Relatório mostra as mensalidades por forma.
--
-- O que foi recebido antes desta migração fica com taxa zero: nada é recalculado.
-- O valor do clube que vai para os profissionais (valor-hora) não muda: a taxa não sai dele.
-- Nenhuma mensagem é enviada.
-- ============================================================================

-- ---------------------------------------------------------------- 1. taxa no recebimento do clube
alter table ag_clube_receb add column if not exists taxa_pct numeric not null default 0;
alter table ag_clube_receb add column if not exists taxa_valor numeric not null default 0;

-- taxa (%) de uma forma de pagamento, pelo id ou pelo nome (sem diferença de maiúscula); 0 se não existe
create or replace function ag_forma_taxa(b uuid, p_nome text, p_id uuid default null) returns numeric
language sql stable set search_path = public as $$
  select coalesce((select f.taxa_pct from ag_formas_pagamento f
                    where f.barbearia_id = b
                      and (f.id = p_id or lower(btrim(f.nome)) = lower(btrim(coalesce(p_nome, ''))))
                    order by (f.id is not distinct from p_id) desc, f.ativo desc, f.ordem limit 1), 0)
$$;

-- ---------------------------------------------------------------- 2. receber a cobrança guarda a taxa da forma
create or replace function ag_x_cobranca_pagar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r ag_cobrancas; v_dt date := coalesce(ag_cob_data(d->>'data'), ag_hoje());
  v_fn text := nullif(btrim(coalesce(d->>'forma_nome','')),''); v_rid uuid;
  v_pct numeric := 0; v_tx numeric := 0;   -- 046: taxa da forma de pagamento
begin
  if v_dt > ag_hoje() then return jsonb_build_object('ok',false,'motivo','data_futura'); end if;
  r := ag_cob_achar(b, d);
  if r.status = 'paga' then raise exception 'motivo:ja_paga'; end if;
  if r.status = 'cancelada' then raise exception 'motivo:cobranca_cancelada'; end if;
  if r.valor > 0 then
    -- 046: mesmo critério da comanda: valor x taxa da forma
    v_pct := ag_forma_taxa(b, v_fn, nullif(d->>'forma_id','')::uuid);
    v_tx := round(r.valor * v_pct / 100, 2);
    insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, taxa_pct, taxa_valor, descricao)
    values (b, v_dt, r.valor, r.assinante_chave, v_fn, v_pct, v_tx,
            coalesce(r.descricao, case when r.tipo = 'mensalidade' then 'Mensalidade ' || to_char(r.competencia, 'MM/YYYY') else 'Cobrança avulsa' end))
    returning id into v_rid;
  end if;
  update ag_cobrancas c set status = 'paga', pago_em = v_dt, forma_nome = v_fn, receb_id = v_rid where c.id = r.id;
  return jsonb_build_object('ok', true, 'id', r.id, 'receb_id', v_rid, 'taxa_pct', v_pct, 'taxa_valor', v_tx);
end; $$;

-- ---------------------------------------------------------------- 3. recebimento lançado à mão também
create or replace function ag_x_clube_receb_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_val numeric := round(coalesce(nullif(d->>'valor','')::numeric, 0), 2); v_ch text; v_id uuid;
  v_pct numeric := ag_forma_taxa(b, d->>'forma_nome', nullif(d->>'forma_id','')::uuid);   -- 046
begin
  if v_val <= 0 then return jsonb_build_object('ok',false,'motivo','valor'); end if;
  if nullif(btrim(coalesce(d->>'telefone','')),'') is not null then
    v_ch := ag_chave(d->>'telefone');
    if length(v_ch) < 10 then return jsonb_build_object('ok',false,'motivo','telefone_invalido'); end if;
  else
    v_ch := nullif(d->>'assinante_chave','');
  end if;
  insert into ag_clube_receb(barbearia_id, data, valor, assinante_chave, forma_nome, taxa_pct, taxa_valor, descricao)
  values(b, coalesce(nullif(d->>'data','')::date, ag_hoje()), v_val, v_ch, nullif(d->>'forma_nome',''),
         v_pct, round(v_val * v_pct / 100, 2),
         nullif(btrim(coalesce(d->>'descricao','')),''))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id, 'taxa_pct', v_pct, 'taxa_valor', round(v_val * v_pct / 100, 2));
end; $$;

-- ---------------------------------------------------------------- 4. lista de recebimentos mostra a taxa
create or replace function ag_x_clube_receb(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
        v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
begin
  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'data',r.data,'valor',r.valor,'assinante_chave',r.assinante_chave,
                 'assinante',(select s.nome from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = r.assinante_chave limit 1),
                 'forma_nome',r.forma_nome,'descricao',r.descricao,'taxa_pct',r.taxa_pct,'taxa_valor',r.taxa_valor,
                 'cobranca', exists(select 1 from ag_cobrancas c where c.barbearia_id = b and c.receb_id = r.id)) order by r.data desc, r.criado_em desc)
               from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate), '[]'::jsonb),
    'total', (select coalesce(sum(r.valor),0) from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate),
    'taxas', (select coalesce(sum(r.taxa_valor),0) from ag_clube_receb r where r.barbearia_id = b and r.data between v_de and v_ate));
end; $$;

-- ---------------------------------------------------------------- 5. Relatório: taxa das mensalidades em "Taxas" e mensalidades por forma
create or replace function ag_x_relatorio(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare
  v_de date := coalesce(nullif(d->>'de','')::date, date_trunc('month', ag_hoje())::date);
  v_ate date := coalesce(nullif(d->>'ate','')::date, ag_hoje());
  v_agora timestamp := ag_agora();
  v_reg numeric; v_as numeric; v_pool numeric; v_horas numeric; v_vh numeric; v_cp jsonb;
  v_serv numeric; v_prod numeric; v_taxas numeric; v_com numeric;
  v_tx_cl numeric; v_formas_cl jsonb;   -- 046: taxa das mensalidades do clube
  v_barbs jsonb; v_formas jsonb; v_top jsonb; v_cont jsonb;
begin
  if v_ate < v_de then return jsonb_build_object('ok',false,'motivo','periodo'); end if;
  -- 032: as horas de clube das comandas do Agenda Serviço contam; o dinheiro do clube daquele mês
  -- (página 1 do relatório de lá) entra junto, proporcional às horas de clube do período.
  -- 033: recebimento lançado num dia que veio do Agenda Serviço já está nesse valor: não soma de novo
  v_cp := ag_clube_pool(b, v_de, v_ate);
  v_reg := (v_cp->>'registrado')::numeric;
  v_as := (v_cp->>'agenda_servico')::numeric;
  v_pool := coalesce(nullif(d->>'clube_recebido','')::numeric, (v_cp->>'valor')::numeric);

  select coalesce(sum(i.duracao_min),0) / 60.0 into v_horas
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and i.is_clube
     and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora));
  v_vh := case when v_horas > 0 then v_pool / v_horas else 0 end;

  select coalesce(sum(i.valor_final),0) into v_serv
    from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
   where g.barbearia_id = b and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube;
  select coalesce(sum(valor_final),0) into v_prod from ag_vendas_produtos where barbearia_id = b and data between v_de and v_ate;
  select coalesce(sum(taxa_valor),0) into v_taxas from ag_pagamentos where barbearia_id = b and data between v_de and v_ate;
  select coalesce(sum(taxa_valor),0) into v_tx_cl from ag_clube_receb where barbearia_id = b and data between v_de and v_ate;

  select coalesce(jsonb_agg(jsonb_build_object(
      'barbeiro_id', x.id, 'nome', coalesce(x.apelido, x.nome), 'ativo', x.ativo,
      'atendimentos', x.atend, 'servicos', x.serv, 'comissao_servicos', x.com_serv,
      'produtos', x.prod, 'comissao_produtos', x.com_prod,
      'horas_clube', round(x.horas, 2), 'fatia_clube', round(x.horas * v_vh, 2), 'pct_clube', x.pct_clube,
      'comissao_clube', round(x.horas * v_vh * x.pct_clube / 100, 2),
      'total_comissao', round(x.com_serv + x.com_prod + x.horas * v_vh * x.pct_clube / 100, 2))
      order by (x.serv + x.prod + x.horas * v_vh) desc, x.ordem), '[]'::jsonb) into v_barbs
  from (
    select br.id, br.nome, br.apelido, br.ativo, br.ordem, br.comissao_clube pct_clube,
      (select count(*) from ag_agendamentos g where g.barbeiro_id = br.id and g.data between v_de and v_ate
          and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) atend,
      (select coalesce(sum(i.valor_final),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) serv,
      (select coalesce(sum(i.comissao_valor),0) from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and g.status = 'concluido' and not i.is_clube) com_serv,
      (select coalesce(sum(v.valor_final),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) prod,
      (select coalesce(sum(v.comissao_valor),0) from ag_vendas_produtos v where v.barbeiro_id = br.id and v.data between v_de and v_ate) com_prod,
      (select coalesce(sum(i.duracao_min),0) / 60.0 from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
          where g.barbeiro_id = br.id and g.data between v_de and v_ate and i.is_clube
            and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))) horas
      from ag_barbeiros br where br.barbearia_id = b
  ) x
  where x.ativo or x.atend > 0 or x.serv > 0 or x.prod > 0 or x.horas > 0;
  select coalesce(sum((e->>'total_comissao')::numeric),0) into v_com from jsonb_array_elements(v_barbs) e;

  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma_nome,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc), '[]'::jsonb) into v_formas
    from (select forma_nome, sum(valor) v, sum(taxa_valor) t, count(*) n from ag_pagamentos
           where barbearia_id = b and data between v_de and v_ate group by forma_nome) z;
  -- 046: mensalidades e outros recebimentos do clube lançados no período, por forma de pagamento
  select coalesce(jsonb_agg(jsonb_build_object('forma',z.forma,'valor',z.v,'taxa',z.t,'liquido',z.v - z.t,'qtd',z.n)
         order by z.v desc, z.forma), '[]'::jsonb) into v_formas_cl
    from (select coalesce(nullif(btrim(forma_nome), ''), 'Sem forma') forma, sum(valor) v, sum(taxa_valor) t, count(*) n
            from ag_clube_receb where barbearia_id = b and data between v_de and v_ate group by 1) z;

  select coalesce(jsonb_agg(jsonb_build_object('nome',z.nome,'qtd',z.n,'valor',z.v,'clube',z.cl) order by z.n desc, z.v desc), '[]'::jsonb)
    into v_top
    from (select i.nome, count(*) n, coalesce(sum(i.valor_final),0) v, bool_or(i.is_clube) cl
            from ag_agendamentos g join ag_agendamento_servicos i on i.agendamento_id = g.id
           where g.barbearia_id = b and g.data between v_de and v_ate
             and (g.status = 'concluido' or (g.status = 'confirmado' and (g.data + g.fim) <= v_agora))
           group by i.nome order by count(*) desc limit 15) z;

  select jsonb_build_object(
     'total', count(*),
     'concluidos', count(*) filter (where g.status = 'concluido'),
     'confirmados', count(*) filter (where g.status = 'confirmado'),
     'cancelados', count(*) filter (where g.status = 'cancelado'),
     'faltas', count(*) filter (where g.status = 'nao_compareceu'),
     'pelo_site', count(*) filter (where g.origem = 'site'),
     'pelo_painel', count(*) filter (where g.origem = 'painel'),
     'do_agenda_servico', count(*) filter (where g.origem = 'agenda_servico'),
     'clube', count(*) filter (where g.is_clube and g.status in ('confirmado','concluido')),
     'fila', (select count(*) from ag_fila_espera f where f.barbearia_id = b
                and (f.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate),
     'novos_clientes', (select count(*) from ag_clientes cl where cl.barbearia_id = b
                and cl.lista_id is null   -- 045: quem veio da lista do Agenda Serviço não é cliente novo
                and (cl.criado_em at time zone 'America/Sao_Paulo')::date between v_de and v_ate))
    into v_cont from ag_agendamentos g where g.barbearia_id = b and g.data between v_de and v_ate;

  return jsonb_build_object('ok', true, 'de', v_de, 'ate', v_ate,
    'bruto', v_serv + v_prod + v_pool, 'servicos', v_serv, 'produtos', v_prod,
    'clube', jsonb_build_object('registrado', v_reg, 'coberto', (v_cp->>'coberto')::numeric, 'agenda_servico', v_as, 'usado', v_pool, 'horas', round(v_horas, 2), 'valor_hora', round(v_vh, 2)),
    'taxas', v_taxas + v_tx_cl, 'taxas_comandas', v_taxas, 'taxas_clube', v_tx_cl,
    'comissoes', v_com, 'casa', v_serv + v_prod + v_pool - v_com - v_taxas - v_tx_cl,
    'barbeiros', v_barbs, 'formas', v_formas, 'formas_clube', v_formas_cl, 'top_servicos', v_top, 'contagem', v_cont,
    'desconta_taxa', (select comissao_desconta_taxa from ag_config where barbearia_id = b));
end; $$;

-- ---------------------------------------------------------------- 6. ficha do cliente (a comanda pede): plano e próxima mensalidade
create or replace function ag_x_cliente(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_ch text := d->>'chave'; cl ag_clientes; v_lim int;
begin
  select * into cl from ag_clientes where barbearia_id = b and chave = v_ch;
  if cl.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  select c.cancel_em_cima_min into v_lim from ag_config c where c.barbearia_id = b;
  v_lim := coalesce(v_lim, 120);
  return jsonb_build_object('ok', true, 'cliente', to_jsonb(cl),
    'assinante', (select to_jsonb(s) || jsonb_build_object('plano_nome', pl.nome)
                    from ag_assinantes s left join ag_planos pl on pl.id = s.plano_id
                   where s.barbearia_id = b and s.telefone_chave = ag_titular(b, v_ch) and not s.excluido limit 1),
    -- 046: plano do clube e a próxima mensalidade ainda não recebida (a comanda mostra o vencimento)
    'plano', (select jsonb_build_object('chave', s.telefone_chave, 'nome', coalesce(pl.nome, s.plano), 'status', s.status,
                       'valor', coalesce(s.valor, pl.preco, 0), 'cortesia', coalesce(s.valor, pl.preco, 0) = 0,
                       'proxima', (select jsonb_build_object('competencia', c.competencia, 'vencimento', c.vencimento,
                                                             'valor', c.valor, 'status', c.status)
                                     from ag_cob_ciclos(b, ag_hoje() - 400, ag_hoje() + 400, s.telefone_chave) c
                                    where c.tipo = 'mensalidade' and c.status in ('aberta','vencida','externa')
                                    order by c.vencimento limit 1))
                from ag_assinantes s left join ag_planos pl on pl.id = s.plano_id
               where s.barbearia_id = b and s.telefone_chave = ag_titular(b, v_ch)
                 and not s.excluido and s.status <> 'cancelado' limit 1),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'data',g.data,'inicio',to_char(g.inicio,'HH24:MI'),
          'status',g.status,'barbeiro',coalesce(br.apelido,br.nome),'total',g.total,'is_clube',g.is_clube,
          'cancelado_por',g.cancelado_por,'cancelado_em',g.cancelado_em,'remarcacoes',g.remarcacoes,
          'em_cima',(g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'
                     and ag_cli_em_cima(g.data, g.inicio, g.cancelado_em, v_lim)),
          'servicos',(select string_agg(i.nome, ' + ' order by i.tipo desc) from ag_agendamento_servicos i where i.agendamento_id = g.id))
          order by g.data desc, g.inicio desc)
        from (select * from ag_agendamentos a2 where a2.barbearia_id = b and a2.cliente_chave = v_ch
               order by a2.data desc, a2.inicio desc limit 60) g
        left join ag_barbeiros br on br.id = g.barbeiro_id), '[]'::jsonb),
    'contagem', (select jsonb_build_object(
          'atendimentos', count(*) filter (where g.status = 'concluido' or (g.status = 'confirmado' and g.data < ag_hoje())),
          'agendados',    count(*) filter (where g.status = 'confirmado' and g.data >= ag_hoje()),
          'faltas',       count(*) filter (where g.status = 'nao_compareceu'),
          'cancelamentos', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'),
          'em_cima_da_hora', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'
                                       and ag_cli_em_cima(g.data, g.inicio, g.cancelado_em, v_lim)),
          'cancelados_barbearia', count(distinct ag_cli_ref(g.recorrencia_id, g.id, g.cancelado_em))
                             filter (where g.status = 'cancelado' and g.cancelado_por = 'barbearia'),
          'remarcacoes',  coalesce(sum(g.remarcacoes), 0),
          'ultima_falta', max(g.data) filter (where g.status = 'nao_compareceu'),
          'ultimo_cancelamento', max(g.data) filter (where g.status = 'cancelado' and g.cancelado_por is distinct from 'barbearia'),
          'em_cima_min',  v_lim)
        from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = v_ch),
    'gasto', (select coalesce(sum(p.valor),0) from ag_pagamentos p join ag_agendamentos g3 on g3.id = p.agendamento_id
               where g3.barbearia_id = b and g3.cliente_chave = v_ch),
    'titular', case when ag_titular(b, v_ch) <> v_ch then
                 (select x.nome from ag_assinantes x where x.barbearia_id = b and x.telefone_chave = ag_titular(b, v_ch)) end,
    'credito', ag_cred_info(b, v_ch),
    'creditos', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'valor', k.valor, 'saldo', k.saldo,
        'expira_em', k.expira_em, 'origem', k.origem, 'criado_em', k.criado_em, 'obs', k.obs,
        'reembolso_forma', k.reembolso_forma, 'reembolsado_em', k.reembolsado_em,
        'status', case when k.status = 'aberto' and k.expira_em < ag_hoje() then 'vencido' else k.status end)
        order by k.criado_em desc)
      from ag_creditos k where k.barbearia_id = b and k.cliente_chave = v_ch), '[]'::jsonb),
    'a_receber', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'data', g.data, 'valor', g.a_receber,
        'servicos', coalesce(ag_n_servicos(g.id), '')) order by g.data)
      from ag_agendamentos g where g.barbearia_id = b and g.cliente_chave = v_ch
       and g.status = 'concluido' and g.a_receber > 0), '[]'::jsonb));
end; $$;

-- ---------------------------------------------------------------- 7. equipe sem "Clientes" também recebe o plano na comanda
create or replace function ag_adm_filtrar(b uuid, u jsonb, p_acao text, d jsonb, r jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare v_barb uuid := nullif(u->>'barbeiro_id', '')::uuid;
        v_todos boolean := ag_pode(u, 'agenda_todos');
        v_casa boolean := ag_pode(u, 'relatorios') or ag_pode(u, 'caixa');
        v_fat boolean := ag_pode(u, 'faturamento');
        v_data date; x jsonb;
begin
  if r is null or jsonb_typeof(r) <> 'object' or r->'ok' = 'false'::jsonb then return r; end if;
  if p_acao = 'dados' then
    r := r || jsonb_build_object('eu', jsonb_build_object('papel', u->>'papel', 'nome', u->>'nome',
              'barbeiro_id', u->'barbeiro_id', 'perms', u->'perms'));
  end if;
  if u->>'papel' = 'dono' then return r; end if;

  if p_acao = 'dados' then
    -- comissão e telefone dos colegas ficam só com o dono
    r := jsonb_set(r, '{barbeiros}', coalesce((
           select jsonb_agg(case when e->>'id' = v_barb::text then e
                                 else e - 'comissao_servico' - 'comissao_produto' - 'comissao_clube' - 'telefone' end
                            order by o)
             from jsonb_array_elements(r->'barbeiros') with ordinality t(e, o)), '[]'::jsonb));

  elsif p_acao = 'metrics' then
    if not v_todos then
      r := r || jsonb_build_object(
        'hoje',  (select count(*) from ag_agendamentos where barbearia_id = b and barbeiro_id = v_barb
                    and data = ag_hoje() and status in ('confirmado', 'concluido')),
        'prox7', (select count(*) from ag_agendamentos where barbearia_id = b and barbeiro_id = v_barb
                    and status = 'confirmado' and data >= ag_hoje() and data < ag_hoje() + 7));
    end if;
    if not (v_casa and v_todos) then
      r := r - 'faturado_hoje';
      if v_fat and v_barb is not null then
        r := r || jsonb_build_object('faturado_hoje', ag_eq_faturado(b, v_barb, ag_hoje(), ag_hoje()), 'faturado_proprio', true);
      end if;
    end if;
    if not ag_pode(u, 'clube') then r := r - 'assinantes'; end if;
    if not ag_pode(u, 'fila') then r := r - 'fila'; end if;

  elsif p_acao = 'dia' then
    v_data := (r->>'data')::date;
    if not v_todos then
      r := jsonb_set(r, '{agendamentos}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'agendamentos') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
      r := jsonb_set(r, '{bloqueios}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'bloqueios') with ordinality t(e, o)
              where e->>'barbeiro_id' is null or e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
      r := jsonb_set(r, '{vagas}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'vagas') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
      select jsonb_build_object(
               'agendados',  count(*) filter (where e->>'status' = 'confirmado'),
               'concluidos', count(*) filter (where e->>'status' = 'concluido'),
               'cancelados', count(*) filter (where e->>'status' = 'cancelado'),
               'faltas',     count(*) filter (where e->>'status' = 'nao_compareceu'))
        into x from jsonb_array_elements(r->'agendamentos') e;
      r := jsonb_set(r, '{resumo}', x || jsonb_build_object('faturado', null));
    end if;
    if not (v_casa and v_todos) then
      r := jsonb_set(r, '{resumo,faturado}',
             case when v_fat and v_barb is not null then to_jsonb(ag_eq_faturado(b, v_barb, v_data, v_data)) else 'null'::jsonb end);
      r := jsonb_set(r, '{resumo,faturado_proprio}', 'true'::jsonb);
    end if;

  elsif p_acao = 'notificacoes' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where e->>'barbeiro_id' = v_barb::text
                 or (e->>'barbeiro_id' is null and e->>'tipo' in ('bloqueio', 'desbloqueio'))
                 or (e->>'tipo' = 'fila' and ag_pode(u, 'fila') and e->>'barbeiro_id' is null)
                 or (e->>'tipo' = 'pagamento' and e->>'barbeiro_id' is null
                     and (ag_pode(u, 'clube') or ag_pode(u, 'caixa')))), '[]'::jsonb));
    elsif not (ag_pode(u, 'clube') or ag_pode(u, 'caixa')) then
      -- pagamento do clube (sem profissional): só quem cuida do clube ou do caixa
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where not (e->>'tipo' = 'pagamento' and e->>'barbeiro_id' is null)), '[]'::jsonb));
    end if;

  elsif p_acao = 'wa_dia' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_object_agg(k, v) from jsonb_each(r->'itens') t(k, v)
              join ag_agendamentos a on a.id::text = k and a.barbearia_id = b
             where a.barbeiro_id = v_barb), '{}'::jsonb));
    end if;

  elsif p_acao = 'bloqueios' then
    if not v_todos then
      r := jsonb_set(r, '{itens}', coalesce((
             select jsonb_agg(e order by o) from jsonb_array_elements(r->'itens') with ordinality t(e, o)
              where e->>'barbeiro_id' is null or e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
    end if;

  elsif p_acao = 'cliente' then
    -- sem "Clientes": a comanda mostra só as contagens (faltas, cancelamentos)
    if not ag_pode(u, 'clientes') then
      -- 046: e o plano do clube (vencimento); o telefone do titular só vai para quem cuida do Clube
      r := jsonb_build_object('ok', true, 'contagem', r->'contagem',
             'plano', case when jsonb_typeof(r->'plano') = 'object' and not ag_pode(u, 'clube')
                           then (r->'plano') - 'chave' else r->'plano' end);
    end if;

  elsif p_acao = 'clube_resumo' then
    if not ag_pode(u, 'relatorios') and jsonb_typeof(r->'uso') = 'object' then
      r := jsonb_set(r, '{uso}', (
        select ((r->'uso') - 'agenda_servico' - 'coberto' - 'valor_clube' - 'minutos_total' - 'atendimentos_total')
               || jsonb_build_object(
                    'recebido', z.fora,
                    'valor_hora', case when z.mn > 0 then round(z.fora / (z.mn / 60.0), 2) else 0 end,
                    -- previsto de um período com dias do Agenda Serviço inclui as mensalidades das horas de lá
                    'valor_hora_previsto', case when z.mn > 0 and not z.tem_as then round(z.prev / (z.mn / 60.0), 2) else 0 end,
                    -- período com dias do Agenda Serviço: o painel diz que é só a parte deste sistema
                    'parcial', z.tem_as)
          from (select coalesce((r->'uso'->>'recebido')::numeric, 0) - coalesce((r->'uso'->>'coberto')::numeric, 0) fora,
                       coalesce((r->'uso'->>'minutos')::numeric, 0) mn,
                       coalesce((r->'uso'->>'previsto')::numeric, 0) prev,
                       (coalesce((r->'uso'->>'agenda_servico')::numeric, 0) > 0
                        or coalesce((r->'uso'->>'coberto')::numeric, 0) > 0) tem_as) z));
    end if;

  elsif p_acao = 'relatorio' then
    if not ag_pode(u, 'relatorios') then
      r := jsonb_build_object('ok', true, 'de', r->'de', 'ate', r->'ate', 'proprio', true,
             'barbeiros', coalesce((select jsonb_agg(e) from jsonb_array_elements(r->'barbeiros') e
                                     where e->>'barbeiro_id' = v_barb::text), '[]'::jsonb));
    end if;
  end if;
  return r;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function ag_forma_taxa(uuid, text, uuid) from public, anon, authenticated;
