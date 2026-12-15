-- 006: notificações do painel, fila com escolha do dia, arrastar agendamento.
-- Só mexe nas tabelas/funções ag_* do sistema novo. Pode rodar de novo sem erro.
--   * ag_notificacoes: aviso de agendamento novo, cancelamento, remarcação, fila e bloqueio.
--     Os gatilhos nunca travam a operação principal: se o aviso falhar, ele é só pulado.
--   * ag_adm marca de qual aparelho do painel veio a ação (pra não avisar o próprio aparelho).
--   * ag_x_remarcar: confere se o profissional faz o serviço e usa o preço dele ao trocar.
--   * ag_entrar_fila: o dia pode ser "qualquer dia" (vazio) ou um dia dentro do prazo do site.

create table if not exists ag_notificacoes(
  id           bigint generated always as identity primary key,
  barbearia_id uuid not null,
  tipo         text not null,              -- novo | cancelado | remarcado | fila | bloqueio | desbloqueio
  titulo       text not null,
  texto        text,
  texto_base   text,                       -- texto sem o dia, usado quando várias datas viram um aviso só
  barbeiro_id  uuid,
  data         date,
  data_fim     date,
  ref_id       uuid,
  origem       text not null default 'site',   -- site | painel
  disp         text,                       -- aparelho do painel que fez a ação
  qtd          int not null default 1,
  tx           bigint not null default txid_current(),
  criado_em    timestamptz not null default now()
);
create index if not exists ag_notif_b  on ag_notificacoes(barbearia_id, id desc);
create index if not exists ag_notif_tx on ag_notificacoes(tx, tipo);
alter table ag_notificacoes enable row level security;
revoke all on table ag_notificacoes from public, anon, authenticated;

-- ---------------------------------------------------------------- ajudantes
create or replace function ag_n_origem() returns text language sql stable as $$
  select case when current_setting('ag.origem', true) = 'painel' then 'painel' else 'site' end $$;

create or replace function ag_n_disp() returns text language sql stable as $$
  select nullif(left(coalesce(current_setting('ag.disp', true), ''), 64), '') $$;

create or replace function ag_n_dia(p date) returns text language sql immutable as $$
  select (array['dom','seg','ter','qua','qui','sex','sáb'])[extract(dow from p)::int + 1] || ' ' || to_char(p, 'DD/MM') $$;

create or replace function ag_n_barb(p uuid) returns text language sql stable set search_path = public as $$
  select coalesce(nullif(btrim(apelido), ''), nome) from ag_barbeiros where id = p $$;

create or replace function ag_n_servicos(p uuid) returns text language sql stable set search_path = public as $$
  select string_agg(i.nome, ' + ' order by i.tipo desc, i.nome) from ag_agendamento_servicos i where i.agendamento_id = p $$;

-- quantas pessoas da fila combinam com um horário que ficou livre
create or replace function ag_n_fila(p_b uuid, p_barb uuid, p_data date, p_ini time, p_fim time) returns int
language sql stable set search_path = public as $$
  select count(*)::int from ag_fila_espera f
   where f.barbearia_id = p_b and f.status = 'aguardando' and p_data >= ag_hoje()
     and (f.data is null or f.data = p_data)
     and (p_barb is null or f.barbeiro_id is null or f.barbeiro_id = p_barb)
     and (f.hora_de is null or p_fim > f.hora_de)
     and (f.hora_ate is null or p_ini <= f.hora_ate) $$;

create or replace function ag_n_fila_txt(n int) returns text language sql immutable as $$
  select case when coalesce(n, 0) <= 0 then ''
              when n = 1 then ' · 1 pessoa na fila de espera pode querer esse horário'
              else ' · ' || n || ' pessoas na fila de espera podem querer esse horário' end $$;

-- grava o aviso. Na mesma operação (ex.: bloquear uma semana, repetir toda semana),
-- várias datas viram um aviso só, com "N datas, de .. a ..".
create or replace function ag_n_add(p_b uuid, p_tipo text, p_titulo text, p_titulo_varios text,
                                    p_texto text, p_base text, p_barb uuid, p_data date, p_ref uuid)
