-- ============================================================================
-- 028: mensagens do clube.
--
--   · Clube › Mensagens: lembrete de vencimento (X dias antes), cobrança no dia,
--     cobrança X dias depois do vencimento, horário de envio e os textos. São os
--     campos que o WhatsApp automático já tinha (ag_wa_config.cobranca_*), agora
--     numa tela própria no Clube. Ler: quem cuida do clube ou das Configurações.
--     Salvar: quem mexe nas Configurações. Saem sozinhas só para quem tem
--     cobrança manual: quem paga pelo Agenda Serviço recebe as mensagens de lá.
--   · Cartão recusado: mensagem nova (clube_recusa), mandada por um botão na
--     ficha do assinante (quem cuida do clube). Vai para o telefone do titular
--     pelo WhatsApp automático (respeita o modo de teste, o SAIR e o horário de
--     envio), no máximo uma por dia por assinante. O painel mostra a mensagem
--     pronta antes de mandar.
--
-- Só mexe no que é do sistema novo (ag_*). Pode rodar de novo.
-- ============================================================================

-- tipos de mensagem com texto editável: mais o cartão recusado (base: 015_wa_lembretes.sql)
create or replace function ag_wa_tipos() returns text[]
language sql immutable set search_path = public as $$
  select array['confirmacao','lembrete_vespera','lembrete_dia','lembrete_extra','remarcado','cancelado','cancelado_serie',
               'cobranca_antes','cobranca_dia','cobranca_atraso','clube_recusa',
               'resp_confirmou','resp_remarcar','resp_cancelou','resp_cancelar','resp_sair','resp_voltar','teste'] $$;

-- textos padrão: iguais aos de antes, mais o cartão recusado (base: 020_area_cliente.sql)
create or replace function ag_wa_padrao(p_tipo text) returns text
language sql immutable set search_path = public as $$
  select case p_tipo
    when 'confirmacao' then
      'Olá, {primeiro_nome}! Seu horário na {barbearia} está confirmado: {dia_semana}, {data}, às {hora}, com {barbeiro} ({servicos}).'
      || E'\n\n' || 'Para ver, remarcar ou desmarcar: {link_horarios}'
      || E'\n' || 'Para não receber estas mensagens, responda SAIR.'
    when 'lembrete_vespera' then
      'Oi, {primeiro_nome}! Passando para lembrar do seu horário {quando}, às {hora}, com {barbeiro} na {barbearia}.'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'lembrete_dia' then
      'Oi, {primeiro_nome}! Seu horário é {quando}, às {hora}, com {barbeiro}. Te esperamos na {barbearia}!'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'lembrete_extra' then
      'Oi, {primeiro_nome}! Posso confirmar seu horário {quando}, às {hora}, com {barbeiro} na {barbearia}?'
      || E'\n\n' || 'Responda 1 para confirmar, 2 para remarcar ou 3 para desmarcar.'
    when 'remarcado' then
      'Oi, {primeiro_nome}! Seu horário na {barbearia} mudou para {dia_semana}, {data}, às {hora}, com {barbeiro}. Qualquer dúvida, é só responder aqui.'
    when 'cancelado' then
      'Oi, {primeiro_nome}. Seu horário de {dia_semana}, {data}, às {hora}, com {barbeiro}, foi desmarcado. Para marcar de novo: {link}'
    when 'cancelado_serie' then
      'Oi, {primeiro_nome}. Seus horários fixos de {dia_semana}, às {hora}, com {barbeiro}, a partir de {data}, foram desmarcados. Para marcar de novo: {link}'
    when 'cobranca_antes' then
      'Oi, {primeiro_nome}! A mensalidade do seu plano {plano}, de {valor}, vence {vencimento}. {pagamento}'
    when 'cobranca_dia' then
      'Oi, {primeiro_nome}! A mensalidade do seu plano {plano}, de {valor}, vence hoje. {pagamento}'
    when 'cobranca_atraso' then
      'Oi, {primeiro_nome}! Ainda não encontramos o pagamento da mensalidade do seu plano {plano}, de {valor}, que venceu {vencimento}. {pagamento} Se já pagou, pode desconsiderar.'
    when 'clube_recusa' then
      'Oi, {primeiro_nome}! Tentamos cobrar a mensalidade do seu plano {plano}, de {valor}, no cartão cadastrado, mas o pagamento não foi aprovado. {pagamento} Se já resolveu, pode desconsiderar.'
    when 'resp_confirmou' then 'Obrigado, {primeiro_nome}! Te esperamos {quando}, às {hora}.'
    when 'resp_remarcar'  then 'Combinado, {primeiro_nome}! Você mesmo escolhe o novo horário por aqui: {link_horarios}'
                               || E'\n\n' || 'Se preferir, a equipe te chama aqui para combinar.'
    when 'resp_cancelou'  then 'Pronto, {primeiro_nome}: desmarcamos seu horário de {quando}, às {hora}. Quando quiser marcar de novo: {link}'
    when 'resp_cancelar'  then 'Recebemos, {primeiro_nome}! Já avisamos a equipe para desmarcar seu horário de {quando}, às {hora}.'
    when 'resp_sair'      then 'Pronto! Você não vai mais receber nossas mensagens automáticas. Se mudar de ideia, responda VOLTAR.'
    when 'resp_voltar'    then 'Pronto, {primeiro_nome}! Você volta a receber a confirmação e os lembretes dos seus horários.'
    when 'teste'          then 'Teste do WhatsApp automático da {barbearia}. Se esta mensagem chegou, está funcionando!'
  end $$;

