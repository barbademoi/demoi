\set QUIET on
-- ===== funções públicas do site + segurança =====
truncate res;
do $$
declare B uuid := '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7'; r json; davi uuid; caique uuid; novo uuid; cabclube uuid; barbaclube uuid; corte uuid; barba uuid; sobr uuid; n int; s text;
begin
  select id into davi from ag_barbeiros where nome='Davi'; select id into caique from ag_barbeiros where nome='Caique';
  select id into novo from ag_barbeiros where nome='Carlos Dono';
  select id into cabclube from ag_servicos where nome='Cabelo Clube'; select id into barbaclube from ag_servicos where nome='Barba Clube';
  select id into corte from ag_servicos where nome='Corte de cabelo'; select id into barba from ag_servicos where nome='Barba';
  select id into sobr from ag_servicos where nome='Sobrancelha';
  update ag_assinantes set status='ativo', cancelado_em=null where telefone_chave=ag_chave('35900000002');
  r := ag_reconhecer(B,'(35) 9 0000-0002'); perform chk('reconhecer assinante + servicos do plano', (r->>'assinante')::boolean and json_array_length(r->'servicos')=1, r::jsonb);
  r := ag_reconhecer(B,'35999990099'); perform chk('reconhecer não assinante', not (r->>'assinante')::boolean, r::jsonb);
  r := ag_agendar(B, caique, ag_hoje()-1, '10:00', 'Fulano Teste', '35999990010', corte, null); perform chk('site: passado', r->>'motivo' in ('passado','data'), r::jsonb);
  r := ag_agendar(B, caique, ag_hoje()+60, '10:00', 'Fulano Teste', '35999990010', corte, null); perform chk('site: além do horizonte', r->>'motivo'='data', r::jsonb);
  r := ag_agendar(B, novo, '2026-12-16', '10:00', 'Fulano Teste', '35999990010', barba, null); perform chk('site: barbeiro fora do site', r->>'motivo' in ('barbeiro','barbeiro_servico'), r::jsonb);
  update ag_barbeiros set site=true where id=novo;
  r := ag_agendar(B, novo, '2026-12-16', '10:00', 'Fulano Teste', '35999990010', barba, null); perform chk('site: barbeiro não faz serviço', r->>'motivo'='barbeiro_servico', r::jsonb);
  r := ag_agendar(B, caique, '2026-12-16', '14:30', 'Fulano Teste', '35999990010', corte, sobr); perform chk('site: agendar avulso+adicional ok', (r->>'ok')::boolean, r::jsonb);
  r := ag_agendar(B, caique, '2026-12-16', '14:45', 'Fulano Teste', '35999990011', corte, null); perform chk('site: choque', r->>'motivo'='ocupado', r::jsonb);
  r := ag_agendar(B, davi, '2026-12-17', '15:00', 'X', '35900000002', barbaclube, null); perform chk('site: clube fora do plano', r->>'motivo'='plano', r::jsonb);
  r := ag_agendar(B, davi, '2026-12-17', '15:00', 'X', '35999990012', cabclube, null); perform chk('site: clube sem plano', r->>'motivo'='sem_plano', r::jsonb);
  r := ag_agendar(B, davi, '2026-12-17', '15:00', '', '35900000002', cabclube, null); perform chk('site: clube ok c/ nome do assinante', (r->>'ok')::boolean, r::jsonb);
  r := ag_agendar(B, davi, '2026-12-17', '16:00', '', '35900000001', cabclube, null); perform chk('site: 3o clube (já tem 2 em 7 dias) -> limite', r->>'motivo'='limite_clube', r::jsonb);
  select count(*) into n from ag_horarios_livres(B, caique, '2026-12-16', 45) h where h::time >= '14:00' and h::time < '15:30';
  perform chk('livres respeita agendamento 14:30-15:25', n = (select count(*) from generate_series(0,5) g where (time '14:00' + g*interval '15 min') + interval '45 min' <= time '14:30' or (time '14:00' + g*interval '15 min') >= time '15:25'), to_jsonb(n));
  select string_agg(h, ',') into s from ag_horarios_livres(B, caique, '2026-12-16', 45) h where h::time < '12:00';
  perform chk('livres respeita bloqueio 09:00-09:30 (quarta)', s not like '%09:00%' and s not like '%09:15%', to_jsonb(s));
  select count(*) into n from ag_horarios_livres(B, caique, ag_hoje(), 15) h where h::time < (ag_agora())::time;
  perform chk('livres de hoje não mostra horário passado', n=0, to_jsonb(n));
  update ag_config set fila_ativa=false;
  r := ag_entrar_fila(B, null, '2026-12-16', 'Fila X', '35999990020', corte); perform chk('fila desligada', r->>'motivo'='fila_off', r::jsonb);
  update ag_config set fila_ativa=true, fila_limite_dia=2;
  r := ag_entrar_fila(B, null, '2026-12-16', 'Fila X', '35999990020', corte);
  r := ag_entrar_fila(B, null, '2026-12-16', 'Fila X', '35999990020', corte);
  r := ag_entrar_fila(B, null, '2026-12-16', 'Fila X', '35999990020', corte); perform chk('fila limite por dia', (r->>'repetido')::boolean, r::jsonb);
end $$;

-- permissões como anon
set role anon;
do $$ begin perform ag_x_dados('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7','{}'); perform chk('anon NÃO chama ag_x_*', false);
exception when insufficient_privilege then perform chk('anon NÃO chama ag_x_*', true); end $$;
do $$ begin perform ag_conflito('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7',null,current_date,'10:00','11:00',null); perform chk('anon NÃO chama helpers', false);
exception when insufficient_privilege then perform chk('anon NÃO chama helpers', true); end $$;
do $$ begin perform 1 from ag_clientes limit 1; perform chk('anon NÃO lê clientes', false);
exception when insufficient_privilege then perform chk('anon NÃO lê clientes', true); end $$;
do $$ begin perform comissao_servico from ag_barbeiros limit 1; perform chk('anon NÃO lê comissão', false);
exception when insufficient_privilege then perform chk('anon NÃO lê comissão', true); end $$;
do $$ begin perform 1 from ag_bloqueios limit 1; perform chk('anon NÃO lê bloqueios', false);
exception when insufficient_privilege then perform chk('anon NÃO lê bloqueios', true); end $$;
do $$ declare n int; begin select count(*) into n from ag_barbeiros; perform chk('anon lê só barbeiros ativos do site', n = 9, to_jsonb(n)); end $$;
do $$ declare r jsonb; begin r := ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7','TROQUE-ESTA-SENHA','metrics','{}'); perform chk('anon chama ag_adm', (r->>'ok')::boolean, r); end $$;
reset role;
-- trava de tentativas
do $$ declare r json; i int; begin
  for i in 1..20 loop perform ag_adm('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7','errada'||i,'metrics','{}'); end loop;
  r := ag_adm_login('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7','TROQUE-ESTA-SENHA'); perform chk('trava após 20 erros', r->>'motivo'='bloqueado', r::jsonb);
  delete from ag_admin_falhas;
  r := ag_adm_login('60cd4fbd-dc1b-45ba-97d1-052cb6c191c7','TROQUE-ESTA-SENHA'); perform chk('login volta após liberar', (r->>'ok')::boolean, r::jsonb);
end $$;
select case when ok then 'PASS' else 'FAIL' end || ' ' || label || coalesce(case when not ok then '  => '||info end,'') from res order by n;
select count(*) filter (where ok) || ' ok / ' || count(*) filter (where not ok) || ' falhas' from res;