returns void language plpgsql security definer set search_path = public as $$
declare n ag_notificacoes; v_de date; v_ate date;
begin
  if p_titulo_varios is not null then
    select * into n from ag_notificacoes
     where tx = txid_current() and barbearia_id = p_b and tipo = p_tipo
     order by id desc limit 1;
    if n.id is not null then
      v_de  := least(n.data, p_data);
      v_ate := greatest(coalesce(n.data_fim, n.data), p_data);
      update ag_notificacoes
         set qtd = n.qtd + 1, titulo = p_titulo_varios, data = v_de, data_fim = v_ate,
             texto = coalesce(n.texto_base, n.texto) || ' · ' || (n.qtd + 1) || ' datas, de '
                     || to_char(v_de, 'DD/MM') || ' a ' || to_char(v_ate, 'DD/MM'),
             barbeiro_id = case when n.barbeiro_id is not distinct from p_barb then n.barbeiro_id end
       where id = n.id;
      return;
    end if;
  end if;
  insert into ag_notificacoes(barbearia_id, tipo, titulo, texto, texto_base, barbeiro_id, data, data_fim, ref_id, origem, disp)
  values (p_b, p_tipo, p_titulo, p_texto, p_base, p_barb, p_data, p_data, p_ref, ag_n_origem(), ag_n_disp());
end; $$;

-- ---------------------------------------------------------------- gatilhos
-- agendamento novo: roda no fim da operação, quando os serviços já foram gravados
create or replace function ag_n_tg_novo() returns trigger
language plpgsql security definer set search_path = public as $$
declare a ag_agendamentos; v_serv text; v_barb text; v_orig text;
begin
  begin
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

-- cancelamento e remarcação
create or replace function ag_n_tg_upd() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_serv text; v_barb text; v_de text; v_para text;
begin
  begin
    if new.status = 'cancelado' and old.status is distinct from 'cancelado' then
      if new.data < ag_hoje() then return null; end if;
      v_serv := ag_n_servicos(new.id); v_barb := ag_n_barb(new.barbeiro_id);
      perform ag_n_add(new.barbearia_id, 'cancelado',
        case when ag_n_origem() = 'site' then 'Cliente desmarcou' else 'Agendamento cancelado' end,
        'Agendamentos cancelados',
        new.cliente_nome || ' · ' || v_barb || ' · ' || ag_n_dia(new.data) || ' às ' || to_char(new.inicio, 'HH24:MI')
          || coalesce(' · ' || v_serv, '') || ag_n_fila_txt(ag_n_fila(new.barbearia_id, new.barbeiro_id, new.data, new.inicio, new.fim)),
        new.cliente_nome || ' · ' || v_barb || ' · ' || to_char(new.inicio, 'HH24:MI') || coalesce(' · ' || v_serv, ''),
        new.barbeiro_id, new.data, new.id);
    elsif new.status = 'confirmado' and old.status = 'confirmado'
          and (new.data, new.inicio, new.barbeiro_id) is distinct from (old.data, old.inicio, old.barbeiro_id) then
      if new.data < ag_hoje() and old.data < ag_hoje() then return null; end if;
      if new.data = old.data and new.barbeiro_id = old.barbeiro_id then
        v_de := ag_n_barb(new.barbeiro_id) || ' · ' || ag_n_dia(new.data) || ' · ' || to_char(old.inicio, 'HH24:MI');
        v_para := to_char(new.inicio, 'HH24:MI');
      elsif new.data = old.data then
        v_de := ag_n_dia(new.data) || ' · ' || ag_n_barb(old.barbeiro_id) || ' ' || to_char(old.inicio, 'HH24:MI');
        v_para := ag_n_barb(new.barbeiro_id) || ' ' || to_char(new.inicio, 'HH24:MI');
      else
        v_de := ag_n_barb(old.barbeiro_id) || ' ' || ag_n_dia(old.data) || ' ' || to_char(old.inicio, 'HH24:MI');
        v_para := ag_n_barb(new.barbeiro_id) || ' ' || ag_n_dia(new.data) || ' ' || to_char(new.inicio, 'HH24:MI');
      end if;
      perform ag_n_add(new.barbearia_id, 'remarcado', 'Agendamento remarcado', null,
        new.cliente_nome || ' · ' || v_de || ' → ' || v_para, null, new.barbeiro_id, new.data, new.id);
    end if;
  exception when others then null;
  end;
  return null;
end; $$;

-- pedido na fila de espera
create or replace function ag_n_tg_fila() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform ag_n_add(new.barbearia_id, 'fila', 'Novo pedido na fila de espera', null,
      coalesce(nullif(btrim(new.cliente_nome), ''), 'Cliente') || ' · ' || coalesce(ag_n_dia(new.data), 'qualquer dia')
        || coalesce(' · ' || new.horario_desejado, '') || coalesce(' · ' || new.servico_nome, '')
        || ' · ' || coalesce(ag_n_barb(new.barbeiro_id), 'sem preferência de profissional'),
      null, new.barbeiro_id, new.data, new.id);
  exception when others then null;
  end;
  return null;
