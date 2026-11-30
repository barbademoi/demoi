"""Marca MDC — selo metálico (Marcellus). Gera todas as versões com texto em curvas."""
import os
from texto import Fonte, texto_reto, texto_arco

MARC = Fonte('Marcellus.ttf')

# ── Paletas ───────────────────────────────────────────────────────────────
OURO = ['#7A5418', '#D9AE55', '#FFF0BA', '#C9973A', '#F3D686', '#A9792A', '#6E4A14']   # p/ fundo escuro
OURO_V = ['#FFF3C4', '#E2B95E', '#B98A2F', '#F0D07D']
OURO_ESC = ['#5E3F0E', '#A97A26', '#D8B160', '#8C6420', '#C79A45', '#7A5418', '#4F3509']  # p/ fundo claro
OURO_ESC_V = ['#C9A04C', '#9C6F22', '#7A5418', '#B8893A']

def defs(uid, ouro, ouroV, sombra):
    o = ''.join(f'<stop offset="{p}" stop-color="{c}"/>' for p, c in zip(['0', '.2', '.36', '.5', '.68', '.85', '1'], ouro))
    v = ''.join(f'<stop offset="{p}" stop-color="{c}"/>' for p, c in zip(['0', '.45', '.55', '1'], ouroV))
    filt = ''
    if sombra:
        cor, op = sombra
        filt = f'''<filter id="g{uid}" x="-10%" y="-10%" width="120%" height="120%"><feOffset in="SourceAlpha" dy="1" result="o"/><feGaussianBlur in="o" stdDeviation=".6" result="b"/><feFlood flood-color="{cor}" flood-opacity="{op}"/><feComposite in2="b" operator="in" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="SourceGraphic"/></feMerge></filter>'''
    return f'''<defs><linearGradient id="o{uid}" gradientUnits="userSpaceOnUse" x1="20" y1="10" x2="180" y2="190">{o}</linearGradient>
<linearGradient id="v{uid}" gradientUnits="userSpaceOnUse" x1="0" y1="72" x2="0" y2="104">{v}</linearGradient>
<radialGradient id="c{uid}" cx="100" cy="86" r="104" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#232326"/><stop offset=".7" stop-color="#121214"/><stop offset="1" stop-color="#050506"/></radialGradient>{filt}</defs>'''

def losango(cx, cy, r): return f'M{cx},{cy-r} L{cx+r*0.62},{cy} L{cx},{cy+r} L{cx-r*0.62},{cy} Z'

def miolo(uid, cor_anel, cor_mdc, cor_traco, com_filtro, campo):
    """Conteúdo do selo (viewBox 0 0 200 200)."""
    cima = texto_arco(MARC, 'MÉTODO DEMÔI', 12.6, 100, 100, 72.5, -90, 2.4, True)
    baixo = texto_arco(MARC, 'DE CRESCIMENTO', 12.6, 100, 100, 82, 90, 2.4, False)
    mdc = texto_reto(MARC, 'MDC', 40, 100, 103, 1.2)
    w = sum(MARC.avanco(c, 40) for c in 'MDC') + 2.4
    lados = losango(22.5, 100, 4.2) + ' ' + losango(177.5, 100, 4.2)
    y = 112
    barras = ''.join(f'<rect x="{x}" y="{y+18-h}" width="7.5" height="{h}" rx="1"/>' for x, h in [(85.5, 8), (96.25, 13), (107, 18)])
    fundo = f'<circle cx="100" cy="100" r="98.5" fill="url(#c{uid})"/>' if campo else ''
    filtro = f' filter="url(#g{uid})"' if com_filtro else ''
    return f'''{fundo}<g fill="none" stroke="{cor_traco}"><circle cx="100" cy="100" r="96" stroke-width="3.6"/><circle cx="100" cy="100" r="91.2" stroke-width=".9"/><circle cx="100" cy="100" r="62.5" stroke-width="2"/><circle cx="100" cy="100" r="58.8" stroke-width=".7"/></g>
<g{filtro}><path fill="{cor_anel}" d="{cima} {baixo} {lados}"/><path fill="{cor_mdc}" d="{mdc}"/><path d="M{100-w/2:.1f} {y-3.5} H{100+w/2:.1f}" stroke="{cor_traco}" stroke-width=".9"/><g fill="{cor_anel}">{barras}</g></g>'''

