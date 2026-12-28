-- ============================================================================
-- 058: VENDER ASSINATURA PELA COMANDA
--
-- Na comanda de um cliente sem plano, o painel vende a assinatura ali mesmo, numa ação só: cria o contrato,
-- registra a primeira mensalidade (se já recebeu), anota quem vendeu e, se quiser, passa o atendimento para o plano.
-- Ou tudo entra, ou nada entra.
--
-- Acesso novo por pessoa da equipe: "vender_plano" (nasce desligado; quem já tem o Clube também vende).
-- Só mexe em funções ag_*. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- acesso "Vender assinatura"
create or replace function ag_perms_lista() returns text[] language sql immutable as $$
  select array['agenda_todos','agendar','remarcar','bloquear','finalizar','clientes','fila',
               'clube','caixa','relatorios','faturamento','config','vender_plano'] $$;

create or replace function ag_perms_padrao() returns jsonb language sql immutable as $$
  select jsonb_build_object('agenda_todos',false,'agendar',true,'remarcar',true,'bloquear',true,
    'finalizar',true,'clientes',false,'fila',false,'clube',false,'caixa',false,'relatorios',false,
    'faturamento',true,'config',false,'vender_plano',false) $$;

-- ---------------------------------------------------------------- a venda
-- d: id (comanda), plano_id, nome, telefone, valor (vazio = preço do plano), cobranca, dia_vencimento,
--    recebeu + forma_id (a primeira mensalidade paga agora), vendedor_id, servicos (a comanda já no plano), encaixe, forcar
create or replace function ag_x_comanda_vender_plano(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  ag ag_agendamentos; pl ag_planos; f ag_formas_pagamento; r jsonb; e jsonb;
  v_nome text; v_tel text; v_ch text; v_val numeric; v_aberta boolean; v_usa boolean; v_txt text; v_n int := 0;
  v_receb boolean := coalesce(d->'recebeu' = 'true'::jsonb, false);
begin
  select * into ag from ag_agendamentos where id = ag_uuid(d->>'id') and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if ag.imp_mes_id is not null then return jsonb_build_object('ok', false, 'motivo', 'importado'); end if;
  if ag.status not in ('confirmado', 'concluido') then return jsonb_build_object('ok', false, 'motivo', 'status'); end if;
  v_aberta := ag.status = 'confirmado';
  v_usa := jsonb_typeof(d->'servicos') = 'array';
  if v_usa and not v_aberta then return jsonb_build_object('ok', false, 'motivo', 'status'); end if;

  select * into pl from ag_planos where id = ag_uuid(d->>'plano_id') and barbearia_id = b and ativo;
  if pl.id is null then return jsonb_build_object('ok', false, 'motivo', 'venda_plano'); end if;
  v_nome := left(btrim(regexp_replace(coalesce(nullif(btrim(coalesce(d->>'nome', '')), ''), ag.cliente_nome, ''), '\s+', ' ', 'g')), 120);
  if length(v_nome) < 2 then return jsonb_build_object('ok', false, 'motivo', 'nome'); end if;
  v_tel := left(btrim(coalesce(nullif(btrim(coalesce(d->>'telefone', '')), ''), ag.cliente_telefone, '')), 30);
  v_ch := ag_chave(v_tel);
  if length(coalesce(v_ch, '')) < 10 or length(regexp_replace(v_tel, '\D', '', 'g')) > 13 then
    return jsonb_build_object('ok', false, 'motivo', 'telefone_invalido'); end if;
  v_txt := nullif(btrim(coalesce(d->>'valor', '')), '');
  if v_txt is not null and v_txt !~ '^\d{1,6}(\.\d{1,2})?$' then return jsonb_build_object('ok', false, 'motivo', 'valor_contrato'); end if;
  v_val := coalesce(v_txt::numeric, pl.preco, 0);
  if v_val <= 0 then return jsonb_build_object('ok', false, 'motivo', 'venda_valor'); end if;   -- cortesia é em Clube › Novo assinante
  if v_receb then
    select * into f from ag_formas_pagamento x where x.id = ag_uuid(d->>'forma_id') and x.barbearia_id = b and x.ativo;
    if f.id is null then return jsonb_build_object('ok', false, 'motivo', 'forma'); end if;
  end if;
  if nullif(d->>'vendedor_id', '') is not null
     and not exists(select 1 from ag_barbeiros x where x.id = ag_uuid(d->>'vendedor_id') and x.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'barbeiro'); end if;
  -- comanda com pagamento online ou crédito já separado: o valor não pode cair por baixo do que já foi pago
  if v_usa and (coalesce(ag.credito_usado, 0) > 0
                or exists(select 1 from ag_pagamentos p where p.agendamento_id = ag.id and p.checkout_id is not null)) then
    return jsonb_build_object('ok', false, 'motivo', 'venda_paga'); end if;

  -- daqui em diante, um problema desfaz tudo (raise 'motivo:...': o ag_adm desfaz e devolve o motivo)
  perform pg_advisory_xact_lock(hashtext(b::text || ':assin:' || v_ch));
  -- contrato encerrado que ainda está na lista: sai, e este é um contrato novo (como em 044)
  if exists(select 1 from ag_assinantes s where s.barbearia_id = b and s.telefone_chave = v_ch and not s.excluido and s.status = 'cancelado') then
    perform ag_assin_sair(b, v_ch); end if;
  r := ag_x_assinante_salvar(b, jsonb_build_object('novo', true, 'nome', v_nome, 'telefone', v_tel, 'plano_id', pl.id,
         'valor', to_char(v_val, 'FM999990.00'), 'cobranca', coalesce(nullif(d->>'cobranca', ''), 'agenda_servico'),
         'desde', to_char(ag_hoje(), 'YYYY-MM-DD'), 'dia_vencimento', coalesce(nullif(d->>'dia_vencimento', ''), extract(day from ag_hoje())::int::text),
         'recorrencia', 'mensal', 'status', 'ativo'));
  if not coalesce((r->>'ok')::boolean, false) then raise exception 'motivo:%', coalesce(r->>'motivo', 'erro'); end if;

  if v_receb then
    e := ag_x_cobranca_pagar(b, jsonb_build_object('chave', v_ch, 'competencia', to_char(ag_mes(ag_hoje()), 'YYYY-MM-DD'),
           'forma_nome', f.nome, 'forma_id', f.id));
    if not coalesce((e->>'ok')::boolean, false) then raise exception 'motivo:%', coalesce(e->>'motivo', 'erro'); end if;
    r := r || jsonb_build_object('recebido', v_val, 'forma', f.nome, 'taxa_valor', e->'taxa_valor');
  end if;
  if nullif(d->>'vendedor_id', '') is not null then
    e := ag_x_assinante_vendedor(b, jsonb_build_object('chave', v_ch, 'barbeiro_id', d->>'vendedor_id'));
    if not coalesce((e->>'ok')::boolean, false) then raise exception 'motivo:%', coalesce(e->>'motivo', 'erro'); end if;
  end if;

  if v_aberta then
    -- o número do contrato fica na comanda; e, se pediu, os serviços já entram pelo plano (as regras são as de editar a comanda)
    e := jsonb_build_object('id', ag.id, 'encaixe', coalesce(d->'encaixe', 'false'::jsonb), 'forcar', coalesce(d->'forcar', 'false'::jsonb));
    if v_ch is distinct from ag.cliente_chave then e := e || jsonb_build_object('cliente_telefone', v_tel); end if;
    if v_usa then e := e || jsonb_build_object('servicos', d->'servicos'); end if;
    if e ? 'cliente_telefone' or v_usa then
      e := ag_x_comanda_salvar(b, e);
      if not coalesce((e->>'ok')::boolean, false) then raise exception 'motivo:%', coalesce(e->>'motivo', 'erro'); end if;
      r := r || jsonb_build_object('fim', e->'fim', 'encaixe', e->'encaixe');
    end if;
    -- agora ele é membro: o que continua cobrado na comanda ganha o desconto de membro (nunca sobe o preço)
    if ag_membro_desc(b, v_ch) and not exists(select 1 from ag_pagamentos p where p.agendamento_id = ag.id and p.checkout_id is not null) then
      update ag_agendamento_servicos i
         set preco = ag_preco_p(b, ag.barbeiro_id, i.servico_id, true, ag.data, ag.inicio)
       where i.agendamento_id = ag.id and not i.is_clube and i.servico_id is not null
         and ag_preco_p(b, ag.barbeiro_id, i.servico_id, true, ag.data, ag.inicio) < i.preco;
      get diagnostics v_n = row_count;
    end if;
  end if;
  return r || jsonb_build_object('plano', pl.nome, 'valor', v_val, 'competencia', to_char(ag_mes(ag_hoje()), 'YYYY-MM-DD'),
    'usou', v_usa, 'com_desconto', v_n, 'total', (select coalesce(sum(i.preco), 0) from ag_agendamento_servicos i where i.agendamento_id = ag.id and not i.is_clube));
end; $$;

-- ---------------------------------------------------------------- quem pode e a ação no painel
create or replace function ag_adm_permite_extra(b uuid, u jsonb, p_acao text, d jsonb) returns boolean
language plpgsql stable set search_path = public as $$
declare v_barb uuid := ag_uuid(u->>'barbeiro_id');
        v_todos boolean := coalesce(ag_pode(u, 'agenda_todos'), false);
        v_alvo uuid; v_achou boolean := false;
begin
  if p_acao = 'pag_status' then return true; end if;
  if p_acao = 'cli_sugerir' then
    return ag_pode(u, 'agendar') or ag_pode(u, 'finalizar') or ag_pode(u, 'clientes'); end if;
  if p_acao = 'profissional_salvar' then
    if d ? 'acesso' and coalesce(u->>'papel', '') <> 'dono' then return false; end if;
    return ag_pode(u, 'config'); end if;
  -- a chave de API do checkout: só o dono grava ou apaga (023)
  if p_acao = 'pag_config_salvar' and (d ? 'api_chave' or d ? 'apagar_chave')
     and coalesce(u->>'papel', '') <> 'dono' then
    return false; end if;
  if p_acao in ('pag_config', 'pag_config_salvar', 'cli_config_salvar', 'push_config_salvar') then return ag_pode(u, 'config'); end if;
  if p_acao in ('pagamentos', 'pag_cancelar') then
    return ag_pode(u, 'caixa') or ag_pode(u, 'relatorios') or ag_pode(u, 'clube'); end if;
  -- cada um mexe só nos próprios aparelhos (as funções conferem quem é)
  if p_acao in ('push_info', 'push_inscrever', 'push_preferencias', 'push_remover', 'push_teste') then return true; end if;
  -- 025: mensagem na fila da comanda, telefones do plano, vagas a mais, crédito e comandas a receber
  if p_acao = 'wa_ag_cancelar' then
    if not coalesce(ag_pode(u, 'agendar') or ag_pode(u, 'remarcar') or ag_pode(u, 'finalizar') or ag_pode(u, 'config'), false) then
      return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'agendamento_id');
    if not v_achou then return true; end if;            -- a própria ação responde
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  if p_acao = 'assinante_fones_salvar' then return coalesce(ag_pode(u, 'clube'), false); end if;
  if p_acao = 'vagas' then
    if not coalesce(ag_pode(u, 'bloquear') or ag_pode(u, 'agendar') or v_todos, false) then return false; end if;
    return v_todos or coalesce(ag_uuid(d->>'barbeiro_id') = v_barb, false);
  end if;
  if p_acao in ('vaga_salvar', 'vaga_apagar') then
    if not coalesce(ag_pode(u, 'bloquear'), false) then return false; end if;
    if ag_uuid(d->>'id') is not null then
      select x.barbeiro_id, true into v_alvo, v_achou from ag_vagas x
       where x.barbearia_id = b and x.id = ag_uuid(d->>'id');
      if not v_achou then return true; end if;
    else
      v_alvo := ag_uuid(d->>'barbeiro_id');
    end if;
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  if p_acao = 'creditos' then return coalesce(ag_pode(u, 'caixa') or ag_pode(u, 'clientes'), false); end if;
  -- 027: ordem dos serviços (como editar um serviço: Configurações)
  if p_acao = 'servicos_ordem' then return coalesce(ag_pode(u, 'config'), false); end if;
  -- 030: foto do serviço (como editar um serviço: Configurações)
  if p_acao in ('servico_foto_salvar', 'servico_foto_apagar') then return coalesce(ag_pode(u, 'config'), false); end if;
  -- 028: mensagens do clube (ler: clube ou Configurações; mudar: Configurações; cartão recusado: clube)
  if p_acao = 'clube_msgs' then return coalesce(ag_pode(u, 'clube') or ag_pode(u, 'config'), false); end if;
  if p_acao = 'clube_msgs_salvar' then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao = 'clube_aviso' then return coalesce(ag_pode(u, 'clube'), false); end if;
  -- 029: promoções (ler: todos do painel, porque o preço da promoção aparece ao agendar; mudar: Configurações)
  if p_acao = 'promos' then return true; end if;
  if p_acao in ('promo_salvar', 'promo_apagar') then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao in ('credito_reembolsar', 'credito_anular') then return coalesce(ag_pode(u, 'caixa'), false); end if;
  if p_acao = 'receber_lista' then
    if not coalesce(ag_pode(u, 'finalizar') or ag_pode(u, 'caixa'), false) then return false; end if;
    return v_todos or coalesce(ag_pode(u, 'caixa'), false) or coalesce(ag_uuid(d->>'barbeiro_id') = v_barb, false);
  end if;
  if p_acao in ('receber_baixa', 'receber_enviar') then
    if not coalesce(ag_pode(u, 'finalizar') or ag_pode(u, 'caixa'), false) then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'id');
    if not v_achou then return true; end if;
    return v_todos or coalesce(ag_pode(u, 'caixa'), false) or coalesce(v_alvo = v_barb, false);
  end if;
  -- 031: histórico importado do Agenda Serviço (ler: Relatórios, os números da casa; apagar um mês: só o dono)
  if p_acao in ('imp_meses', 'imp_mes', 'imp_busca') then return coalesce(ag_pode(u, 'relatorios'), false); end if;
  if p_acao = 'imp_apagar' then return false; end if;
  -- 032: as comandas do mês importado (ler: Relatórios; levar para a agenda e tirar: só o dono)
  if p_acao = 'imp_comandas' then return coalesce(ag_pode(u, 'relatorios'), false); end if;
  if p_acao in ('imp_agenda', 'imp_agenda_tirar') then return false; end if;
  -- 034: app do cliente (ver e mudar os ajustes: Configurações; mandar aviso para os clientes: só o dono)
  if p_acao in ('app', 'app_salvar') then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao in ('app_previa', 'app_enviar') then return false; end if;
  -- 035: incentivos do app
  if p_acao in ('app_brinde', 'app_brinde_salvar') then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao = 'app_marcas' then return true; end if;
  if p_acao = 'finalizar_brinde' then
    if not coalesce(ag_pode(u, 'finalizar'), false) then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'id');
    if not coalesce(v_achou, false) then return true; end if;   -- a própria ação responde
    return v_todos or coalesce(v_alvo = v_barb, false);
  end if;
  -- 036: agendamentos futuros do Agenda Serviço (só o dono)
  if p_acao in ('fut_previa', 'fut_importar', 'fut_lotes', 'fut_desfazer') then return false; end if;
  -- 038: ler tudo do Agenda Serviço (só o dono)
  if p_acao in ('as_previa', 'as_importar') then return false; end if;
  -- 053: relatório lido no Agenda Serviço (só o dono)
  if p_acao in ('rel_as_previa', 'rel_as_usar', 'rel_as_lista', 'rel_as_tirar', 'rel_as_conferir') then return false; end if;
  -- 043: histórico de vendas de produtos (ver: Caixa ou Relatórios; editar: Caixa, como registrar e desfazer a venda)
  if p_acao = 'vendas' then return coalesce(ag_pode(u, 'caixa') or ag_pode(u, 'relatorios'), false); end if;
  if p_acao = 'venda_editar' then return coalesce(ag_pode(u, 'caixa'), false); end if;
  -- 043: apagar vários bloqueios de uma vez: cada um segue a regra de apagar um (o de "todos os profissionais"
  -- pede Configurações; o de um profissional, a agenda de todos ou ser o próprio)
  if p_acao = 'desbloquear_varios' then
    if not coalesce(ag_pode(u, 'bloquear'), false) then return false; end if;
    if jsonb_typeof(d->'ids') is distinct from 'array' then return true; end if;   -- a própria ação responde
    return not exists(
      select 1 from ag_bloqueios x
       where x.barbearia_id = b and x.id in (select ag_uuid(t) from jsonb_array_elements_text(d->'ids') t)
         and not coalesce(case when x.barbeiro_id is null then ag_pode(u, 'config')
                               else v_todos or x.barbeiro_id = v_barb end, false));
  end if;
  -- 044: tirar da lista os contratos encerrados (como encerrar ou excluir um contrato: Clube)
  -- 056: a ligação com o BarberMeta é só do dono; quem vendeu o plano, de quem cuida do Clube
  if p_acao in ('bm_info', 'bm_previa', 'bm_salvar', 'bm_agora') then return false; end if;
  -- 058: vender assinatura pela comanda: quem cuida do Clube, ou quem tem "Vender assinatura", só nas comandas que ele vê.
  -- Sem o acesso ao Clube, vende pelo preço do plano e só em nome dele (ou de ninguém).
  if p_acao = 'comanda_vender_plano' then
    if not coalesce(ag_pode(u, 'clube') or ag_pode(u, 'vender_plano'), false) then return false; end if;
    select a.barbeiro_id, true into v_alvo, v_achou from ag_agendamentos a
     where a.barbearia_id = b and a.id = ag_uuid(d->>'id');
    if not coalesce(v_achou, false) then return true; end if;   -- a própria ação responde
    if not (v_todos or coalesce(v_alvo = v_barb, false)) then return false; end if;
    if coalesce(ag_pode(u, 'clube'), false) then return true; end if;
    if nullif(btrim(coalesce(d->>'valor', '')), '') is not null
       and not exists(select 1 from ag_planos p where p.barbearia_id = b and p.id = ag_uuid(d->>'plano_id')
                         and to_char(p.preco, 'FM999990.00') = to_char(case when d->>'valor' ~ '^\s*\d{1,6}(\.\d{1,2})?\s*$'
                                                                            then (d->>'valor')::numeric else -1 end, 'FM999990.00')) then
      return false; end if;
    return nullif(d->>'vendedor_id', '') is null or v_todos or coalesce(ag_uuid(d->>'vendedor_id') = v_barb, false);
  end if;
  if p_acao = 'assinante_vendedor' then return coalesce(ag_pode(u, 'clube'), false); end if;
  if p_acao = 'assinantes_tirar' then return coalesce(ag_pode(u, 'clube'), false); end if;
  return false;
