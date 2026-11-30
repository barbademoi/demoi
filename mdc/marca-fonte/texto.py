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

