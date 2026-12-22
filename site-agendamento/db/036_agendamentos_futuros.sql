-- ============================================================================
-- 036: AGENDAMENTOS FUTUROS DO AGENDA SERVIÇO
--
-- No dia da troca de sistema, os horários que os clientes já marcaram no Agenda Serviço precisam
-- aparecer na agenda nova. A extensão do Chrome lê a agenda de lá, dia por dia, e baixa um arquivo.
-- O painel abre esse arquivo, mostra a prévia e grava.
--
-- 1) ag_fut_processar: confere e grava um pedaço do arquivo (dias inteiros). Para cada horário acha o
--    profissional e os serviços pelo nome (ou pela escolha do dono), calcula o fim e grava com origem
--    'agenda_servico'. Nunca manda confirmação, nem aviso no painel, nem no app do cliente. Horário
--    com mais de um serviço que a extensão não conseguiu ler entra com o serviço que o dono escolher
--    e uma observação na comanda ("confira os serviços"). Horário
--    que fica em cima de outro, ou fora do horário de trabalho, entra marcado como encaixe. Só fica
--    de fora quem cai no mesmo minuto de outro cliente já marcado aqui com o mesmo profissional, ou
--    veio com dia ou hora que não deu para ler: esses voltam numa lista à parte ("fora"), inteira.
-- 2) A prévia (ag_x_fut_previa) roda o mesmo código e desfaz tudo no final: o que ela mostra é o que
--    a importação faz.
-- 3) Cada importação é um lote (ag_fut_lotes). "Desfazer" tira os horários do lote em que ninguém
--    mexeu e os bloqueios do lote. Importar o mesmo arquivo de novo não duplica (as_id = o número do
--    agendamento no Agenda Serviço).
-- 4) Bloqueios do Agenda Serviço também entram (opcional), menos os que caem fora do horário de
--    trabalho do profissional (ali o sistema novo já não oferece horário).
-- Lembretes do WhatsApp: seguem a chave do painel, como em qualquer horário. Com o WhatsApp
-- desligado nada é programado; quando o dono ligar, os lembretes dos próximos horários são refeitos.
-- Só mexe em tabelas e funções ag_* do sistema novo. Pode rodar de novo.
-- ============================================================================

-- ---------------------------------------------------------------- tabelas
create table if not exists ag_fut_lotes(
  id uuid primary key default gen_random_uuid(),
  barbearia_id uuid not null,
  arquivo text,
  de date,
  ate date,
  criado_em timestamptz not null default now(),
  desfeito_em timestamptz,
  resumo jsonb
);
create index if not exists ag_fut_lotes_b on ag_fut_lotes(barbearia_id, criado_em desc);
alter table ag_fut_lotes enable row level security;
revoke all on ag_fut_lotes from public, anon, authenticated;

alter table ag_agendamentos add column if not exists fut_lote uuid references ag_fut_lotes(id) on delete set null;
alter table ag_agendamentos add column if not exists as_id text;   -- número do agendamento no Agenda Serviço
alter table ag_bloqueios    add column if not exists fut_lote uuid references ag_fut_lotes(id) on delete set null;
alter table ag_bloqueios    add column if not exists as_id text;
create index if not exists ag_agendamentos_as_id    on ag_agendamentos(barbearia_id, as_id) where as_id is not null;
create index if not exists ag_agendamentos_fut_lote on ag_agendamentos(fut_lote) where fut_lote is not null;
create index if not exists ag_bloqueios_as_id       on ag_bloqueios(barbearia_id, as_id) where as_id is not null;
create index if not exists ag_bloqueios_fut_lote    on ag_bloqueios(fut_lote) where fut_lote is not null;

-- ---------------------------------------------------------------- ajudantes
-- a importação está gravando: os gatilhos de aviso ficam quietos. A marca vale até o fim da transação
-- (cada chamada do painel é uma), porque o aviso do painel só roda no fim dela.
create or replace function ag_fut_quieto() returns boolean
language sql stable as $$
  select coalesce(current_setting('ag.fut', true), '') = 'on' $$;

create or replace function ag_fut_dia(p text) returns date
language plpgsql immutable as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}$' then return null; end if;
  return p::date;
exception when others then return null;
end; $$;

create or replace function ag_fut_hora(p text) returns time
language plpgsql immutable as $$
begin
  if p is null or p !~ '^\d{1,2}:\d{2}(:\d{2})?$' then return null; end if;
  return date_trunc('minute', p::time);
exception when others then return null;
end; $$;

