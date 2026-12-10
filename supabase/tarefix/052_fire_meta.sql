-- Demôi Fire · meta de faturamento do mês (os anéis do Fire dentro do 2.0).
-- Em centavos; null = sem meta (os anéis comparam com o mês passado).
-- Mesma linha única das taxas: só o servidor lê e grava.

alter table tarefix.central_config
  add column if not exists meta_mensal_centavos integer
  check (meta_mensal_centavos is null or meta_mensal_centavos between 100 and 100000000000);
