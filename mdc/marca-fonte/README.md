# Marca MDC — selo metálico

`marca.py` gera todas as versões do selo com o texto convertido em curvas
(não depende de fonte instalada). Fonte: **Marcellus** (Google Fonts).
Cores: ouro metálico (degradê `#7A5418 → #FFF0BA → #6E4A14`), carvão `#0B0B0C`,
creme `#F3F1EC`. Versões de 1 cor: dourado `#C9973A`, preto e branco.

```bash
pip install fonttools
# baixe Marcellus.ttf (fonts.google.com/specimen/Marcellus) para esta pasta
python3 marca.py          # gera pacote/svg/*.svg
```
