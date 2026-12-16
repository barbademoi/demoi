-- 017: Instagram e WhatsApp da barbearia no site de agendamento (ícones clicáveis).
-- Só mexe no sistema novo: tabela ag_config e funções ag_*. Pode rodar de novo.
--
-- Os dois ficam em Configurações, no painel. O site lê os dois para montar os links:
--   Instagram: https://www.instagram.com/<usuário>/
--   WhatsApp:  https://wa.me/<55 + DDD + número>
-- Vazio = o ícone some do site.

alter table ag_config add column if not exists instagram text;
alter table ag_config add column if not exists whatsapp text;

-- ---------------------------------------------------------------- conferência dos valores
-- Instagram: aceita "@usuario", "usuario" ou o link do perfil (com ou sem https, www e ?utm...).
-- Devolve o usuário em minúsculas, ou null se não for um usuário válido.
create or replace function ag_instagram_ok(p text) returns text
language sql immutable set search_path = public as $$
  select case when u ~ '^[a-z0-9._]{1,30}$' and u ~ '[a-z0-9]'
               and u not in ('p','reel','reels','stories','explore','accounts','tv','direct','share')
              then u end
    from (select regexp_replace(regexp_replace(regexp_replace(lower(btrim(coalesce(p, ''))),
                 '^(https?://)?(www\.|m\.)?(instagram\.com|instagr\.am)/', ''),
                 '[/?#].*$', ''),
                 '^@+', '') as u) x
$$;

-- WhatsApp: aceita qualquer formato com DDD ("(35) 99999-0000", "+55 35 99999-0000", "035...").
-- Devolve só números com o 55 na frente (o formato do wa.me), ou null se não for um telefone do Brasil:
-- DDD que existe, celular com 9 números começando por 9 ou fixo com 8 começando por 2 a 5.
-- Com "+" na frente e sem o 55, é de outro país: recusa.
create or replace function ag_whatsapp_ok(p text) returns text
language sql immutable set search_path = public as $$
  select case when t ~ '^55(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])(9[0-9]{8}|[2-5][0-9]{7})$'
               and not (btrim(coalesce(p, '')) like '+%' and d !~ '^55')
              then t end
    from (select d, case when length(d) in (10, 11) then '55' || d else d end as t
            from (select regexp_replace(regexp_replace(coalesce(p, ''), '\D', '', 'g'), '^0+', '') as d) y) x
$$;

-- ---------------------------------------------------------------- painel: salvar configurações
-- igual à 011, mais o Instagram e o WhatsApp. Valor inválido não salva nada (devolve o motivo).
create or replace function ag_x_config_salvar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_link text := nullif(btrim(coalesce(d->>'clube_link_pagamento','')),'');
  v_ig text := nullif(btrim(coalesce(d->>'instagram','')),'');
  v_wa text := nullif(btrim(coalesce(d->>'whatsapp','')),'');
begin
  if v_link is not null and ag_link_ok(v_link) is null then
    return jsonb_build_object('ok',false,'motivo','link'); end if;
  if v_ig is not null and ag_instagram_ok(v_ig) is null then
    return jsonb_build_object('ok',false,'motivo','instagram'); end if;
  if v_wa is not null and ag_whatsapp_ok(v_wa) is null then
    return jsonb_build_object('ok',false,'motivo','whatsapp'); end if;
  update ag_config set
    fechamento = coalesce(nullif(d->>'fechamento','')::time, fechamento),
    passo_min = least(greatest(coalesce(nullif(d->>'passo_min','')::int, passo_min), 5), 120),
    clube_limite = greatest(coalesce(nullif(d->>'clube_limite','')::int, clube_limite), 0),
    clube_janela_dias = greatest(coalesce(nullif(d->>'clube_janela_dias','')::int, clube_janela_dias), 1),
    antecedencia_min = greatest(coalesce(nullif(d->>'antecedencia_min','')::int, antecedencia_min), 0),
    cancelar_antecedencia_min = greatest(coalesce(nullif(d->>'cancelar_antecedencia_min','')::int, cancelar_antecedencia_min), 0),
    remarcar_antecedencia_min = greatest(coalesce(nullif(d->>'remarcar_antecedencia_min','')::int, remarcar_antecedencia_min), 0),
    cancel_em_cima_min = least(greatest(coalesce(nullif(d->>'cancel_em_cima_min','')::int, cancel_em_cima_min), 0), 10080),
    fila_ativa = coalesce((d->>'fila_ativa')::boolean, fila_ativa),
    fila_limite_dia = least(greatest(coalesce(nullif(d->>'fila_limite_dia','')::int, fila_limite_dia), 1), 50),
    dias_a_frente = least(greatest(coalesce(nullif(d->>'dias_a_frente','')::int, dias_a_frente), 1), 120),
    comissao_desconta_taxa = coalesce((d->>'comissao_desconta_taxa')::boolean, comissao_desconta_taxa),
    barbearia_nome = coalesce(nullif(btrim(coalesce(d->>'barbearia_nome','')),''), barbearia_nome),
    clube_link_pagamento = case when d ? 'clube_link_pagamento' then ag_link_ok(v_link) else clube_link_pagamento end,
    atraso_site = coalesce((d->>'atraso_site')::boolean, atraso_site),
    atraso_dias_max = least(greatest(coalesce(nullif(d->>'atraso_dias_max','')::int, atraso_dias_max), 0), 365),
    instagram = case when d ? 'instagram' then ag_instagram_ok(v_ig) else instagram end,
    whatsapp = case when d ? 'whatsapp' then ag_whatsapp_ok(v_wa) else whatsapp end,
    atualizado_em = now()
  where barbearia_id = b;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- Demôi já começa com o Instagram dela
-- O WhatsApp fica vazio até ser preenchido no painel (o sistema não tinha esse número guardado).
update ag_config set instagram = 'demoibarbearia'
 where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7' and instagram is null;

-- ---------------------------------------------------------------- permissões
-- o site lê só estas duas colunas novas; salvar continua só pelo painel (ag_adm, com a senha)
grant select (instagram, whatsapp) on ag_config to anon, authenticated;
revoke all on function ag_instagram_ok(text), ag_whatsapp_ok(text) from public, anon, authenticated;
revoke all on function ag_x_config_salvar(uuid,jsonb) from public, anon, authenticated;
