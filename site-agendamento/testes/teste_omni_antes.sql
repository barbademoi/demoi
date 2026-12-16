\set QUIET on
-- ===== antes de rodar a 014 de novo: conexões já salvas =====
-- Uma no formato da Omni (a Chave de API só tem minúsculas, números e _), salva quando o
-- sistema ainda só conhecia a Z-API normal, e outra da Z-API normal (Client-Token com maiúsculas).
-- A 014 roda logo depois deste arquivo; teste_whatsapp_omni.sql confere o resultado.
update ag_wa_config
   set provedor = 'zapi', instancia = 'OMNICANALANTIGO1', token = 'TOKENOMNIANTIGO1',
       client_token = 'chave_api_omni_antiga_0001', status_conexao = 'erro', status_detalhe = 'Instance not found'
 where barbearia_id = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
insert into ag_wa_config(barbearia_id, instancia, token, client_token)
values ('0e000000-0000-4000-8000-000000000014', 'INSTCLASSICA1', 'TOKCLASSICA1', 'Fc1assicaToken1234')
on conflict (barbearia_id) do update
  set provedor = 'zapi', instancia = excluded.instancia, token = excluded.token, client_token = excluded.client_token;