-- nomes das mensagens: as do clube com as palavras da tela do Clube, mais o cartão recusado (base: 025_vagas_credito.sql)
create or replace function ag_wa_nome_tipo(p text) returns text
language sql immutable set search_path = public as $$
  select case p
    when 'confirmacao' then 'Confirmação' when 'lembrete_vespera' then 'Lembrete na véspera'
    when 'lembrete_dia' then 'Lembrete' when 'lembrete_extra' then 'Lembrete extra' when 'remarcado' then 'Horário mudou'
    when 'cancelado' then 'Horário desmarcado' when 'cancelado_serie' then 'Horários fixos desmarcados'
    when 'cobranca_antes' then 'Clube: lembrete de vencimento' when 'cobranca_dia' then 'Clube: cobrança no dia'
    when 'cobranca_atraso' then 'Clube: cobrança depois do vencimento' when 'clube_recusa' then 'Clube: cartão recusado'
    when 'resp_confirmou' then 'Resposta ao 1 (confirmou)' when 'resp_remarcar' then 'Resposta ao 2 (remarcar)'
    when 'resp_cancelou' then 'Resposta ao 3 (desmarcado sozinho)' when 'resp_cancelar' then 'Resposta ao 3 (equipe avisada)'
    when 'resp_sair' then 'Resposta ao SAIR' when 'resp_voltar' then 'Resposta ao VOLTAR'
    when 'resposta' then 'Resposta automática' when 'teste' then 'Teste'
    when 'codigo' then 'Código de acesso (Meus horários)'
    when 'cobranca_comanda' then 'Cobrança de comanda' else p end $$;

-- palavras da mensagem de cartão recusado de um assinante (as mesmas das cobranças do clube).
-- {vencimento} e {valor}: a mensalidade que venceu por último (até hoje); se nenhuma venceu ainda, a próxima.
-- Devolve também cob_status (situação dessa mensalidade), que não vai para o texto.
create or replace function ag_clube_aviso_vars(b uuid, p_ch text) returns jsonb
language plpgsql stable set search_path = public as $$
declare a record; r record; v_hoje date := ag_hoje(); v_link text;
begin
  select s.nome, s.telefone_chave, coalesce(p.nome, s.plano) plano_nome, coalesce(s.valor, p.preco) val into a
    from ag_assinantes s left join ag_planos p on p.id = s.plano_id
   where s.barbearia_id = b and s.telefone_chave = p_ch and not s.excluido;
  if a.telefone_chave is null then return null; end if;
  select x.vencimento, x.valor, x.status into r from ag_cob_ciclos(b, v_hoje - 400, v_hoje, p_ch) x
   where x.tipo = 'mensalidade' and x.status <> 'cancelada' order by x.vencimento desc limit 1;
  if r.vencimento is null then
    select x.vencimento, x.valor, x.status into r from ag_cob_ciclos(b, v_hoje + 1, v_hoje + 400, p_ch) x
     where x.tipo = 'mensalidade' and x.status <> 'cancelada' order by x.vencimento limit 1;
  end if;
  v_link := ag_link_pagamento(b, p_ch);
  return jsonb_build_object(
    'primeiro_nome', ag_wa_pnome(a.nome), 'nome', btrim(coalesce(a.nome, '')),
    'plano', coalesce(a.plano_nome, 'do clube'), 'valor', ag_wa_brl(coalesce(r.valor, a.val)),
    'vencimento', coalesce(to_char(r.vencimento, 'DD/MM'), ''),
    'link_pagamento', coalesce(v_link, ''),
    'pagamento', case when v_link is not null then 'Para pagar: ' || v_link else 'Você pode pagar na barbearia.' end,
    'barbearia', coalesce((select g.barbearia_nome from ag_config g where g.barbearia_id = b), ''),
    'link', coalesce((select w.site_url from ag_wa_config w where w.barbearia_id = b), ''),
    'cob_status', r.status);