end; $$;

-- horário bloqueado / liberado
create or replace function ag_n_tg_bloq() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_quem text; v_hr text; r ag_bloqueios;
begin
  begin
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

drop trigger if exists ag_n_ag_novo on ag_agendamentos;
create constraint trigger ag_n_ag_novo after insert on ag_agendamentos
  deferrable initially deferred for each row execute function ag_n_tg_novo();
drop trigger if exists ag_n_ag_upd on ag_agendamentos;
create trigger ag_n_ag_upd after update of status, data, inicio, barbeiro_id on ag_agendamentos
  for each row execute function ag_n_tg_upd();
drop trigger if exists ag_n_fila on ag_fila_espera;
create trigger ag_n_fila after insert on ag_fila_espera
  for each row execute function ag_n_tg_fila();
drop trigger if exists ag_n_bloq on ag_bloqueios;
create trigger ag_n_bloq after insert or delete on ag_bloqueios
  for each row execute function ag_n_tg_bloq();

-- ---------------------------------------------------------------- painel: lista de avisos
-- dados: desde (id; vazio = os mais recentes), limite
create or replace function ag_x_notificacoes(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare v_desde bigint := nullif(d->>'desde', '')::bigint;
        v_lim int := least(greatest(coalesce(nullif(d->>'limite', '')::int, 40), 1), 100);
begin
  if v_desde is null then
    delete from ag_notificacoes where barbearia_id = b and criado_em < now() - interval '60 days';
  end if;
  return jsonb_build_object('ok', true,
    'ultimo', (select max(id) from ag_notificacoes where barbearia_id = b),
    'itens', coalesce((select jsonb_agg(to_jsonb(x) order by x.id desc) from (
        select n.id, n.tipo, n.titulo, n.texto, n.barbeiro_id, n.data, n.ref_id, n.origem, n.disp, n.qtd,
               to_char(n.criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM-DD"T"HH24:MI:SS') as quando
          from ag_notificacoes n
         where n.barbearia_id = b and (v_desde is null or n.id > v_desde)
         order by n.id desc limit v_lim) x), '[]'::jsonb));
end; $$;

-- ---------------------------------------------------------------- remarcar (arrastar na agenda usa esta)
create or replace function ag_x_remarcar(b uuid, d jsonb) returns jsonb
language plpgsql set search_path = public as $$
declare ag ag_agendamentos; c ag_config;
  v_barb uuid; v_dia date; v_ini time; v_dur int; v_fimm int; v_fim time; v_conf text;
  v_enc boolean := coalesce((d->>'encaixe')::boolean, false);
  v_forcar boolean := coalesce((d->>'forcar')::boolean, false);
begin
  select * into c from ag_config where barbearia_id = b;
  select * into ag from ag_agendamentos where id = nullif(d->>'id','')::uuid and barbearia_id = b for update;
  if ag.id is null then return jsonb_build_object('ok',false,'motivo','nao_encontrado'); end if;
  if ag.status <> 'confirmado' then return jsonb_build_object('ok',false,'motivo','status'); end if;
  v_barb := coalesce(nullif(d->>'barbeiro_id','')::uuid, ag.barbeiro_id);
  v_dia  := coalesce(nullif(d->>'data','')::date, ag.data);
  v_ini  := coalesce(nullif(d->>'inicio','')::time, ag.inicio);
  if not exists(select 1 from ag_barbeiros where id = v_barb and barbearia_id = b) then
    return jsonb_build_object('ok',false,'motivo','barbeiro'); end if;
  -- outro profissional: ele precisa fazer os serviços do agendamento (forcar/encaixe passa por cima)
  if v_barb <> ag.barbeiro_id and not (v_enc or v_forcar) and exists(
       select 1 from ag_agendamento_servicos i
        where i.agendamento_id = ag.id and i.servico_id is not null and not ag_faz(v_barb, i.servico_id)) then
    return jsonb_build_object('ok',false,'motivo','nao_faz'); end if;
  select coalesce(sum(case when i.servico_id is not null then ag_dur(v_barb, i.servico_id) else i.duracao_min end),0)::int
    into v_dur from ag_agendamento_servicos i where i.agendamento_id = ag.id;
  if v_dur <= 0 then v_dur := ag.duracao_min; end if;
  v_fimm := ag_t2m(v_ini) + v_dur;
  if v_fimm > 1439 then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
  v_fim := ag_m2t(v_fimm);
  perform pg_advisory_xact_lock(hashtext(v_barb::text || v_dia::text));
  if not v_enc then
    if v_fimm > ag_t2m(c.fechamento) then return jsonb_build_object('ok',false,'motivo','fora_expediente'); end if;
    if not exists(select 1 from ag_horarios where barbeiro_id = v_barb and dow = extract(dow from v_dia)::int
                   and inicio <= v_ini and fim >= v_fim) then
      return jsonb_build_object('ok',false,'motivo','fora_horario'); end if;
    v_conf := ag_conflito(b, v_barb, v_dia, v_ini, v_fim, ag.id);
    if v_conf is not null then return jsonb_build_object('ok',false,'motivo',v_conf); end if;
  end if;
  update ag_agendamentos set barbeiro_id = v_barb, data = v_dia, inicio = v_ini, fim = v_fim, duracao_min = v_dur,
         encaixe = (v_enc or ag.encaixe), atualizado_em = now()
   where id = ag.id;
  -- trocou de profissional: tempo e preço passam a ser os dele (clube continua sem cobrança)
  update ag_agendamento_servicos
     set duracao_min = ag_dur(v_barb, servico_id),
         preco = case when v_barb <> ag.barbeiro_id and not is_clube then ag_preco(v_barb, servico_id) else preco end
   where agendamento_id = ag.id and servico_id is not null;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------------------------------------------------------------- fila pública com escolha do dia
create or replace function ag_entrar_fila(p_barbearia uuid, p_barbeiro uuid, p_data date, p_cliente_nome text,
                                          p_cliente_telefone text, p_servico_id uuid, p_horario text default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_snome text; v_chave text := ag_chave(p_cliente_telefone); c ag_config; v_n int; v_barb uuid;
        v_hr text; v_de time; v_ate time;
begin
  select * into c from ag_config where barbearia_id = p_barbearia;
  if c.barbearia_id is null or not c.fila_ativa then return json_build_object('ok',false,'motivo','fila_off'); end if;
  if length(v_chave) < 10 then return json_build_object('ok',false,'motivo','telefone_invalido'); end if;
  if length(btrim(coalesce(p_cliente_nome,''))) < 2 then return json_build_object('ok',false,'motivo','nome'); end if;
  if p_data is not null and (p_data < ag_hoje() or p_data > ag_hoje() + coalesce(c.dias_a_frente, 21)) then
    return json_build_object('ok',false,'motivo','data'); end if;
  select h.rotulo, h.de, h.ate into v_hr, v_de, v_ate from ag_fila_horario(p_horario) h;
  if btrim(coalesce(p_horario,'')) <> '' and v_hr is null then
    return json_build_object('ok',false,'motivo','horario'); end if;
  select count(*) into v_n from ag_fila_espera
   where barbearia_id = p_barbearia and cliente_chave = v_chave and criado_em > now() - interval '1 day';
  if v_n >= c.fila_limite_dia then return json_build_object('ok', true, 'id', null, 'repetido', true); end if;
  -- profissional vazio = "sem preferência"
  select id into v_barb from ag_barbeiros where id = p_barbeiro and barbearia_id = p_barbearia;
  select nome into v_snome from ag_servicos where id = p_servico_id and barbearia_id = p_barbearia;
  insert into ag_fila_espera(barbearia_id,barbeiro_id,data,cliente_nome,cliente_telefone,cliente_chave,servico_id,servico_nome,
                             horario_desejado,hora_de,hora_ate)
  values(p_barbearia, v_barb, p_data, btrim(p_cliente_nome), p_cliente_telefone, v_chave,
         case when v_snome is not null then p_servico_id end, v_snome, v_hr, v_de, v_ate)
  returning id into v_id;
  perform ag_cliente_upsert(p_barbearia, p_cliente_nome, p_cliente_telefone);
  return json_build_object('ok', true, 'id', v_id);
end; $$;

-- ---------------------------------------------------------------- painel: porta de entrada
create or replace function ag_adm(p_barbearia uuid, p_pin text, p_acao text, p_dados jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb := coalesce(p_dados, '{}'::jsonb);
begin
  if not ag_adm_ok(p_barbearia, p_pin) then
    return jsonb_build_object('ok', false, 'motivo', 'senha'); end if;
  -- os avisos sabem que veio do painel e de qual aparelho (pra não avisar quem fez)
  perform set_config('ag.origem', 'painel', true);
  perform set_config('ag.disp', coalesce(left(d->>'_disp', 64), ''), true);
  begin
    case p_acao
      when 'dados'               then return ag_x_dados(p_barbearia, d);
      when 'metrics'             then return ag_x_metrics(p_barbearia, d);
      when 'dia'                 then return ag_x_dia(p_barbearia, d);
      when 'agendar'             then return ag_x_agendar(p_barbearia, d);
      when 'status'              then return ag_x_status(p_barbearia, d);
      when 'remarcar'            then return ag_x_remarcar(p_barbearia, d);
      when 'finalizar'           then return ag_x_finalizar(p_barbearia, d);
      when 'desfazer'            then return ag_x_desfazer(p_barbearia, d);
      when 'bloquear'            then return ag_x_bloquear(p_barbearia, d);
      when 'desbloquear'         then return ag_x_desbloquear(p_barbearia, d);
      when 'bloqueios'           then return ag_x_bloqueios(p_barbearia, d);
      when 'horarios_salvar'     then return ag_x_horarios_salvar(p_barbearia, d);
      when 'barbeiro_salvar'     then return ag_x_barbeiro_salvar(p_barbearia, d);
      when 'servico_salvar'      then return ag_x_servico_salvar(p_barbearia, d);
      when 'produto_salvar'      then return ag_x_produto_salvar(p_barbearia, d);
      when 'forma_salvar'        then return ag_x_forma_salvar(p_barbearia, d);
      when 'template_salvar'     then return ag_x_template_salvar(p_barbearia, d);
      when 'plano_salvar'        then return ag_x_plano_salvar(p_barbearia, d);
      when 'config_salvar'       then return ag_x_config_salvar(p_barbearia, d);
      when 'fila'                then return ag_x_fila(p_barbearia, d);
      when 'fila_status'         then return ag_x_fila_status(p_barbearia, d);
      when 'fila_add'            then return ag_x_fila_add(p_barbearia, d);
      when 'clientes'            then return ag_x_clientes(p_barbearia, d);
      when 'cliente'             then return ag_x_cliente(p_barbearia, d);
      when 'cliente_salvar'      then return ag_x_cliente_salvar(p_barbearia, d);
      when 'assinantes'          then return ag_x_assinantes(p_barbearia, d);
      when 'assinante_salvar'    then return ag_x_assinante_salvar(p_barbearia, d);
      when 'assinante_remover'   then return ag_x_assinante_remover(p_barbearia, d);
      when 'assinantes_importar' then return ag_x_assinantes_importar(p_barbearia, d);
      when 'clube_receb'         then return ag_x_clube_receb(p_barbearia, d);
      when 'clube_receb_salvar'  then return ag_x_clube_receb_salvar(p_barbearia, d);
      when 'clube_receb_remover' then return ag_x_clube_receb_remover(p_barbearia, d);
      when 'caixa'               then return ag_x_caixa(p_barbearia, d);
      when 'caixa_mov'           then return ag_x_caixa_mov(p_barbearia, d);
      when 'caixa_mov_remover'   then return ag_x_caixa_mov_remover(p_barbearia, d);
      when 'caixa_fechar'        then return ag_x_caixa_fechar(p_barbearia, d);
      when 'venda'               then return ag_x_venda(p_barbearia, d);
      when 'venda_desfazer'      then return ag_x_venda_desfazer(p_barbearia, d);
      when 'relatorio'           then return ag_x_relatorio(p_barbearia, d);
      when 'notificacoes'        then return ag_x_notificacoes(p_barbearia, d);
      else return jsonb_build_object('ok', false, 'motivo', 'acao');
    end case;
  exception
    when unique_violation then
      return jsonb_build_object('ok', false, 'motivo', 'ocupado');
    when others then
      if sqlerrm like 'motivo:%' then return jsonb_build_object('ok', false, 'motivo', substr(sqlerrm, 8)); end if;
      return jsonb_build_object('ok', false, 'motivo', 'erro', 'detalhe', sqlerrm);
  end;
end; $$;

-- ---------------------------------------------------------------- permissões
revoke all on function ag_n_origem(), ag_n_disp(), ag_n_dia(date), ag_n_barb(uuid), ag_n_servicos(uuid),
  ag_n_fila(uuid, uuid, date, time, time), ag_n_fila_txt(int),
  ag_n_add(uuid, text, text, text, text, text, uuid, date, uuid),
  ag_n_tg_novo(), ag_n_tg_upd(), ag_n_tg_fila(), ag_n_tg_bloq(),
  ag_x_notificacoes(uuid, jsonb), ag_x_remarcar(uuid, jsonb) from public, anon, authenticated;
revoke all on function ag_entrar_fila(uuid, uuid, date, text, text, uuid, text) from public;
grant execute on function ag_entrar_fila(uuid, uuid, date, text, text, uuid, text) to anon, authenticated;
revoke all on function ag_adm(uuid, text, text, jsonb) from public;
grant execute on function ag_adm(uuid, text, text, jsonb) to anon, authenticated;