def selo(estilo, uid):
    if estilo == 'metal-com-fundo':
        d = defs(uid, OURO, OURO_V, ('#000', .85)); m = miolo(uid, f'url(#o{uid})', f'url(#v{uid})', f'url(#o{uid})', True, True)
    elif estilo == 'metal-sem-fundo':           # para fundos escuros
        d = defs(uid, OURO, OURO_V, ('#000', .85)); m = miolo(uid, f'url(#o{uid})', f'url(#v{uid})', f'url(#o{uid})', True, False)
    elif estilo == 'metal-sem-fundo-claro':     # para fundos claros: ouro mais escuro, sombra suave
        d = defs(uid, OURO_ESC, OURO_ESC_V, ('#3a2600', .25)); m = miolo(uid, f'url(#o{uid})', f'url(#v{uid})', f'url(#o{uid})', True, False)
    else:                                        # chapado:<cor>
        cor = estilo.split(':')[1]; d = ''; m = miolo(uid, cor, cor, cor, False, False)
    return d, m

def svg_selo(estilo, uid='a'):
    d, m = selo(estilo, uid)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">{d}{m}</svg>'

def svg_horizontal(estilo, cor_nome, cor_sub, uid='h'):
    """Selo + nome ao lado (cabeçalho do site, assinatura de e-mail, cartão)."""
    d, m = selo(estilo, uid)
    def linha(txt, tam, esp, x, base):
        out, xx = [], x
        for ch in txt:
            out.append(MARC.caminho(ch, tam, (1, 0, 0, 1, xx, base))); xx += MARC.avanco(ch, tam) + esp
        return ' '.join(out), xx - x - esp
    l1, w1 = linha('MÉTODO DEMÔI', 46, 3, 236, 98)
    l2, w2 = linha('DE CRESCIMENTO', 26.5, 6.2, 238, 140)
    largura = int(236 + max(w1, w2) + 12)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {largura} 200">{d}{m}
<path fill="{cor_nome}" d="{l1}"/><path fill="{cor_sub}" d="{l2}"/><path d="M238 114 H{236+w1:.0f}" stroke="{cor_sub}" stroke-width="1.2"/></svg>'''

def svg_icone():
    """Ícone simplificado (16–64 px): disco grafite, anel dourado e MDC."""
    d = defs('i', OURO, OURO_V, None)
    mdc = texto_reto(MARC, 'MDC', 54, 100, 119, 1)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">{d}<circle cx="100" cy="100" r="98" fill="url(#ci)"/>
<circle cx="100" cy="100" r="88" fill="none" stroke="url(#oi)" stroke-width="9"/><path fill="url(#oi)" d="{mdc}"/></svg>'''

if __name__ == '__main__':
    os.makedirs('pacote/svg', exist_ok=True)
    arqs = {
      'mdc-selo-metal-com-fundo': svg_selo('metal-com-fundo', 'mcf'),
      'mdc-selo-metal-sem-fundo-p-fundo-escuro': svg_selo('metal-sem-fundo', 'msfe'),
      'mdc-selo-metal-sem-fundo-p-fundo-claro': svg_selo('metal-sem-fundo-claro', 'msfc'),
      'mdc-selo-dourado-chapado': svg_selo('chapado:#C9973A'),
      'mdc-selo-preto': svg_selo('chapado:#0B0B0C'),
      'mdc-selo-branco': svg_selo('chapado:#FFFFFF'),
      'mdc-horizontal-p-fundo-escuro': svg_horizontal('metal-com-fundo', '#F3F1EC', '#D9AE55', 'hze'),
      'mdc-horizontal-p-fundo-claro': svg_horizontal('metal-sem-fundo-claro', '#0B0B0C', '#8C6420', 'hzc'),
      'mdc-horizontal-branco': svg_horizontal('chapado:#FFFFFF', '#FFFFFF', '#FFFFFF'),
      'mdc-horizontal-preto': svg_horizontal('chapado:#0B0B0C', '#0B0B0C', '#0B0B0C'),
      'mdc-icone': svg_icone(),
    }
    for n, s in arqs.items(): open(f'pacote/svg/{n}.svg', 'w').write(s)
    print('\n'.join(arqs))