end; $$;

-- painel: Clube › Mensagens (ler). Dias, horário e textos das mensagens do clube, como está o WhatsApp
-- e quantos assinantes recebem (cobrança manual) ou recebem pelo Agenda Serviço.
create or replace function ag_x_clube_msgs(b uuid, d jsonb) returns jsonb
language plpgsql stable set search_path = public as $$
declare c ag_wa_config;
begin
  select * into c from ag_wa_config where barbearia_id = b;
  return jsonb_build_object('ok', true,
    'config', jsonb_build_object(
      'cobranca_antes', coalesce(c.cobranca_antes, 3), 'cobranca_no_dia', coalesce(c.cobranca_no_dia, true),
      'cobranca_depois', coalesce(c.cobranca_depois, 3),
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
        'manual', count(*) filter (where s.cobranca = 'manual'),
        'agenda_servico', count(*) filter (where s.cobranca is distinct from 'manual'))
      from ag_assinantes s where s.barbearia_id = b and not s.excluido and s.status in ('ativo', 'inadimplente')),
    -- mensagens do clube que saíram hoje (lembrete, cobranças e cartão recusado)
    'hoje', (select count(*) from ag_wa_saida s
              where s.barbearia_id = b and s.tipo in ('cobranca_antes','cobranca_dia','cobranca_atraso','clube_recusa')
                and s.status in ('enviando','enviado','entregue','lido')
                and s.enviado_em >= ag_hoje()::timestamp at time zone 'America/Sao_Paulo'));
end; $$;

-- painel: Clube › Mensagens (salvar). Só o que veio muda; os textos vazios ou iguais ao padrão voltam ao padrão.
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
         cobranca_hora = v_hora, textos = v_txt, atualizado_em = now()
   where barbearia_id = b;
  return jsonb_build_object('ok', true, 'cobranca_antes', v_antes, 'cobranca_no_dia', v_dia,
                            'cobranca_depois', v_depois, 'cobranca_hora', to_char(v_hora, 'HH24:MI'));
end; $$;

