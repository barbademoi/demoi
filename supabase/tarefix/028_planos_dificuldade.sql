-- =====================================================================
-- TAREFIX — 028 · EXTRAFIX: níveis viram planos de dificuldade
-- Sem ranking nem prêmio por posição (isso fica no BarberMeta): os planos
-- passam a se chamar Fácil, Moderado, Desafiador e Intenso.
-- bronze → facil · prata → moderado · ouro → desafiador · diamante → intenso
-- =====================================================================
alter table tarefix.plano_vendas_config drop constraint if exists plano_vendas_config_nivel_check;
update tarefix.plano_vendas_config set nivel = case nivel
  when 'bronze' then 'facil' when 'prata' then 'moderado' when 'ouro' then 'desafiador' when 'diamante' then 'intenso' else nivel end
where nivel in ('bronze', 'prata', 'ouro', 'diamante');
alter table tarefix.plano_vendas_config add constraint plano_vendas_config_nivel_check
  check (nivel is null or nivel in ('facil', 'moderado', 'desafiador', 'intenso'));
