-- ============================================================================
-- 049: VALOR DO CLUBE PELO DIA DO PAGAMENTO, COM AS MENSALIDADES DO PAINEL
--
-- O Relatório do Agenda Serviço conta a mensalidade do clube no dia em que foi paga, seja qual for
-- o vencimento (conferido ao centavo com o relatório parcial de dezembro/2026). Quem conta pelo
-- vencimento, lá, é a tela Assinatura. No painel, a opção "Pelo dia do pagamento" (Configurações ›
-- Clube) faz a conta do Relatório de lá, mas tinha um defeito: nos dias de um relatório parcial que
-- veio do Agenda Serviço ela usava o valor daquele relatório no lugar das mensalidades lançadas no
-- painel, mesmo depois de o painel conhecer as mensalidades. O mês ficava sem o que foi pago depois
-- do relatório parcial.
--
-- Agora as duas opções dividem os meses do mesmo jeito: antes da lista de assinantes
-- (ag_clube_base) vale o valor do relatório do Agenda Serviço; dali em diante valem as mensalidades
-- lançadas no painel. Com "Pelo dia do pagamento", a mensalidade que venceu num mês e foi paga no
-- outro conta no mês em que foi paga.
-- Nenhum dado muda. A opção gravada não muda. Nenhuma mensagem é enviada.
-- ============================================================================

-- o mês (que termina em p_fim) usa o valor do relatório do Agenda Serviço?
create or replace function ag_clube_mes_do_relatorio(b uuid, p_fim date) returns boolean
language sql stable set search_path = public as $$
  select ag_clube_base(b) is null or p_fim < ag_clube_base(b)
$$;

-- ---------------------------------------------------------------- permissões
revoke all on function ag_clube_mes_do_relatorio(uuid, date) from public, anon, authenticated;
