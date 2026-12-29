#!/bin/bash
# Publica o painel ou o site no ar (Vercel). Só com a aprovação do dono, e só do que já está salvo no Git.
#   publicar.sh painel            publica admin/ e confere arquivo por arquivo
#   publicar.sh site              publica app/ e confere
#   publicar.sh conferir painel   só confere o que está no ar (não publica nada)
# A credencial é colocada pelo proxy da máquina da nuvem: não existe chave aqui.
set -e
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"; SO_CONFERIR=""; [ "$1" = conferir ] && { SO_CONFERIR=1; shift; }
case "$1" in
  painel) PROJ=demoi-painel; PASTA="$RAIZ/admin"; END=painel.demoibarbearia.com.br ;;
  site)   PROJ=demoi-agendamento; PASTA="$RAIZ/app"; END=agendar.demoibarbearia.com.br ;;
  *) sed -n 2,7p "$0"; exit 1 ;;
esac
if [ -z "$SO_CONFERIR" ]; then
  [ -z "$(git -C "$RAIZ" status --porcelain -- "$PASTA")" ] || { echo "há mudança não salva no Git em $PASTA: salve antes de publicar"; exit 1; }
fi
exec python3 -I "$RAIZ/ferramentas/publicar.py" "$PROJ" "$PASTA" "$END" "${SO_CONFERIR:-0}"
