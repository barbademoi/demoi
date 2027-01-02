#!/bin/bash
# Testes do sistema de agendamento em Postgres LOCAL (nunca no banco real). Máquina nova: rode antes ../ferramentas/preparar.sh
#   ./rodar.sh                 tudo, várias baterias ao mesmo tempo
#   ./rodar.sh banco           só o banco (uns 40 segundos)
#   ./rodar.sh vender app      só as baterias com esse nome (./rodar.sh lista mostra os nomes)
# Cada bateria usa um banco só dela, copiado de um modelo. O texto completo de cada uma fica em $AG_LOGS.
#
# Os testes de banco foram escritos para "hoje = terça 15/12/2026, 10h" (usam datas fixas como 16/12 e 17/12).
# Por isso eles rodam num segundo Postgres local com o relógio começando nessa hora (libfaketime):
# o resultado não muda com o dia ou a hora em que o teste roda.
cd "$(dirname "$0")"
source ../ferramentas/comum.sh
export PGOPTIONS="-c client_min_messages=warning"
AG_LOGS=${AG_LOGS:-${TMPDIR:-/tmp}/demoi-testes}; mkdir -p "$AG_LOGS"
AO_MESMO_TEMPO=${AO_MESMO_TEMPO:-$(nproc)}

# Bateria do banco, na ordem: cada migração é aplicada de novo e testada logo depois. Migração nova: uma linha no fim.
BANCO="
  teste_local.sql
  teste_publico.sql
  teste_notif.sql
  teste_clube.sql
  teste_historico.sql
  teste_comanda.sql
  teste_atraso_antes.sql
  ../db/011_atraso_encaixe.sql teste_atraso.sql
  ../db/012_whatsapp.sql ../db/013_wa_modo_teste.sql ../db/014_wa_omni.sql teste_whatsapp.sql
  teste_omni_antes.sql
  ../db/014_wa_omni.sql teste_whatsapp_omni.sql
  teste_lembretes_antes.sql
  ../db/015_wa_lembretes.sql teste_lembretes_meio.sql
  ../db/015_wa_lembretes.sql teste_whatsapp_lembretes.sql
  ../db/016_comanda.sql teste_comanda_editar.sql
  ../db/017_site_redes.sql teste_site_redes.sql
  ../db/018_equipe.sql teste_equipe.sql
  ../db/019_pagamentos.sql teste_pagamentos.sql
  ../db/020_area_cliente.sql teste_area_cliente.sql
  ../db/021_push.sql ../db/022_search_path.sql teste_push.sql
  ../db/023_pag_taxas.sql teste_pag_taxas.sql
  ../db/024_profissionais.sql teste_profissionais.sql
  ../db/025_vagas_credito.sql teste_vagas_credito.sql
  ../db/026_um_servico_clube.sql teste_um_clube.sql
  ../db/027_ordem_vagas.sql teste_ordem_vagas.sql
  ../db/028_mensagens_clube.sql teste_mensagens_clube.sql
  ../db/029_promocoes.sql teste_promocoes.sql
  ../db/030_fotos.sql teste_fotos.sql
  ../db/031_importado.sql ../db/032_comandas_importadas.sql teste_importado.sql
  ../db/032_comandas_importadas.sql teste_comandas_importadas.sql
  ../db/033_assinantes_importados.sql teste_assinantes_importados.sql
  ../db/034_app_cliente.sql teste_app_cliente.sql
  ../db/035_incentivo_app.sql teste_incentivo_app.sql
  ../db/036_agendamentos_futuros.sql teste_futuros.sql
  ../db/037_avisos_sem_codigo.sql teste_avisos_sem_codigo.sql
  ../db/038_ler_tudo_agenda_servico.sql teste_as_completo.sql
  ../db/039_brinde_no_horario.sql teste_brinde_horario.sql
  ../db/040_cortesia.sql teste_cortesia.sql
  ../db/041_tempo_comanda.sql teste_tempo_comanda.sql
  ../db/042_sem_telefone_desconto_produtos.sql teste_sem_telefone.sql
  ../db/043_vendas_historico_bloqueios_varios.sql teste_vendas_historico.sql
  ../db/044_encerrar_exclui_contrato.sql teste_encerrar_exclui.sql
  ../db/045_lista_clientes.sql teste_lista_clientes.sql
  ../db/046_vencimento_e_taxa_do_clube.sql teste_taxa_clube.sql
  ../db/047_valor_do_clube_pelo_vencimento.sql teste_valor_clube.sql
  ../db/048_horas_do_clube_pelo_tempo_padrao.sql teste_horas_clube.sql
  ../db/049_valor_do_clube_pelo_pagamento.sql teste_valor_pagamento.sql
  ../db/050_partes_do_clube_pelo_relatorio.sql teste_partes_relatorio.sql
  ../db/051_quem_recebe_avisos.sql teste_quem_recebe.sql
  ../db/052_importacao_confere_com_la.sql teste_importacao_confere.sql
  ../db/053_clube_por_plano_e_relatorio_lido.sql teste_clube_por_plano.sql
  ../db/054_relatorio_lido_confere.sql teste_relatorio_confere.sql
  ../db/055_igual_ao_agenda_servico.sql teste_igual_la.sql
  ../db/056_ligacao_barbermeta.sql teste_barbermeta.sql
  ../db/057_horas_do_clube_iguais_as_de_la.sql teste_horas_iguais.sql
  ../db/058_vender_assinatura_na_comanda.sql teste_vender_na_comanda.sql
  ../db/059_acoes_em_lista.sql teste_lista_acoes.sql
  ../db/060_clube_em_vaga_a_mais.sql teste_clube_vaga.sql
  ../db/061_igual_nos_horarios_futuros.sql teste_igual_futuros.sql
  ../db/063_relatorio_completo.sql ../db/064_faturamento_total_por_dia.sql teste_relatorio_completo.sql
  ../db/065_blindagem.sql teste_blindagem.sql
  ../db/066_avisos_whatsapp.sql teste_avisos_whatsapp.sql
  ../db/067_mais_horarios_por_assinante.sql teste_mais_horarios.sql
  ../db/068_cartao_no_agenda_servico.sql teste_cartao_la.sql
  ../db/069_dia_primeiro_e_dias_avulso.sql teste_dia_primeiro.sql
  ../db/070_luz_do_whatsapp.sql teste_luz_whatsapp.sql
