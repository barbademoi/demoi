-- 007: as 4 funções ajudantes dos avisos (006) ganham search_path fixo,
-- igual a todas as outras funções ag_* (pedido do verificador de segurança do Supabase).
-- Não muda o que elas fazem. Só mexe em funções ag_n_* do sistema novo.
alter function ag_n_origem() set search_path = public;
alter function ag_n_disp() set search_path = public;
alter function ag_n_dia(date) set search_path = public;
alter function ag_n_fila_txt(int) set search_path = public;
