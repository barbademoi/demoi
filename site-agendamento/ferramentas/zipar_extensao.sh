#!/bin/bash
# Monta o .zip da extensão do Chrome para mandar ao dono (o .zip não vai para o Git).
set -e
cd "$(dirname "$0")/../.."; V=$(python3 -I -c "import json; print(json.load(open('extensao-agenda-servico/manifest.json'))['version'])")
Z="extensao-agenda-servico-$V.zip"; rm -f "$Z"; zip -qr "$Z" extensao-agenda-servico -x '*/.*'; echo "$PWD/$Z"