"
# nome | título | comando (roda com um banco só dele em PGDATABASE)
BATERIAS="
banco|funções do banco (painel + site + segurança), relógio em 15/12/2026 10h|bateria_banco
admin|painel no navegador|node admin.test.js
app|site do cliente no navegador|node app.test.js
relatorio|painel no navegador: Relatório lido no Agenda Serviço e clube por plano|node admin_relatorio.test.js
igual|painel no navegador: deixar igual ao Agenda Serviço|node admin_igual.test.js
barbermeta|painel no navegador: ligação com o BarberMeta|node admin_barbermeta.test.js
vender|painel no navegador: vender assinatura pela comanda|node admin_vender.test.js
comanda|painel no navegador: comanda numa tela só e clube em vaga a mais|node admin_comanda.test.js
completo_rel|painel no navegador: análise do período no Relatório|node admin_relatorio_completo.test.js
blindagem|painel no navegador: sessões, sem internet e painel principal|node admin_blindagem.test.js
avisos|painel no navegador: avisos pelo WhatsApp, aos poucos|node admin_avisos.test.js
bloqueios|painel no navegador: bloqueio recorrente e formulário de bloqueio|node admin_bloqueios.test.js
varios|site e painel no navegador: mais horários para um assinante|node varios.test.js
pagamento|função ag-pagamento (InfinitePay de mentira)|node teste_ag_pagamento.mjs
push|função ag-push (serviço de push de mentira)|node teste_ag_push.mjs
sair|sair e desligar os avisos ao mesmo tempo (app do cliente)|node teste_concorrencia_app.mjs
foto|função ag-foto (fotos dos serviços)|node teste_ag_foto.mjs
sw|receptor de notificações do painel (sw.js)|node teste_sw.mjs
swcliente|receptor de notificações do site (app do cliente)|node teste_sw_cliente.mjs
exportar|extensão: exportar os agendamentos do Agenda Serviço (página de mentira)|node extensao_exportar.test.js
completo|extensão: ler tudo do Agenda Serviço (página de mentira)|node extensao_completo.test.js
mapa|extensão: mapa das telas, só estrutura (página de mentira)|node extensao_mapa.test.js
mapareal|extensão: mapa das telas com a extensão carregada no navegador|node extensao_mapa_real.test.js
lerrelatorio|extensão: ler o Relatório com a extensão carregada no navegador|node extensao_relatorio.test.js
"
bateria_banco(){
  ag_liga_fixo && ag_monta "$PGF" t && cat $BANCO | $PGF -d t -q 2>&1
}
uma(){ # $1 = nome, $2 = título, $3 = comando
  local log="$AG_LOGS/$1.log" t0=$SECONDS rc=0 bd="t_$1" extra=""
  if [ "$1" = banco ]; then bateria_banco > "$log" 2>&1; rc=$?
  else
    $PG -d postgres -q -c "drop database if exists $bd" -c "create database $bd template t_modelo" > "$log" 2>&1
    mkdir -p "$AG_LOGS/$1"; PGHOST="$AG_BASE/sock" PGPORT=$AG_PORTA PGDATABASE=$bd OUT="$AG_LOGS/$1" $3 >> "$log" 2>&1; rc=$?
    $PG -d postgres -q -c "drop database if exists $bd with (force)" >/dev/null 2>&1
  fi
  local r
  if [ "$1" = banco ]; then   # uma linha por falha e um total só
    r=$(grep -E "FAIL|FALHA|ERROR" "$log" | cut -c1-900; grep -E "ok / " "$log" | awk '{ok+=$1; n++; for (i=1; i<=NF; i++) if ($i ~ /^falhas/) ruim+=$(i-1)} END {print "RESULTADO: " ok+0 " ok / " ruim+0 " falhas em " n+0 " testes"}')
  else r=$(grep -v agent-proxy "$log" | grep -E "FALHA|ERRO GERAL|RESULTADO|erros|^  [^ ]" | cut -c1-900); fi
  # sem nenhum resultado no fim, o teste quebrou no meio: isso também é falha
  if [ "$1" != banco ] && ! grep -qE "RESULTADO" "$log"; then extra="FALHA sem resultado (saída $rc): $(grep -v agent-proxy "$log" | tail -3 | tr '\n' ' ' | cut -c1-400)"; fi
  # os que só preparam (_antes, _meio) não dão resultado; os outros têm que dar um cada
  if [ "$1" = banco ] && [ "$(grep -cE 'ok / ' "$log")" -ne "$(echo "$BANCO" | grep 'teste_' | grep -vcE '_(antes|meio)[.]sql$')" ]; then
    extra="FALHA $(grep -cE 'ok / ' "$log") resultados para $(echo "$BANCO" | grep 'teste_' | grep -vcE '_(antes|meio)[.]sql$') testes: algum parou no meio"; fi
  { echo "== $2 =="; [ -n "$r" ] && echo "$r"; [ -n "$extra" ] && echo "$extra"; echo "   ($1: $((SECONDS-t0))s)"; } > "$log.resumo"
  # imprime o resumo inteiro de uma vez, para as baterias não se misturarem na tela
  flock "$AG_LOGS/tela" cat "$log.resumo"
}
[ "$1" = lista ] && { echo "$BATERIAS" | grep '|' | awk -F'|' '{printf "%-13s %s\n", $1, $2}'; exit 0; }
[ -f "$AG_LIBFT" ] && [ -d "$AG_NODE/node_modules/pg" ] || { echo "Falta preparar a máquina: ../ferramentas/preparar.sh"; exit 1; }
exec 9>"$AG_LOGS/trava"; flock -n 9 || { echo "já tem uma rodada de testes em andamento"; exit 1; }
QUAIS=" $* "; rm -f "$AG_LOGS"/*.resumo; INICIO=$SECONDS
ag_liga 9>&- || { echo "não consegui ligar o Postgres local"; exit 1; }
[ "$QUAIS" = " banco " ] || ag_monta "$PG" t_modelo || { echo "FALHA ao montar o banco modelo"; exit 1; }
while IFS='|' read -r nome titulo cmd; do
  [ -z "$nome" ] && continue
  [ $# -gt 0 ] && [[ "$QUAIS" != *" $nome "* ]] && continue
  while [ "$(jobs -rp | wc -l)" -ge "$AO_MESMO_TEMPO" ]; do wait -n; done
  uma "$nome" "$titulo" "$cmd" 9>&- &
done <<< "$BATERIAS"
wait
N=$(ls "$AG_LOGS"/*.resumo 2>/dev/null | wc -l)
[ "$N" -gt 0 ] || { echo "nenhuma bateria com esse nome (veja ./rodar.sh lista)"; exit 1; }
RUINS=$(cat "$AG_LOGS"/*.resumo | grep -cE "FAIL|FALHA|ERROR|ERRO GERAL|[1-9][0-9]* falhas")
echo; echo "TOTAL: $N baterias em $((SECONDS-INICIO))s, $([ "$RUINS" = 0 ] && echo 'nenhuma falha' || echo "$RUINS linhas com falha")"
[ "$RUINS" = 0 ]