-- o serviço do cadastro com esse nome (o mesmo nome sem pontuação, ou as mesmas palavras)
create or replace function ag_fut_servico(b uuid, p_nome text) returns uuid
language sql stable set search_path = public as $$
  select s.id from ag_servicos s
   where s.barbearia_id = b and ag_imp_k(p_nome) <> ''
     and (ag_imp_k(s.nome) = ag_imp_k(p_nome) or ag_imp_kw(s.nome) = ag_imp_kw(p_nome))
   order by (ag_imp_k(s.nome) = ag_imp_k(p_nome)) desc, s.ativo desc, s.ordem nulls last, s.nome
   limit 1 $$;

-- soma 1 no contador k
create or replace function ag_fut_mais(j jsonb, k text) returns jsonb
language sql immutable as $$
  select jsonb_set(coalesce(j, '{}'::jsonb), array[k], to_jsonb(coalesce((j->>k)::int, 0) + 1)) $$;

-- soma dois grupos de contadores
create or replace function ag_fut_soma(a jsonb, b jsonb) returns jsonb
language sql immutable as $$
  select coalesce(jsonb_object_agg(y.k, y.v), '{}'::jsonb) from (
    select x.k, sum(x.v)::int as v from (
      select key as k, (value #>> '{}')::int as v from jsonb_each(coalesce(a, '{}'::jsonb)) where jsonb_typeof(value) = 'number'
      union all
      select key, (value #>> '{}')::int from jsonb_each(coalesce(b, '{}'::jsonb)) where jsonb_typeof(value) = 'number') x
     group by x.k) y $$;

-- ---------------------------------------------------------------- confere e grava um pedaço do arquivo
-- d = { lote, arquivo, de, ate, com_bloqueios,
--       mapa_prof: { "nome no Agenda Serviço": "id do profissional" | "pular" },
--       mapa_serv: { "nome no Agenda Serviço": "id do serviço" },
--       agendamentos: [ {id, dia, hora, ate, profissional, cliente, telefone, servicos: [nomes], servico_texto} ],
--       bloqueios:    [ {id, dia, hora, fim, profissional, nome} ] }
-- Devolve os contadores, os nomes de profissional e de serviço com o que cada um casou, os horários
-- por dia, uma lista do que entrou e merece ser olhado ("problemas") e a lista inteira de quem NÃO
-- entrou ("fora"). Sempre grava: a prévia chama e desfaz.
create or replace function ag_fut_processar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare
  c ag_config;
  v_lote uuid := ag_uuid(d->>'lote');
  v_mp jsonb := case when jsonb_typeof(d->'mapa_prof') = 'object' then d->'mapa_prof' else '{}'::jsonb end;
  v_ms jsonb := case when jsonb_typeof(d->'mapa_serv') = 'object' then d->'mapa_serv' else '{}'::jsonb end;
  v_com_bl boolean := coalesce((d->>'com_bloqueios')::boolean, true);
  e jsonb; x text; sv ag_servicos;
  v_dia date; v_ini time; v_ate time; v_fim time; v_prof text; v_barb uuid; v_tel text; v_chave text; v_nome text;
  v_asid text; v_sid uuid; v_sids uuid[]; v_sn text; v_dur int; v_durf int; v_clube boolean; v_mot text;
  v_ag uuid; v_membro boolean; v_falta text; v_outro text; i int; v_m int; v_nl boolean;
  v_dsis int; v_semtel boolean;
  na jsonb := '{}'::jsonb;      -- contadores dos agendamentos
  nb jsonb := '{}'::jsonb;      -- contadores dos bloqueios
  v_profs jsonb := '{}'::jsonb; -- nome no arquivo -> {id, n, pular}
  v_servs jsonb := '{}'::jsonb; -- nome no arquivo -> {id, n}
  v_dias jsonb := '{}'::jsonb;  -- dia -> quantos entram
  v_prob jsonb := '[]'::jsonb;  -- entrou, mas merece ser olhado (até 80 por chamada)
  v_fora jsonb := '[]'::jsonb;  -- NÃO entrou: lista inteira (o pedaço tem no máximo 400 itens)
  v_vistos text[] := '{}';
begin
  select * into c from ag_config where barbearia_id = b;
  if jsonb_typeof(coalesce(d->'agendamentos', '[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(d->'bloqueios', '[]'::jsonb)) <> 'array' then
    return jsonb_build_object('ok', false, 'motivo', 'arquivo');
  end if;
  if jsonb_array_length(coalesce(d->'agendamentos', '[]'::jsonb)) + jsonb_array_length(coalesce(d->'bloqueios', '[]'::jsonb)) > 400 then
    return jsonb_build_object('ok', false, 'motivo', 'pedaco_grande');
  end if;
  if v_lote is null then
    insert into ag_fut_lotes(barbearia_id, arquivo, de, ate)
    values (b, left(nullif(btrim(coalesce(d->>'arquivo', '')), ''), 120), ag_fut_dia(d->>'de'), ag_fut_dia(d->>'ate'))
    returning id into v_lote;
  elsif not exists(select 1 from ag_fut_lotes where id = v_lote and barbearia_id = b and desfeito_em is null) then
    return jsonb_build_object('ok', false, 'motivo', 'lote');
  end if;
  perform set_config('ag.fut', 'on', true);

  -- ---------------------------------------------------------------- agendamentos
  for e in select value from jsonb_array_elements(coalesce(d->'agendamentos', '[]'::jsonb)) loop
    na := ag_fut_mais(na, 'total');
    v_dia := ag_fut_dia(e->>'dia'); v_ini := ag_fut_hora(e->>'hora'); v_ate := ag_fut_hora(e->>'ate');
    v_prof := left(btrim(coalesce(e->>'profissional', '')), 80);
    v_nome := left(btrim(regexp_replace(coalesce(e->>'cliente', ''), '\s+', ' ', 'g')), 120);
    v_tel := left(btrim(coalesce(e->>'telefone', '')), 30);
    v_asid := nullif(left(btrim(coalesce(e->>'id', '')), 40), '');
    if v_dia is null or v_ini is null or v_prof = '' or v_dia > ag_hoje() + 400 then
      na := ag_fut_mais(na, 'invalidos');
      v_fora := v_fora || jsonb_build_object('t', 'invalido', 'dia', left(e->>'dia', 12), 'hora', left(e->>'hora', 8), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;
    if (v_dia + v_ini) <= ag_agora() then na := ag_fut_mais(na, 'passados'); continue; end if;

    -- profissional: a escolha do dono vale; sem escolha, o mesmo nome ou apelido
    if not (v_profs ? v_prof) then
      x := v_mp->>v_prof;
      v_barb := null;
      if x is distinct from 'pular' then
        select br.id into v_barb from ag_barbeiros br where br.barbearia_id = b and br.id = ag_uuid(x);
        if v_barb is null then
          v_barb := ag_imp_barbeiro(b, v_prof);
          if v_barb is not null and not exists(select 1 from ag_barbeiros br where br.id = v_barb and br.ativo) then v_barb := null; end if;
        end if;
      end if;
      v_profs := v_profs || jsonb_build_object(v_prof, jsonb_build_object('id', v_barb, 'n', 0, 'pular', x is not distinct from 'pular'));
    end if;
    v_barb := ag_uuid(v_profs->v_prof->>'id');
    v_profs := jsonb_set(v_profs, array[v_prof, 'n'], to_jsonb((v_profs->v_prof->>'n')::int + 1));
    if (v_profs->v_prof->>'pular')::boolean then na := ag_fut_mais(na, 'pulados'); continue; end if;
    if v_barb is null then na := ag_fut_mais(na, 'sem_profissional'); continue; end if;

    -- já veio numa importação anterior (ou duas vezes no mesmo arquivo)
    if v_asid is not null then
      if v_asid = any(v_vistos)
         or exists(select 1 from ag_agendamentos a where a.barbearia_id = b and a.as_id = v_asid) then
        na := ag_fut_mais(na, 'ja_importados'); continue;
      end if;
      v_vistos := v_vistos || v_asid;
    end if;

    -- cliente
    v_chave := ag_chave(v_tel);
    if length(v_nome) < 2 then v_nome := 'Cliente sem nome'; end if;
    v_semtel := length(v_chave) < 10;
    if v_semtel then
      v_tel := ''; v_chave := 'as:' || coalesce(nullif(ag_imp_norm(v_nome), ''), 'sem nome');
    end if;

    -- serviços: cada nome precisa casar com um serviço do cadastro (ou com a escolha do dono)
    v_sids := '{}'; v_falta := null; v_dur := 0; v_clube := false;
    -- a extensão não conseguiu ler os serviços (horário com mais de um): o dono escolhe um para todos
    v_nl := not (jsonb_typeof(e->'servicos') = 'array' and jsonb_array_length(e->'servicos') > 0);
    for v_sn in
      select left(btrim(t.n), 120) from jsonb_array_elements_text(
        case when jsonb_typeof(e->'servicos') = 'array' and jsonb_array_length(e->'servicos') > 0
             then e->'servicos' else '["(não lido)"]'::jsonb end) t(n)
    loop
      if v_sn = '' then v_sn := '(não lido)'; end if;
      if not (v_servs ? v_sn) then
        select s.id into v_sid from ag_servicos s where s.barbearia_id = b and s.id = ag_uuid(v_ms->>v_sn);
        if v_sid is null and v_sn <> '(não lido)' then v_sid := ag_fut_servico(b, v_sn); end if;
        v_servs := v_servs || jsonb_build_object(v_sn, jsonb_build_object('id', v_sid, 'n', 0));
      end if;
      v_sid := ag_uuid(v_servs->v_sn->>'id');
      v_servs := jsonb_set(v_servs, array[v_sn, 'n'], to_jsonb((v_servs->v_sn->>'n')::int + 1));
      if v_sid is null then v_falta := v_sn; continue; end if;
      if v_sid = any(v_sids) then continue; end if;
      select * into sv from ag_servicos where id = v_sid;
      v_sids := v_sids || v_sid;
      v_dur := v_dur + ag_dur(v_barb, v_sid);
      if sv.is_clube then v_clube := true; end if;
    end loop;
    if v_falta is not null or cardinality(v_sids) = 0 then
      na := ag_fut_mais(na, 'sem_servico');
      continue;
    end if;

    -- fim: "ate" é a próxima linha da agenda de lá. Ela só vale quando fica perto da duração do
    -- sistema novo (até 15 min a menos, até 30 a mais): mais curta que isso costuma ser um encaixe
    -- no meio do horário; mais longa, um intervalo sem linha. Fora dessa faixa vale a duração daqui.
    v_m := case when v_ate is not null then ag_t2m(v_ate) - ag_t2m(v_ini) end;
    v_dsis := case when v_dur > 0 then v_dur else greatest(coalesce(c.passo_min, 15), 30) end;
    if v_nl then
      -- serviços não lidos: a próxima linha é a única pista do tamanho. Nunca menor que o serviço
      -- que o dono escolheu, e até 3 horas.
      v_durf := case when v_m is not null and v_m >= 10 then greatest(least(v_m, 180), v_dsis) else v_dsis end;
    elsif v_m is not null and v_m >= greatest(v_dsis - 15, 10) and v_m <= v_dsis + 30 then
      v_durf := v_m;
    else
      v_durf := v_dsis;
    end if;
    v_durf := least(v_durf, 1439 - ag_t2m(v_ini));
    if v_durf < 5 then
      na := ag_fut_mais(na, 'invalidos');
      v_fora := v_fora || jsonb_build_object('t', 'invalido', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      continue;
    end if;
    v_fim := ag_m2t(ag_t2m(v_ini) + v_durf);

    -- o mesmo minuto do mesmo profissional já tem alguém
    select a.cliente_chave into v_outro from ag_agendamentos a
     where a.barbeiro_id = v_barb and a.data = v_dia and a.inicio = v_ini and a.status = 'confirmado' limit 1;
    if found then
      if v_outro = v_chave then
        na := ag_fut_mais(na, 'ja_existe');
      else
        na := ag_fut_mais(na, 'ocupado');
        v_fora := v_fora || jsonb_build_object('t', 'ocupado', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      end if;
      continue;
    end if;

    -- em cima de outro horário, de um bloqueio ou fora do horário de trabalho: entra como encaixe
    v_mot := coalesce(ag_fora(b, v_barb, v_dia, ag_t2m(v_ini), ag_t2m(v_ini) + v_durf, 'painel'),
                      ag_conflito(b, v_barb, v_dia, v_ini, v_fim, null));
    if v_mot is not null then
      na := ag_fut_mais(na, case v_mot when 'ocupado' then 'em_cima' when 'bloqueado' then 'sobre_bloqueio' else 'fora_horario' end);
      if jsonb_array_length(v_prob) < 80 then
        v_prob := v_prob || jsonb_build_object('t', case v_mot when 'ocupado' then 'em_cima' when 'bloqueado' then 'sobre_bloqueio' else 'fora_horario' end,
                    'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
      end if;
    end if;

    -- serviço do clube para quem não tem plano no painel: entra, e o dono confere em Clube
    if v_clube then
      na := ag_fut_mais(na, 'clube');
      if left(v_chave, 3) = 'as:' or not exists(select 1 from ag_assinantes s
                      where s.barbearia_id = b and s.telefone_chave = ag_titular(b, v_chave)
                        and s.status in ('ativo', 'inadimplente') and not s.excluido) then
        na := ag_fut_mais(na, 'clube_sem_plano');
        if jsonb_array_length(v_prob) < 80 then
          v_prob := v_prob || jsonb_build_object('t', 'clube_sem_plano', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
        end if;
      end if;
    end if;

    begin
      v_membro := case when left(v_chave, 3) = 'as:' then false else ag_membro_desc(b, v_chave) end;
      insert into ag_agendamentos(barbearia_id, barbeiro_id, cliente_nome, cliente_telefone, cliente_chave, data, inicio, fim,
                                  duracao_min, is_clube, origem, encaixe, fut_lote, as_id, obs)
      values (b, v_barb, v_nome, v_tel, v_chave, v_dia, v_ini, v_fim, v_durf, v_clube, 'agenda_servico', v_mot is not null, v_lote, v_asid,
              case when v_nl then left('Veio do Agenda Serviço com ' || coalesce(nullif(btrim(e->>'servico_texto'), ''), 'mais de um serviço')
                                       || ': confira os serviços.', 200) end)
      returning id into v_ag;
      insert into ag_agendamento_servicos(agendamento_id, servico_id, nome, duracao_min, preco, tipo, is_clube)
      select v_ag, s2.id, s2.nome, ag_dur(v_barb, s2.id), ag_preco_p(b, v_barb, s2.id, v_membro, v_dia, v_ini),
             case when s2.is_adicional then 'adicional' else 'principal' end, s2.is_clube
        from unnest(v_sids) with ordinality u(sid, ord) join ag_servicos s2 on s2.id = u.sid
       order by u.ord;
      if v_tel <> '' then perform ag_cliente_upsert(b, v_nome, v_tel); end if;
      na := ag_fut_mais(na, 'entram');
      if v_semtel then na := ag_fut_mais(na, 'sem_telefone'); end if;
      if v_nl then na := ag_fut_mais(na, 'nao_lidos'); end if;
      v_dias := ag_fut_mais(v_dias, v_dia::text);
    exception when unique_violation then
      na := ag_fut_mais(na, 'ocupado');
      v_fora := v_fora || jsonb_build_object('t', 'ocupado', 'dia', v_dia, 'hora', to_char(v_ini, 'HH24:MI'), 'prof', v_prof, 'cliente', v_nome);
    end;
  end loop;

  -- ---------------------------------------------------------------- bloqueios
  for e in select value from jsonb_array_elements(coalesce(d->'bloqueios', '[]'::jsonb)) loop
    nb := ag_fut_mais(nb, 'total');
    if not v_com_bl then nb := ag_fut_mais(nb, 'pulados'); continue; end if;
    v_dia := ag_fut_dia(e->>'dia'); v_ini := ag_fut_hora(e->>'hora'); v_fim := ag_fut_hora(e->>'fim');
    v_prof := left(btrim(coalesce(e->>'profissional', '')), 80);
    v_asid := nullif(left(btrim(coalesce(e->>'id', '')), 40), '');
    if v_dia is null or v_ini is null or v_fim is null or v_fim <= v_ini or v_prof = '' or v_dia > ag_hoje() + 400 then
      nb := ag_fut_mais(nb, 'invalidos'); continue;
    end if;
    if (v_dia + v_fim) <= ag_agora() then nb := ag_fut_mais(nb, 'passados'); continue; end if;
    if not (v_profs ? v_prof) then
      x := v_mp->>v_prof;
      v_barb := null;
      if x is distinct from 'pular' then
        select br.id into v_barb from ag_barbeiros br where br.barbearia_id = b and br.id = ag_uuid(x);
        if v_barb is null then
          v_barb := ag_imp_barbeiro(b, v_prof);
          if v_barb is not null and not exists(select 1 from ag_barbeiros br where br.id = v_barb and br.ativo) then v_barb := null; end if;
        end if;
      end if;
      v_profs := v_profs || jsonb_build_object(v_prof, jsonb_build_object('id', v_barb, 'n', 0, 'pular', x is not distinct from 'pular'));
    end if;
    v_barb := ag_uuid(v_profs->v_prof->>'id');
    if (v_profs->v_prof->>'pular')::boolean then nb := ag_fut_mais(nb, 'pulados'); continue; end if;
    if v_barb is null then nb := ag_fut_mais(nb, 'sem_profissional'); continue; end if;
    if (v_asid is not null and (('b:' || v_asid || ':' || v_dia) = any(v_vistos)
          or exists(select 1 from ag_bloqueios q where q.barbearia_id = b and q.as_id = v_asid and q.data = v_dia)))
       or exists(select 1 from ag_bloqueios q where q.barbearia_id = b and q.barbeiro_id = v_barb and q.data = v_dia
                    and q.inicio <= v_ini and q.fim >= v_fim) then
      nb := ag_fut_mais(nb, 'ja'); continue;
    end if;
    if v_asid is not null then v_vistos := v_vistos || ('b:' || v_asid || ':' || v_dia); end if;
    -- fora do horário de trabalho o sistema novo já não oferece horário
    if not exists(select 1 from ag_janelas(b, v_barb, v_dia, 'painel') j where j.ini < ag_t2m(v_fim) and j.fim > ag_t2m(v_ini)) then
      nb := ag_fut_mais(nb, 'fechado'); continue;
    end if;
    insert into ag_bloqueios(barbearia_id, barbeiro_id, data, inicio, fim, motivo, fut_lote, as_id)
    values (b, v_barb, v_dia, v_ini, v_fim, nullif(left(btrim(coalesce(e->>'nome', '')), 80), ''), v_lote, v_asid);
    nb := ag_fut_mais(nb, 'entram');
  end loop;

  update ag_fut_lotes
     set resumo = coalesce(resumo, '{}'::jsonb)
                  || jsonb_build_object('ag', ag_fut_soma(resumo->'ag', na), 'bl', ag_fut_soma(resumo->'bl', nb))
   where id = v_lote;
  return jsonb_build_object('ok', true, 'lote', v_lote, 'ag', na, 'bl', nb, 'profissionais', v_profs, 'servicos', v_servs,
                            'por_dia', v_dias, 'problemas', v_prob, 'fora', v_fora);
end; $$;

-- ---------------------------------------------------------------- painel
-- prévia: roda a importação de verdade e desfaz. O que ela mostra é o que a importação faz.
create or replace function ag_x_fut_previa(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare r jsonb;
begin
  begin
    r := ag_fut_processar(b, d - 'lote');
    raise exception using errcode = 'FU001', message = 'fut_previa';
  exception when sqlstate 'FU001' then null;     -- desfaz tudo o que a prévia gravou
  end;
  return (r - 'lote') || jsonb_build_object('previa', true,
    'wa_ligado', coalesce((select w.ligado from ag_wa_config w where w.barbearia_id = b), false));
end; $$;

create or replace function ag_x_fut_importar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
begin
  return ag_fut_processar(b, d);
end; $$;

-- as importações já feitas, com o que aconteceu com cada uma
create or replace function ag_x_fut_lotes(b uuid, d jsonb) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('ok', true,
    'lotes', coalesce((select jsonb_agg(z.j order by z.criado_em desc) from (
       select l.criado_em, jsonb_build_object('id', l.id, 'arquivo', l.arquivo, 'de', l.de, 'ate', l.ate,
                'criado_em', l.criado_em, 'desfeito_em', l.desfeito_em, 'resumo', l.resumo,
                'agendamentos', (select count(*) from ag_agendamentos a where a.fut_lote = l.id),
                'na_agenda', (select count(*) from ag_agendamentos a where a.fut_lote = l.id and a.status = 'confirmado' and a.data >= ag_hoje()),
                'atendidos', (select count(*) from ag_agendamentos a where a.fut_lote = l.id and a.status = 'concluido'),
                'desmarcados', (select count(*) from ag_agendamentos a where a.fut_lote = l.id and a.status in ('cancelado', 'nao_compareceu')),
                'primeiro', (select min(a.data) from ag_agendamentos a where a.fut_lote = l.id),
                'ultimo', (select max(a.data) from ag_agendamentos a where a.fut_lote = l.id),
                'bloqueios', (select count(*) from ag_bloqueios q where q.fut_lote = l.id)) j
         from ag_fut_lotes l where l.barbearia_id = b
        order by l.criado_em desc limit 30) z), '[]'::jsonb),
    'futuros', (select count(*) from ag_agendamentos a where a.barbearia_id = b and a.status = 'confirmado' and a.data >= ag_hoje()),
    'futuros_as', (select count(*) from ag_agendamentos a where a.barbearia_id = b and a.status = 'confirmado' and a.data >= ag_hoje()
                      and a.fut_lote is not null))
$$;

-- desfaz uma importação: saem os horários do lote em que ninguém mexeu (ainda marcados, sem pagamento,
-- sem remarcação e sem edição na comanda) e os bloqueios do lote. O que já foi atendido, desmarcado,
-- pago, remarcado ou editado fica. Os horários saem de vez: não contam como cancelamento do cliente.
-- Sai em partes (d.limite horários por chamada, 150 se não vier): enquanto a resposta trouxer
-- "resta", o painel chama de novo. Os bloqueios saem e o lote fecha na última chamada.
create or replace function ag_x_fut_desfazer(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare l ag_fut_lotes; v_ids uuid[]; n_ag int := 0; n_fica int := 0; n_bl int := 0; v_resta boolean := false;
  v_lim int := least(greatest(coalesce(ag_int(d->>'limite'), 150), 10), 500);
begin
  select * into l from ag_fut_lotes where barbearia_id = b and id = ag_uuid(d->>'lote') for update;
  if l.id is null then return jsonb_build_object('ok', false, 'motivo', 'lote'); end if;
  perform set_config('ag.fut', 'on', true);
  select array_agg(t.id) into v_ids from (
    select a.id from ag_agendamentos a
     where a.barbearia_id = b and a.fut_lote = l.id and a.status = 'confirmado'
       and a.remarcacoes = 0 and a.remarcacoes_site = 0
       and a.atualizado_em = a.criado_em           -- ninguém editou a comanda
       and coalesce(a.credito_usado, 0) = 0 and coalesce(a.a_receber, 0) = 0
       and not exists(select 1 from ag_pagamentos p where p.agendamento_id = a.id)
       and not exists(select 1 from ag_vendas_produtos v where v.agendamento_id = a.id)
       and not exists(select 1 from ag_checkouts k where k.agendamento_id = a.id)
     order by a.data, a.inicio, a.id limit v_lim + 1) t;
  v_resta := coalesce(cardinality(v_ids), 0) > v_lim;   -- ainda tem mais para tirar na próxima chamada
  if v_resta then v_ids := v_ids[1:v_lim]; end if;
  if v_ids is not null then
    -- o que estava esperando para sair para esses horários não sai mais
    update ag_wa_saida set status = 'cancelado', motivo = 'importação desfeita', atualizado_em = now()
     where barbearia_id = b and ref_id = any(v_ids) and status = 'pendente';
    update ag_app_fila set status = 'anulado'
     where barbearia_id = b and ref_id = any(v_ids) and status = 'pendente';
    delete from ag_agendamentos where id = any(v_ids);
    get diagnostics n_ag = row_count;
  end if;
  n_ag := n_ag + coalesce((l.resumo->>'tirados')::int, 0);   -- soma com o que saiu nas chamadas anteriores
  if v_resta then
    update ag_fut_lotes set resumo = coalesce(resumo, '{}'::jsonb) || jsonb_build_object('tirados', n_ag) where id = l.id;
    return jsonb_build_object('ok', true, 'resta', true, 'tirados', n_ag);
  end if;
  select count(*) into n_fica from ag_agendamentos a where a.fut_lote = l.id;
  delete from ag_bloqueios where barbearia_id = b and fut_lote = l.id;
  get diagnostics n_bl = row_count;
  update ag_fut_lotes set desfeito_em = now(),
         resumo = coalesce(resumo, '{}'::jsonb) || jsonb_build_object('tirados', n_ag, 'ficaram', n_fica, 'bloqueios_tirados', n_bl)
   where id = l.id;
  return jsonb_build_object('ok', true, 'tirados', n_ag, 'ficaram', n_fica, 'bloqueios', n_bl);
end; $$;

-- ---------------------------------------------------------------- funções que já existiam (cópia com o trecho novo)
-- WhatsApp de horário novo. 036: horário que veio do Agenda Serviço não ganha confirmação (o cliente
-- já recebeu a de lá); os lembretes seguem a chave do painel, como em qualquer horário (base: 012_whatsapp.sql)
create or replace function ag_wa_tg_novo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform ag_wa_agendar_msgs(new.id, not ag_fut_quieto());
  exception when others then null;      -- o WhatsApp nunca trava o agendamento
  end;
  return null;
end; $$;

-- aviso do painel "Novo agendamento". 036: quieto durante a importação (base: 006_notificacoes.sql)
create or replace function ag_n_tg_novo() returns trigger
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; v_serv text; v_barb text; v_orig text;
begin
  begin
    if ag_fut_quieto() then return null; end if;      -- 036: a importação do Agenda Serviço não avisa ninguém
    select * into a from ag_agendamentos where id = new.id;
    if a.id is null or a.status <> 'confirmado' or a.data < ag_hoje() then return null; end if;
    v_serv := ag_n_servicos(a.id); v_barb := ag_n_barb(a.barbeiro_id); v_orig := ag_n_origem();
    perform ag_n_add(a.barbearia_id, 'novo',
      case when v_orig = 'site' then 'Novo agendamento pelo site' else 'Novo agendamento' end,
      'Novo agendamento recorrente',
      a.cliente_nome || ' · ' || v_barb || ' · ' || ag_n_dia(a.data) || ' às ' || to_char(a.inicio, 'HH24:MI') || coalesce(' · ' || v_serv, ''),
      a.cliente_nome || ' · ' || v_barb || ' · ' || to_char(a.inicio, 'HH24:MI') || coalesce(' · ' || v_serv, ''),
      a.barbeiro_id, a.data, a.id);
  exception when others then null;
  end;
  return null;
end; $$;

-- aviso do app do cliente "Horário marcado". 036: quieto durante a importação (base: 034_app_cliente.sql)
create or replace function ag_app_tg_novo() returns trigger
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; c ag_app_config; v_dias int; v_sem int;
begin
  begin
    if ag_fut_quieto() then return null; end if;      -- 036: a importação do Agenda Serviço não avisa ninguém
    if ag_n_origem() <> 'painel' then return null; end if;          -- quem marcou pelo site já sabe
    select * into c from ag_app_config where barbearia_id = new.barbearia_id;
    if c.barbearia_id is null or c.modo = 'desligado' or not c.avisar_marcado then return null; end if;
    select * into a from ag_agendamentos where id = new.id;
    if a.id is null or a.status <> 'confirmado' or a.imp_mes_id is not null then return null; end if;
    if (a.data + a.inicio) <= ag_agora() + interval '30 minutes' then return null; end if;
    if not ag_app_tem(a.barbearia_id, a.cliente_chave) then return null; end if;
    -- horário que repete: de quantas em quantas semanas (o menor intervalo entre as datas da série)
    if a.recorrencia_id is not null then
      select min(d) into v_dias from (
        select x.data - lag(x.data) over (order by x.data) as d from ag_agendamentos x
         where x.barbearia_id = a.barbearia_id and x.recorrencia_id = a.recorrencia_id and x.status = 'confirmado') s;
      v_sem := case when v_dias > 0 then greatest(round(v_dias / 7.0)::int, 1) end;
    end if;
    perform ag_app_por(a.barbearia_id, a.cliente_chave, 'marcado', a.id, ag_app_ref(a),
      'marcado:' || coalesce(a.recorrencia_id::text, a.id::text),
      'Horário marcado ✓',
      ag_app_quando(a.data, a.inicio) || coalesce(' com ' || ag_n_barb(a.barbeiro_id), '')
        || case when v_sem = 1 then '. Repete toda semana.'
                when v_sem > 1 then '. Repete a cada ' || v_sem || ' semanas.'
                else '.' end,
      '/?horarios=1', 'ag-' || a.id, now(), (a.data + a.inicio) at time zone 'America/Sao_Paulo');
  exception when others then null;    -- o celular do cliente nunca atrapalha a operação
  end;
  return null;
end; $$;

-- aviso do painel "Horário bloqueado / liberado". 036: quieto durante a importação e o desfazer (base: 006_notificacoes.sql)
create or replace function ag_n_tg_bloq() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_quem text; v_hr text; r ag_bloqueios;
begin
  begin
    if ag_fut_quieto() then return null; end if;      -- 036: a importação do Agenda Serviço não avisa ninguém
    if tg_op = 'INSERT' then r := new; else r := old; end if;
    if r.data < ag_hoje() then return null; end if;
    v_quem := coalesce(ag_n_barb(r.barbeiro_id), 'Todos os profissionais');
    v_hr := to_char(r.inicio, 'HH24:MI') || ' às ' || to_char(r.fim, 'HH24:MI');
    if tg_op = 'INSERT' then
      perform ag_n_add(r.barbearia_id, 'bloqueio', 'Horário bloqueado', 'Horários bloqueados',
        v_quem || ' · ' || ag_n_dia(r.data) || ' · ' || v_hr || coalesce(' · ' || nullif(btrim(r.motivo), ''), ''),
        v_quem || ' · ' || v_hr || coalesce(' · ' || nullif(btrim(r.motivo), ''), ''),
        r.barbeiro_id, r.data, r.id);
    else
      perform ag_n_add(r.barbearia_id, 'desbloqueio', 'Horário liberado', 'Horários liberados',
        v_quem || ' · ' || ag_n_dia(r.data) || ' · ' || v_hr || ag_n_fila_txt(ag_n_fila(r.barbearia_id, r.barbeiro_id, r.data, r.inicio, r.fim)),
        v_quem || ' · ' || v_hr, r.barbeiro_id, r.data, r.id);
    end if;
  exception when others then null;
  end;
  return null;
end; $$;

-- aviso do app do cliente "abriu vaga" quando um bloqueio sai. 036: quieto ao desfazer a importação (base: 034_app_cliente.sql)
create or replace function ag_app_tg_bloq() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if ag_fut_quieto() then return null; end if;      -- 036: a importação do Agenda Serviço não avisa ninguém
    if old.barbeiro_id is not null then
      perform ag_app_vaga(old.barbearia_id, old.barbeiro_id, old.data, old.inicio, old.fim);
    end if;
  exception when others then null;
  end;
  return null;
end; $$;

-- permissões das ações novas. 036: trazer os agendamentos do Agenda Serviço é só do dono (base: 035_incentivo_app.sql)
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
  return false;
end; $$;

-- rotas das ações novas. 036: fut_previa, fut_importar, fut_lotes e fut_desfazer (base: 035_incentivo_app.sql)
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
    else return jsonb_build_object('ok', false, 'motivo', 'acao');
  end case;
end; $$;

-- ---------------------------------------------------------------- permissões
-- O Supabase dá "executar" a anon/authenticated em toda função nova do schema public.
revoke all on function
  ag_fut_quieto(), ag_fut_dia(text), ag_fut_hora(text), ag_fut_servico(uuid, text), ag_fut_mais(jsonb, text),
  ag_fut_soma(jsonb, jsonb), ag_fut_processar(uuid, jsonb), ag_x_fut_previa(uuid, jsonb),
  ag_x_fut_importar(uuid, jsonb), ag_x_fut_lotes(uuid, jsonb), ag_x_fut_desfazer(uuid, jsonb),
  ag_wa_tg_novo(), ag_n_tg_novo(), ag_app_tg_novo(), ag_n_tg_bloq(), ag_app_tg_bloq(),
  ag_adm_exec_extra(uuid, text, jsonb), ag_adm_permite_extra(uuid, jsonb, text, jsonb)
  from public, anon, authenticated;