end; $$;

create or replace function ag_adm_exec_extra(b uuid, p_acao text, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  case p_acao
    when 'pag_status'         then return ag_x_pag_status(b, d);
    when 'pag_config'         then return ag_x_pag_config(b, d);
    when 'pag_config_salvar'  then return ag_x_pag_config_salvar(b, d);
    when 'pagamentos'         then return ag_x_pagamentos(b, d);
    when 'pag_cancelar'       then return ag_x_pag_cancelar(b, d);
    when 'cli_config_salvar'  then return ag_x_cli_config_salvar(b, d);
    when 'push_info'          then return ag_x_push_info(b, d);
    when 'push_inscrever'     then return ag_x_push_inscrever(b, d);
    when 'push_preferencias'  then return ag_x_push_preferencias(b, d);
    when 'push_remover'       then return ag_x_push_remover(b, d);
    when 'push_teste'         then return ag_x_push_teste(b, d);
    when 'push_config_salvar' then return ag_x_push_config_salvar(b, d);
    when 'cli_sugerir'        then return ag_x_cli_sugerir(b, d);
    when 'profissional_salvar' then return ag_x_profissional_salvar(b, d);
    when 'wa_ag_cancelar'         then return ag_x_wa_ag_cancelar(b, d);
    when 'assinante_fones_salvar' then return ag_x_assinante_fones_salvar(b, d);
    when 'vagas'                  then return ag_x_vagas(b, d);
    when 'vaga_salvar'            then return ag_x_vaga_salvar(b, d);
    when 'vaga_apagar'            then return ag_x_vaga_apagar(b, d);
    when 'creditos'               then return ag_x_creditos(b, d);
    when 'credito_reembolsar'     then return ag_x_credito_reembolsar(b, d);
    when 'credito_anular'         then return ag_x_credito_anular(b, d);
    when 'receber_lista'          then return ag_x_receber_lista(b, d);
    when 'receber_baixa'          then return ag_x_receber_baixa(b, d);
    when 'receber_enviar'         then return ag_x_receber_enviar(b, d);
    when 'servicos_ordem'         then return ag_x_servicos_ordem(b, d);
    when 'clube_msgs'             then return ag_x_clube_msgs(b, d);
    when 'clube_msgs_salvar'      then return ag_x_clube_msgs_salvar(b, d);
    when 'clube_aviso'            then return ag_x_clube_aviso(b, d);
    when 'promos'                 then return ag_x_promos(b, d);
    when 'promo_salvar'           then return ag_x_promo_salvar(b, d);
    when 'promo_apagar'           then return ag_x_promo_apagar(b, d);
    when 'servico_foto_salvar'    then return ag_x_servico_foto_salvar(b, d);
    when 'servico_foto_apagar'    then return ag_x_servico_foto_apagar(b, d);
    when 'imp_meses'              then return ag_x_imp_meses(b, d);
    when 'imp_mes'                then return ag_x_imp_mes(b, d);
    when 'imp_busca'              then return ag_x_imp_busca(b, d);
    when 'imp_apagar'             then return ag_x_imp_apagar(b, d);
    when 'imp_comandas'           then return ag_x_imp_comandas(b, d);
    when 'imp_agenda'             then return ag_x_imp_agenda(b, d);
    when 'imp_agenda_tirar'       then return ag_x_imp_agenda_tirar(b, d);
    when 'app'                    then return ag_x_app(b, d);
    when 'app_salvar'             then return ag_x_app_salvar(b, d);
    when 'app_previa'             then return ag_x_app_previa(b, d);
    when 'app_enviar'             then return ag_x_app_enviar(b, d);
    when 'app_brinde'             then return ag_x_app_brinde(b, d);
    when 'app_brinde_salvar'      then return ag_x_app_brinde_salvar(b, d);
    when 'app_marcas'             then return ag_x_app_marcas(b, d);
    when 'finalizar_brinde'       then return ag_x_finalizar_brinde(b, d);
    when 'fut_previa'             then return ag_x_fut_previa(b, d);
    when 'fut_importar'           then return ag_x_fut_importar(b, d);
    when 'fut_lotes'              then return ag_x_fut_lotes(b, d);
    when 'fut_desfazer'           then return ag_x_fut_desfazer(b, d);
    when 'as_previa'              then return ag_x_as_previa(b, d);
    when 'as_importar'            then return ag_x_as_importar(b, d);
    when 'vendas'                 then return ag_x_vendas(b, d);
    when 'venda_editar'           then return ag_x_venda_editar(b, d);
    when 'desbloquear_varios'     then return ag_x_desbloquear_varios(b, d);
    when 'assinantes_tirar'       then return ag_x_assinantes_tirar(b, d);
    when 'rel_as_previa'          then return ag_x_rel_as_previa(b, d);
    when 'rel_as_usar'            then return ag_x_rel_as_usar(b, d);
    when 'rel_as_lista'           then return ag_x_rel_as_lista(b, d);
    when 'rel_as_tirar'           then return ag_x_rel_as_tirar(b, d);
    when 'rel_as_conferir'        then return ag_x_rel_as_conferir(b, d);
    when 'bm_info'                then return ag_x_bm_info(b, d);
    when 'bm_previa'              then return ag_x_bm_previa(b, d);
    when 'bm_salvar'              then return ag_x_bm_salvar(b, d);
    when 'bm_agora'               then return ag_x_bm_agora(b, d);
    when 'assinante_vendedor'     then return ag_x_assinante_vendedor(b, d);
    when 'comanda_vender_plano'   then return ag_x_comanda_vender_plano(b, d);
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

revoke all on function ag_x_comanda_vender_plano(uuid, jsonb), ag_perms_lista(), ag_perms_padrao(),
  ag_adm_permite_extra(uuid, jsonb, text, jsonb), ag_adm_exec_extra(uuid, text, jsonb)
  from public, anon, authenticated;