-- painel: mensagem de cartão recusado para o titular do plano. Sem "enviar": só a prévia (texto pronto,
-- o que impede de sair e a última mandada). Com "enviar": põe na fila do WhatsApp automático.
create or replace function ag_x_clube_aviso(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_ch text := nullif(btrim(coalesce(d->>'chave', '')), '');
  v_tipo text := coalesce(nullif(d->>'tipo', ''), 'clube_recusa');
  v_enviar boolean := coalesce(d->'enviar' = 'true'::jsonb, false);
  a ag_assinantes; c ag_wa_config; v jsonb; v_st text; v_txt text; v_bloq text; v_id bigint; v_unico text;
  v_hora time := ag_agora()::time; v_fora boolean; u record;
begin
  if v_tipo <> 'clube_recusa' then return jsonb_build_object('ok', false, 'motivo', 'tipo'); end if;
  select * into a from ag_assinantes where barbearia_id = b and telefone_chave = v_ch and not excluido;
  if a.id is null then return jsonb_build_object('ok', false, 'motivo', 'assinante'); end if;
  select * into c from ag_wa_config where barbearia_id = b;
  v := ag_clube_aviso_vars(b, a.telefone_chave);
  v_st := v->>'cob_status'; v := v - 'cob_status';
  -- o texto: o que o painel mandou (editado na hora) ou o de Clube › Mensagens, com os dados do assinante
  if v_enviar and d ? 'texto' then
    v_txt := btrim(coalesce(d->>'texto', ''));
    if length(v_txt) > 1000 then return jsonb_build_object('ok', false, 'motivo', 'texto_longo'); end if;
    if length(v_txt) < 5 then return jsonb_build_object('ok', false, 'motivo', 'texto'); end if;
  else
    v_txt := ag_wa_preencher(ag_wa_texto(c, v_tipo), v);
  end if;
  v_unico := 'clube_recusa:' || a.telefone_chave || ':' || ag_hoje();
  -- o que impede de sair (o envio de verdade confere tudo de novo)
  v_bloq := case
    when a.status not in ('ativo', 'inadimplente') then 'assinante_inativo'
    when ag_wa_fone(a.telefone) is null then 'telefone_invalido'
    when c.barbearia_id is null or c.instancia is null or c.token is null or not c.ligado
         or coalesce(c.status_conexao, '') in ('desconectado', 'erro') then 'whatsapp_off'
    when c.modo_teste and not (ag_chave(a.telefone) = any(array(select ag_chave(x) from unnest(c.teste_telefones) x))) then 'wa_modo_teste'
    when exists(select 1 from ag_wa_contatos k where k.barbearia_id = b and k.chave = ag_chave(a.telefone) and k.sair) then 'wa_pediu_sair'
    when exists(select 1 from ag_wa_saida s where s.barbearia_id = b and s.unico = v_unico
                  and s.status in ('pendente','enviando','enviado','entregue','lido')) then 'ja_enviada_hoje'
  end;
  v_fora := c.barbearia_id is not null and (v_hora < c.janela_ini or v_hora >= c.janela_fim);
  if not v_enviar then
    select s.status, s.criado_em into u from ag_wa_saida s
     where s.barbearia_id = b and s.tipo = 'clube_recusa' and s.ref_txt = a.telefone_chave
     order by s.id desc limit 1;
    return jsonb_build_object('ok', true, 'texto', v_txt, 'nome', a.nome, 'telefone', a.telefone,
      'bloqueio', v_bloq, 'fora_janela', v_fora,
      'janela_ini', to_char(coalesce(c.janela_ini, '08:00'::time), 'HH24:MI'),
      'janela_fim', to_char(coalesce(c.janela_fim, '20:00'::time), 'HH24:MI'),
      'vencimento', v->>'vencimento', 'valor', v->>'valor', 'cob_status', v_st,
      'ultima', case when u.criado_em is not null then jsonb_build_object('status', u.status,
                  'em', to_char(u.criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS')) end);
  end if;
  if v_bloq is not null then return jsonb_build_object('ok', false, 'motivo', v_bloq); end if;
  v_id := ag_wa_por(b, 'clube_recusa', null, a.telefone_chave, v_unico, a.telefone, a.nome, v_txt, now(),
                    now() + interval '1 day', false);
  if v_id is null then return jsonb_build_object('ok', false, 'motivo', 'ja_enviada_hoje'); end if;
  return jsonb_build_object('ok', true, 'id', v_id, 'fora_janela', v_fora,
                            'janela_ini', to_char(c.janela_ini, 'HH24:MI'));
end; $$;

-- painel: o que a equipe pode fazer nas ações novas. Igual à anterior, mais as mensagens do clube (base: 027_ordem_vagas.sql)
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
  -- 028: mensagens do clube (ler: clube ou Configurações; mudar: Configurações; cartão recusado: clube)
  if p_acao = 'clube_msgs' then return coalesce(ag_pode(u, 'clube') or ag_pode(u, 'config'), false); end if;
  if p_acao = 'clube_msgs_salvar' then return coalesce(ag_pode(u, 'config'), false); end if;
  if p_acao = 'clube_aviso' then return coalesce(ag_pode(u, 'clube'), false); end if;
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
  return false;
end; $$;

-- painel: ações novas. Igual à anterior, mais as mensagens do clube (base: 027_ordem_vagas.sql)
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
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public: as novas são só do painel.
revoke all on function ag_clube_aviso_vars(uuid, text) from public, anon, authenticated;
revoke all on function ag_x_clube_msgs(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_clube_msgs_salvar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_clube_aviso(uuid, jsonb) from public, anon, authenticated;
