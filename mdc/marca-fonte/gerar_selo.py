"""Gera o selo do MDC com todo o texto convertido em curvas (não depende de fonte)."""
import math, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

class Fonte:
    def __init__(self, arq):
        self.f = TTFont(arq); self.gs = self.f.getGlyphSet(); self.cmap = self.f.getBestCmap()
        self.upm = self.f['head'].unitsPerEm
    def glifo(self, ch): return self.cmap[ord(ch)]
    def avanco(self, ch, tam): return self.gs[self.glifo(ch)].width * tam / self.upm
    def caminho(self, ch, tam, matriz):
        """matriz (a,b,c,d,e,f) em coordenadas de tela; aplica escala e inverte y da fonte."""
        s = tam / self.upm
        a, b, c, d, e, f = matriz
        # glifo: (x,y) fonte -> (x*s, -y*s) local -> matriz
        t = (a * s, b * s, -c * s, -d * s, e, f)
        pen = SVGPathPen(self.gs)
        self.gs[self.glifo(ch)].draw(TransformPen(pen, t))
        return pen.getCommands()

def texto_reto(fonte, txt, tam, cx, base, espac=0):
    larg = sum(fonte.avanco(ch, tam) for ch in txt) + espac * (len(txt) - 1)
    x = cx - larg / 2; d = []
    for ch in txt:
        d.append(fonte.caminho(ch, tam, (1, 0, 0, 1, x, base)))
        x += fonte.avanco(ch, tam) + espac
    return ' '.join(d)

def texto_arco(fonte, txt, tam, cx, cy, r, centro_graus, espac, em_cima=True):
    avs = [fonte.avanco(ch, tam) for ch in txt]
    total = sum(avs) + espac * (len(txt) - 1)
    d = []; s = 0
    for ch, av in zip(txt, avs):
        meio = s + av / 2 - total / 2           # distância do centro do texto
        if em_cima:
            th = math.radians(centro_graus) + meio / r; rot = th + math.pi / 2
        else:
            th = math.radians(centro_graus) - meio / r; rot = th - math.pi / 2
        px, py = cx + r * math.cos(th), cy + r * math.sin(th)
        co, si = math.cos(rot), math.sin(rot)
        # glifo centrado: desloca -av/2 no eixo x local antes de girar
        ox, oy = -av / 2, 0
        e = px + co * ox - si * oy; f = py + si * ox + co * oy
        d.append(fonte.caminho(ch, tam, (co, si, -si, co, e, f)))
        s += av + espac
    return ' '.join(d)

def estrela(cx, cy, R, r=None):
    r = r or R * 0.42; pts = []
    for i in range(10):
        a = math.radians(-90 + i * 36); rr = R if i % 2 == 0 else r
        pts.append(f'{cx + rr * math.cos(a):.2f},{cy + rr * math.sin(a):.2f}')
    return 'M' + ' L'.join(pts) + ' Z'

def selo(marca, texto, fundo=None):
    anton, inter = Fonte('Anton.ttf'), Fonte('Inter-Bold.otf')
    cima = texto_arco(inter, 'MÉTODO DEMÔI', 13, 100, 100, 72.5, -90, 2.6, True)
    baixo = texto_arco(inter, 'DE CRESCIMENTO', 13, 100, 100, 81.5, 90, 2.6, False)
    mdc = texto_reto(anton, 'MDC', 44, 100, 106, 1)
    est = estrela(23.5, 100, 4.6) + ' ' + estrela(176.5, 100, 4.6)
    bg = f'<circle cx="100" cy="100" r="98" fill="{fundo}"/>' if fundo else ''
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">{bg}
<circle cx="100" cy="100" r="95" fill="none" stroke="{marca}" stroke-width="3.5"/>
<circle cx="100" cy="100" r="61" fill="none" stroke="{marca}" stroke-width="1.6"/>
<path fill="{marca}" d="{cima} {baixo} {est}"/>
<path fill="{texto}" d="{mdc}"/>
<g fill="{marca}"><rect x="80" y="118" width="9" height="11" rx="1.5"/><rect x="95.5" y="112" width="9" height="17" rx="1.5"/><rect x="111" y="104" width="9" height="25" rx="1.5"/></g>
</svg>'''

import os
os.makedirs('final', exist_ok=True)
VARIANTES = {
    'mdc-selo-escuro': ('#D9A441', '#F3F1EC', None),        # para fundo escuro (transparente)
    'mdc-selo-claro': ('#B8862C', '#0B0B0C', None),         # para fundo claro (transparente)
    'mdc-selo-com-fundo': ('#D9A441', '#F3F1EC', '#0B0B0C'),# disco escuro: perfil, ícone
    'mdc-selo-preto': ('#0B0B0C', '#0B0B0C', None),         # 1 cor: carimbo, gravação
    'mdc-selo-branco': ('#FFFFFF', '#FFFFFF', None),        # 1 cor sobre foto/escuro
}
for nome, (m, t, f) in VARIANTES.items():
    open(f'final/{nome}.svg', 'w').write(selo(m, t, f))
print('ok')

def icone_simples():
    """Para 16–48 px: disco escuro, anel latão, MDC grande e as barras. Sem texto em volta."""
    anton = Fonte('Anton.ttf')
    mdc = texto_reto(anton, 'MDC', 62, 100, 106, 1)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
<circle cx="100" cy="100" r="98" fill="#0B0B0C"/>
<circle cx="100" cy="100" r="88" fill="none" stroke="#D9A441" stroke-width="9"/>
<path fill="#F3F1EC" d="{mdc}"/>
<g fill="#D9A441"><rect x="72" y="136" width="14" height="14" rx="2"/><rect x="93" y="128" width="14" height="22" rx="2"/><rect x="114" y="119" width="14" height="31" rx="2"/></g>
</svg>'''
open('final/mdc-icone-simples.svg', 'w').write(icone_simples())
