-- ============================================================================
-- 030: foto de cada serviço e adicional.
--
--   · Painel › Serviços: escolher, trocar ou tirar a foto de cada serviço
--     (quem mexe nas Configurações). O painel diminui a foto no próprio aparelho
--     (WebP, ou JPEG no Safari antigo) antes de mandar.
--   · O banco não confia no que o aparelho diz: confere o tipo pelos primeiros
--     bytes (WebP, JPEG ou PNG), aceita até 400 KB, guarda a foto numa tabela
--     trancada e marca a versão (foto_v) no serviço.
--   · O site e o painel mostram a foto pela função pública ag-foto
--     (.../functions/v1/ag-foto?s=<serviço>&v=<versão>). Quando a foto muda, muda a
--     versão e o endereço, então o navegador pode guardar a foto por muito tempo.
--   · Só a ag-foto (com a chave de serviço) lê os bytes (ag_foto_servico).
--
-- Só mexe no que é do sistema novo (ag_*). Pode rodar de novo.
-- ============================================================================

alter table ag_servicos add column if not exists foto_v text;
-- o site lê os serviços direto da tabela (só as colunas liberadas); a versão da foto entra na lista
grant select (foto_v) on ag_servicos to anon, authenticated;

create table if not exists ag_servico_fotos(
  servico_id uuid primary key references ag_servicos(id) on delete cascade,
  barbearia_id uuid not null,
  mime text not null check (mime in ('image/webp', 'image/jpeg', 'image/png')),
  dados bytea not null,
  tamanho int not null,
  versao text not null,
  atualizado_em timestamptz not null default now()
);
alter table ag_servico_fotos enable row level security;
revoke all on ag_servico_fotos from public, anon, authenticated;

-- o tipo da foto pelos primeiros bytes (null = não é WebP, JPEG nem PNG)
create or replace function ag_foto_tipo(p bytea) returns text
language sql immutable set search_path = public as $$
  select case
    when length(p) >= 12 and substring(p from 1 for 4) = '\x52494646'::bytea
         and substring(p from 9 for 4) = '\x57454250'::bytea then 'image/webp'
    when length(p) >= 3 and substring(p from 1 for 3) = '\xffd8ff'::bytea then 'image/jpeg'
    when length(p) >= 8 and substring(p from 1 for 8) = '\x89504e470d0a1a0a'::bytea then 'image/png'
  end
$$;

-- painel: guarda (ou troca) a foto de um serviço. d = {id, dados: base64 (com ou sem "data:...;base64,")}
create or replace function ag_x_servico_foto_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := ag_uuid(d->>'id');
        v_txt text := d->>'dados';
        v_bytes bytea; v_mime text; v_ver text;
begin
  if v_id is null or not exists(select 1 from ag_servicos s where s.id = v_id and s.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  if v_txt is null then return jsonb_build_object('ok', false, 'motivo', 'foto_invalida'); end if;
  v_txt := regexp_replace(v_txt, '^data:[a-z]+/[a-z0-9.+-]+;base64,', '');
  if length(v_txt) > 560000 then return jsonb_build_object('ok', false, 'motivo', 'foto_grande'); end if;
  begin
    v_bytes := decode(v_txt, 'base64');
  exception when others then
    return jsonb_build_object('ok', false, 'motivo', 'foto_invalida');
  end;
  if v_bytes is null or length(v_bytes) < 16 then return jsonb_build_object('ok', false, 'motivo', 'foto_invalida'); end if;
  if length(v_bytes) > 409600 then return jsonb_build_object('ok', false, 'motivo', 'foto_grande'); end if;
  v_mime := ag_foto_tipo(v_bytes);
  if v_mime is null then return jsonb_build_object('ok', false, 'motivo', 'foto_tipo'); end if;
  v_ver := left(md5(v_bytes), 12);
  insert into ag_servico_fotos(servico_id, barbearia_id, mime, dados, tamanho, versao, atualizado_em)
  values (v_id, b, v_mime, v_bytes, length(v_bytes), v_ver, now())
  on conflict (servico_id) do update
     set barbearia_id = excluded.barbearia_id, mime = excluded.mime, dados = excluded.dados,
         tamanho = excluded.tamanho, versao = excluded.versao, atualizado_em = now();
  update ag_servicos set foto_v = v_ver where id = v_id and barbearia_id = b;
  return jsonb_build_object('ok', true, 'id', v_id, 'foto_v', v_ver, 'mime', v_mime, 'tamanho', length(v_bytes));
end; $$;

-- painel: tira a foto de um serviço
create or replace function ag_x_servico_foto_apagar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_id uuid := ag_uuid(d->>'id');
begin
  if v_id is null or not exists(select 1 from ag_servicos s where s.id = v_id and s.barbearia_id = b) then
    return jsonb_build_object('ok', false, 'motivo', 'nao_encontrado'); end if;
  delete from ag_servico_fotos where servico_id = v_id and barbearia_id = b;
  update ag_servicos set foto_v = null where id = v_id and barbearia_id = b;
  return jsonb_build_object('ok', true, 'id', v_id);
end; $$;

-- a foto para a função ag-foto, que chama com a chave de serviço (ninguém mais executa)
create or replace function ag_foto_servico(p_servico uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('mime', f.mime, 'versao', f.versao, 'tamanho', f.tamanho,
                            'dados', translate(encode(f.dados, 'base64'), E'\n', ''))
    from ag_servico_fotos f
   where f.servico_id = p_servico
$$;



-- ---------------------------------------------------------------- painel: quem pode e qual função responde

-- ações novas: foto do serviço (como editar um serviço: Configurações) (base: 029_promocoes.sql)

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
  return false;
end; $$;



-- ações novas: foto do serviço (base: 029_promocoes.sql)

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
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;



-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
-- Nenhuma destas é pública: as do painel passam pelo ag_adm; a dos bytes é só da função ag-foto.
revoke all on function ag_foto_tipo(bytea) from public, anon, authenticated;
revoke all on function ag_x_servico_foto_salvar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_x_servico_foto_apagar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_foto_servico(uuid) from public, anon, authenticated;
grant execute on function ag_foto_servico(uuid) to service_role;
