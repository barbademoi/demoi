"""Lê a planilha "Relatório de Assinantes" do Agenda Serviço e grava os assinantes no painel.

uso:
  python3 -I assinantes.py planilha.xlsx --posicao AAAA-MM-DD --conferir
      só lê e confere: mostra contagens e somas (nunca nomes ou telefones)
  python3 -I assinantes.py planilha.xlsx --posicao AAAA-MM-DD --enviar --url https://<projeto>.supabase.co \\
      --chave-publica <chave pública do site> --chave arquivo_da_chave [--parte 50] [--fim]
  acrescente --somente numeros.txt (um telefone por linha) para mandar só essas pessoas da planilha,
  num lote à parte ("complemento"): serve para quem ficou de fora porque já estava no painel.

--posicao é a data da planilha ("posição em ..."), a mesma do Resumo.
A chave de uso único é a mesma da importação dos relatórios (ver enviar.py): quem cuida do banco cria a
chave num arquivo só seu e grava no banco só o sha256 dela. O programa nunca mostra a chave.

O que vira cada aba (uma pessoa = DDD + 8 últimos números do telefone):
  1. Recebidos ......... cobrança paga, com o recebimento do clube (data e forma do pagamento)
  2. A Receber ......... cobrança em aberto
  3. Inadimplentes ..... cobrança em aberto já vencida (o painel mostra como vencida)
  4. Novos ............. contrato começa na data da venda
  5. Ativos sem cobrança  contrato "Pelo Agenda Serviço" com a observação "Conferir"
Todo o resto entra com cobrança manual: daqui pra frente o dono dá baixa no painel.
Valor e dia do contrato: os da cobrança mais nova em A Receber; senão Inadimplentes; senão Recebidos;
senão a venda. Quem já está no painel fica de fora (o banco conta e diz o motivo).
Se uma parte der erro, ela volta atrás inteira; rode de novo com a mesma planilha: o lote continua de onde
parou. O lote só fecha se o que ficou no banco bater com a planilha; se não bater, ele continua aberto e o
programa mostra o id dele (quem cuida do banco confere e, se for preciso, desfaz com ag_imp_assin_desfazer).
A mesma planilha não entra duas vezes; o mesmo complemento (mesma planilha e mesmos números) também não.
Com --somente, todos os números do arquivo precisam estar na planilha e entrar no lote: se algum ficar de
fora (o número já tem contrato no painel, de qualquer situação), o lote não fecha e o programa diz qual (só
os 4 últimos números) e quantos já entraram. Confira esse contrato (contrato que está valendo não se apaga)
e rode de novo com o mesmo arquivo: o lote continua de onde parou. Ou peça para desfazer o lote.
As opções vão sempre separadas do valor ("--somente numeros.txt", nunca "--somente=numeros.txt").
"""
import collections
import datetime as dt
import hashlib
import json
import os
import re
import ssl
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal, ROUND_HALF_UP

import openpyxl

B = "60cd4fbd-dc1b-45ba-97d1-052cb6c191c7"

ABAS = {
    "1": ("receb", ["Cliente", "Telefone", "Plano", "Tipo de Contrato", "Valor", "Vencimento", "Pagamento",
                    "Forma de Pagamento"]),
    "2": ("areceber", ["Cliente", "Telefone", "Plano", "Tipo de Contrato", "Valor", "Vencimento", "Situação"]),
    "3": ("inad", ["Cliente", "Telefone", "Plano", "Tipo de Contrato", "Valor", "Vencimento", "Situação"]),
    "4": ("novos", ["Cliente", "Telefone", "Plano", "Tipo de Contrato", "Valor", "Data da Venda", "Situação",
                    "Modalidade de Cobrança"]),
    "5": ("semcob", ["Cliente", "Telefone", "Plano", "Tipo de Contrato", "Valor", "Data da Venda", "Situação",
                     "Modalidade de Cobrança"]),
}
PARTICULAS = {"da", "de", "do", "das", "dos", "e"}
OBS_SEM_COBRANCA = "Conferir: ativo sem cobrança no Agenda Serviço."
SITUACAO = {"areceber": "a vencer", "inad": "vencida", "novos": "ativo", "semcob": "ativo"}


class Erro(Exception):
    """Erro de leitura que diz só aba, linha e coluna (nunca o conteúdo da célula)."""


OPCOES_COM_VALOR = {"--posicao", "--url", "--chave-publica", "--chave", "--parte", "--somente"}
OPCOES_SEM_VALOR = {"--conferir", "--enviar", "--fim"}


def conferir_opcoes(argv):
    """Recusa opção desconhecida, "--opção=valor" e argumento solto (não mostra o texto: pode ser um telefone)."""
    if len(argv) < 2 or argv[1].startswith("--"):
        raise SystemExit(__doc__)
    i, vistas = 2, set()
    while i < len(argv):
        a = argv[i]
        if a in OPCOES_COM_VALOR or a in OPCOES_SEM_VALOR:
            if a in vistas:
                raise SystemExit(f"opção repetida: {a} (vale só uma vez). Nada foi enviado.")
            vistas.add(a)
            i += 2 if a in OPCOES_COM_VALOR else 1
            continue
        if a.startswith("--"):
            nome = a.split("=", 1)[0]
            if "=" in a and nome in OPCOES_COM_VALOR:
                raise SystemExit(f"use '{nome} valor' (com espaço, sem '='). Nada foi enviado.")
            raise SystemExit(f"opção desconhecida: {nome}. Nada foi enviado.")
        raise SystemExit(f"argumento a mais na posição {i} (só a planilha vai sem opção na frente). Nada foi enviado.")


def arg(nome, padrao=None):
    if nome in sys.argv:
        i = sys.argv.index(nome) + 1
        if i >= len(sys.argv) or sys.argv[i].startswith("--"):
            raise SystemExit(f"{nome} precisa de um valor")
        return sys.argv[i]
    return padrao


def sem_acento(s):
    return "".join(ch for ch in unicodedata.normalize("NFD", s) if unicodedata.category(ch) != "Mn")


def dinheiro(v, onde):
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        raise Erro(f"{onde}: valor não é número")
    d = Decimal(str(v)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if d < 0:
        raise Erro(f"{onde}: valor negativo")
    return d


def data(v, onde):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    if isinstance(v, str):
        m = re.fullmatch(r"\s*(\d{2})/(\d{2})/(\d{4})(?:\s+\d{2}:\d{2}(?::\d{2})?)?\s*", v)
        if m:
            try:
                return dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
            except ValueError:
                pass
    raise Erro(f"{onde}: data inválida")


def digitos(v, onde):
    d = re.sub(r"\D", "", str(v or ""))
    if len(d) >= 12 and d.startswith("55"):
        d = d[2:]
    if len(d) not in (10, 11):
        raise Erro(f"{onde}: telefone com {len(d)} dígitos")
    return d


def chave(d):
    return d[:2] + d[-8:]


def telefone(d):
    return f"({d[:2]}) {d[2:-4]}-{d[-4:]}"


def nome_limpo(v):
    s = re.sub(r"\s+", " ", str(v or "")).strip()
    letras = [ch for ch in s if ch.isalpha()]
    if letras and (s == s.upper() or s == s.lower()):
        partes = s.lower().split(" ")
        s = " ".join(p if (i > 0 and p in PARTICULAS) else p[:1].upper() + p[1:] for i, p in enumerate(partes))
    return s


def texto(v):
    """Texto sem acento, minúsculo e com um espaço só (para comparar)."""
    return re.sub(r"\s+", " ", sem_acento(str(v or ""))).strip().lower()


def plano_chave(s):
    return re.sub(r"\s+", "", str(s or "")).lower()


def forma_contrato(forma):
    f = sem_acento(str(forma or "")).lower()
    if "pix" in f:
        return "pix"
    if "cart" in f:
        return "cartao"
    if "dinheiro" in f:
        return "dinheiro"
    if "as pay" in f:
        return "cartao_pix"
    return None


def ler(caminho):
    """Devolve {aba: [linhas]} com os dados já convertidos, e quantas linhas sem telefone cada aba tinha."""
    wb = openpyxl.load_workbook(caminho, data_only=True)
    achou, sobras = {}, {}
    for ws in wb.worksheets:
        m = re.match(r"\s*([1-5])\.", ws.title)
        if not m:
            continue
        nome, cab = ABAS[m.group(1)]
        if nome in achou:
            raise Erro(f"aba {m.group(1)} aparece duas vezes")
        lido = [str(c.value).strip() if c.value is not None else "" for c in ws[4]][1:1 + len(cab)]
        if lido != cab:
            raise Erro(f"aba {m.group(1)}: o cabeçalho da linha 4 não é o esperado")
        linhas, sem_tel, total = [], 0, None
        for r in range(5, ws.max_row + 1):
            cel = [ws.cell(row=r, column=j).value for j in range(2, 2 + len(cab))]
            onde = f"aba {m.group(1)}, linha {r}"
            if cel[1] in (None, ""):
                rot = str(cel[0] or "").strip().lower()
                if rot.startswith("total"):
                    total = cel[4]
                elif cel[4] not in (None, ""):
                    raise Erro(onde + ": linha com valor e sem telefone")
                sem_tel += 1          # linha de total, linha vazia e rodapé
                continue
            dig = digitos(cel[1], onde + ", telefone")
            x = {"linha": r, "dig": dig, "ch": chave(dig), "nome": nome_limpo(cel[0]), "plano": str(cel[2] or "").strip(),
                 "valor": dinheiro(cel[4], onde + ", valor"), "tipo": texto(cel[3])}
            if nome in SITUACAO:
                x["situacao"] = texto(cel[6])
            if nome in ("receb", "areceber", "inad"):
                x["venc"] = data(cel[5], onde + ", vencimento")
            else:
                x["venda"] = data(cel[5], onde + ", data da venda")
                x["modalidade"] = str(cel[7] or "").strip()
            if nome == "receb":
                x["pago"] = data(cel[6], onde + ", pagamento")
                x["forma"] = re.sub(r"\s+", " ", str(cel[7] or "")).strip()
            if not x["plano"]:
                raise Erro(onde + ": sem plano")
            linhas.append(x)
        if total is None or dinheiro(total, f"aba {m.group(1)}, total") != sum((x["valor"] for x in linhas), Decimal(0)):
            raise Erro(f"aba {m.group(1)}: a soma das linhas não bate com a linha Total")
        achou[nome] = linhas
        sobras[nome] = sem_tel
    falta = [n for n, _ in ABAS.values() if n not in achou]
    if falta:
        raise Erro("faltam abas: " + ", ".join(falta))
    return achou, sobras


def ultima(lista, campo):
    return max(lista, key=lambda x: (x[campo], x["linha"])) if lista else None


def venc_contrato(desde, dia, k, importado):
    """Mesma conta de ag_cob_venc (mensal)."""
    if k == 0 and not importado:
        return desde
    ano, mes = divmod(desde.year * 12 + desde.month - 1 + k, 12)
    mes += 1
    ultimo = (dt.date(ano + (mes == 12), mes % 12 + 1, 1) - dt.timedelta(days=1)).day
    return dt.date(ano, mes, min(max(dia, 1), ultimo))


def montar(abas, posicao):
    """Junta as linhas por pessoa e devolve (pessoas, problemas). Cada pessoa já no formato do banco."""
    por = collections.OrderedDict()
    pessoas, prob = [], collections.Counter()
    for nome in ("receb", "areceber", "inad", "novos", "semcob"):
        for x in abas[nome]:
            por.setdefault(x["ch"], collections.defaultdict(list))[nome].append(x)
            if x["tipo"] != "assinatura":
                prob["tipo_de_contrato"] += 1          # só contratos de assinatura (mensal)
            if nome in SITUACAO and x["situacao"] != SITUACAO[nome]:
                prob["situacao"] += 1
    dias = dt.timedelta
    for ch, g in por.items():
        todas = [x for n in g for x in g[n]]
        planos = {plano_chave(x["plano"]) for x in todas}
        if len(planos) > 1:
            prob["mais_de_um_plano"] += 1
            continue
        plano = ultima(todas, "linha")["plano"]
        nomes = collections.Counter(x["nome"] for x in todas if x["nome"])
        nome = max(nomes, key=lambda s: (nomes[s], len(s))) if nomes else ""
        dig = max(todas, key=lambda x: (len(x["dig"]), x["linha"]))["dig"]
        cob = []
        for x in g["receb"]:
            cob.append({"vencimento": x["venc"].isoformat(), "valor": str(x["valor"]), "status": "paga",
                        "pago_em": x["pago"].isoformat(), "forma_nome": x["forma"]})
        for x in g["areceber"] + g["inad"]:
            cob.append({"vencimento": x["venc"].isoformat(), "valor": str(x["valor"]), "status": "aberta"})
        comps = [c["vencimento"][:7] for c in cob]
        if len(comps) != len(set(comps)):
            prob["dois_no_mesmo_mes"] += 1
            continue
        fonte = (ultima(g["areceber"], "venc") or ultima(g["inad"], "venc") or ultima(g["receb"], "venc")
                 or (g["semcob"] or [None])[0] or (g["novos"] or [None])[0])
        dia = (fonte.get("venc") or fonte.get("venda")).day
        mais_antiga = min((dt.date.fromisoformat(c["vencimento"]) for c in cob), default=None)
        if g["novos"]:
            desde, imp = min(x["venda"] for x in g["novos"]), False
            if mais_antiga and mais_antiga < desde:
                desde = mais_antiga        # cobrança antes da venda: o contrato começa nela
        elif g["semcob"]:
            desde, imp = min(x["venda"] for x in g["semcob"]), False
        else:
            desde, imp = posicao.replace(day=1), True
            if mais_antiga and mais_antiga < desde:
                desde = mais_antiga.replace(day=1)
        # os mesmos limites que o banco confere (assim uma --posicao errada aparece já no --conferir)
        if not posicao - dias(days=3660) <= desde <= posicao:
            prob["inicio_fora_do_periodo"] += 1
        for c in cob:
            if not posicao - dias(days=400) <= dt.date.fromisoformat(c["vencimento"]) <= posicao + dias(days=62):
                prob["vencimento_fora_do_periodo"] += 1
            if c["status"] == "paga" and not posicao - dias(days=400) <= dt.date.fromisoformat(c["pago_em"]) <= posicao:
                prob["pagamento_fora_do_periodo"] += 1
        if fonte["valor"] <= 0:
            prob["valor_zero"] += 1
        if g["semcob"] and cob:
            prob["sem_cobranca_mas_com_cobranca"] += 1
        manual = bool(cob) or not g["semcob"]
        pagas = sorted(g["receb"], key=lambda x: (x["pago"], x["venc"], x["linha"]))
        fp = forma_contrato(pagas[-1]["forma"]) if pagas else None
        if fp is None and any("as pay" in sem_acento(x.get("modalidade", "")).lower() for x in g["novos"] + g["semcob"]):
            fp = "cartao_pix"
        p = {"telefone": telefone(dig), "nome": nome, "plano": plano, "valor": str(fonte["valor"]), "dia": dia,
             "desde": desde.isoformat(), "importado": imp, "cobranca": "manual" if manual else "agenda_servico",
             "forma_pagamento": fp, "obs": None if manual else OBS_SEM_COBRANCA, "cobrancas": cob}
        # nenhum mês do contrato até a data da planilha pode ficar sem cobrança gravada (viraria "vencida" à toa)
        if manual:
            gravadas = {c["vencimento"][:7] for c in cob}
            k = 0
            while True:
                v = venc_contrato(desde, dia, k, imp)
                if v >= posicao:
                    break
                if v >= desde and v.isoformat()[:7] not in gravadas:
                    prob["mes_sem_cobranca_antes_da_planilha"] += 1
                k += 1
        pessoas.append(p)
    return pessoas, prob


def br(v):
    s = f"{Decimal(v):,.2f}"
    return "R$ " + s.replace(",", "X").replace(".", ",").replace("X", ".")


def totais(pessoas):
    t = collections.Counter()
    s = collections.defaultdict(Decimal)
    for p in pessoas:
        t["pessoas"] += 1
        t[p["cobranca"]] += 1
        s["valor_mensal"] += Decimal(p["valor"])
        for c in p["cobrancas"]:
            t[c["status"]] += 1
            s["valor_" + c["status"]] += Decimal(c["valor"])
            if c["status"] == "paga" and Decimal(c["valor"]) > 0:
                t["recebimentos"] += 1
                s["valor_recebimentos"] += Decimal(c["valor"])
    return t, s


def ler_somente(caminho):
    """--somente: um telefone por linha ('#' começa um comentário). Devolve as chaves na ordem do arquivo."""
    chaves = []
    try:
        with open(caminho, encoding="utf-8-sig") as f:
            linhas = f.read().splitlines()
    except OSError:
        raise SystemExit("--somente: não consegui abrir o arquivo")
    except UnicodeDecodeError:
        raise SystemExit("--somente: o arquivo precisa estar em UTF-8 (salve de novo como UTF-8)")
    for n, linha in enumerate(linhas, start=1):
        t = linha.split("#", 1)[0].strip()
        if not t:
            continue
        try:
            d = digitos(t, f"--somente, linha {n}")
        except Erro as e:
            raise SystemExit(str(e))
        if chave(d) in chaves:
            raise SystemExit(f"--somente, linha {n}: número repetido (final {d[-4:]})")
        chaves.append(chave(d))
    if not chaves:
        raise SystemExit("--somente: o arquivo não tem nenhum número")
    if len(chaves) > 200:
        raise SystemExit("--somente: no máximo 200 números")
    return chaves


def filtrar(pessoas, chaves):
    """Só as pessoas do --somente, na ordem do arquivo. Todas precisam estar na planilha (e sem problema)."""
    por = {chave(re.sub(r"\D", "", p["telefone"])): p for p in pessoas}
    faltam = [k for k in chaves if k not in por]
    if faltam:
        raise SystemExit("--somente: " + ", ".join(f"final {k[-4:]}" for k in faltam)
                         + " não está na planilha (ou ficou de fora por um problema dela). Nada foi enviado.")
    return [por[k] for k in chaves]


def conferir(abas, sobras, pessoas, prob, posicao):
    print(f"planilha na posição de {posicao.strftime('%d/%m/%Y')}")
    for nome in ("receb", "areceber", "inad", "novos", "semcob"):
        lin = abas[nome]
        datas = [x.get("venc") or x.get("venda") for x in lin]
        faixa = f"{min(datas).strftime('%d/%m/%Y')} a {max(datas).strftime('%d/%m/%Y')}" if datas else "-"
        print(f"  {nome:9} {len(lin):4} linhas  {br(sum((x['valor'] for x in lin), Decimal(0))):>14}  "
              f"datas {faixa}  (linhas sem telefone: {sobras[nome]})")
    formas = collections.Counter(x["forma"] for x in abas["receb"])
    print("  formas de pagamento:", ", ".join(f"{k} {v}" for k, v in formas.most_common()))
    planos = collections.Counter(p["plano"] for p in pessoas)
    print("  planos:", ", ".join(f"{k} {v}" for k, v in planos.most_common()))
    t, s = totais(pessoas)
    print(f"pessoas: {t['pessoas']} (cobrança manual {t['manual']}, pelo Agenda Serviço {t['agenda_servico']})"
          f"  valor mensal somado {br(s['valor_mensal'])}")
    print(f"cobranças: pagas {t['paga']} ({br(s['valor_paga'])}), em aberto {t['aberta']} ({br(s['valor_aberta'])}),"
          f" recebimentos {t['recebimentos']} ({br(s['valor_recebimentos'])})")
    ab_venc = sum(1 for p in pessoas for c in p["cobrancas"]
                  if c["status"] == "aberta" and c["vencimento"] < posicao.isoformat())
    print(f"  em aberto com vencimento antes de {posicao.strftime('%d/%m')}: {ab_venc} (aparecem como vencidas)")
    novos = sum(1 for p in pessoas if not p["importado"])
    print(f"  contratos com data de início (novos ou sem cobrança): {novos}; com início não informado: {t['pessoas'] - novos}")
    fps = collections.Counter(p["forma_pagamento"] or "-" for p in pessoas)
    print("  forma de cobrança do contrato:", ", ".join(f"{k} {v}" for k, v in fps.most_common()))
    print("problemas:", dict(prob) if prob else "nenhum")


class Banco:
    def __init__(self, url, chave_publica, chave_uso):
        self.url = url.rstrip("/") + "/rest/v1/rpc/ag_imp_carga"
        self.hdr = {"apikey": chave_publica, "Authorization": "Bearer " + chave_publica,
                    "Content-Type": "application/json"}
        self.chave = chave_uso
        self.ctx = None
        if self.url.startswith("https://"):
            cafile = os.environ.get("SSL_CERT_FILE")
            self.ctx = ssl.create_default_context(cafile=cafile) if cafile else ssl.create_default_context()

    def rpc(self, acao, dados=None):
        corpo = json.dumps({"p_barbearia": B, "p_chave": self.chave, "p_acao": acao, "d": dados or {}},
                           ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(self.url, data=corpo, headers=self.hdr, method="POST")
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=90, context=self.ctx) as resp:
                txt = resp.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            raise SystemExit(f"[{acao}] o banco respondeu {e.code} (nada desta parte ficou gravado)")
        return json.loads(txt), time.time() - t0


def centavos(v):
    return int((Decimal(str(v)) * 100).to_integral_value(rounding=ROUND_HALF_UP))


def final(p):
    return re.sub(r"\D", "", p["telefone"])[-4:]


MOTIVOS = {"ja_no_painel": "já tem contrato no painel: ativo, encerrado, excluído ou de outro lote",
           "outro_plano": "é telefone extra de outro plano"}


def enviar(pessoas, posicao, arquivo, complemento=False):
    if arg("--url") is None or arg("--chave-publica") is None or arg("--chave") is None:
        raise SystemExit(__doc__)
    with open(arg("--chave"), encoding="utf-8") as f:
        chave_uso = f.read().strip()
    if len(chave_uso) < 32:
        raise SystemExit("a chave do arquivo é curta demais")
    parte = int(arg("--parte", "50"))
    if not 1 <= parte <= 200:
        raise SystemExit("--parte vai de 1 a 200")
    u = urllib.parse.urlsplit(arg("--url"))
    if not (u.scheme == "https" or (u.scheme == "http" and u.hostname in ("localhost", "127.0.0.1"))):
        raise SystemExit("--url precisa começar com https:// (http:// só para teste no próprio computador)")
    db = Banco(arg("--url"), arg("--chave-publica"), chave_uso)

    r, seg = db.rpc("assin_lote", {"posicao": posicao.isoformat(), "arquivo": arquivo})
    if not r.get("ok"):
        mot = r.get("motivo")
        if mot == "lote_aberto":
            raise SystemExit(f"[lote] recusado: há outro lote aberto, de outra planilha ou de outro arquivo do --somente "
                             f"(lote {r.get('lote')}, posição {r.get('posicao')}, aberto em {r.get('criado_em')}). Termine "
                             "aquele lote (rode de novo com a mesma planilha e o mesmo arquivo de números) ou peça para "
                             "desfazê-lo (ag_imp_assin_desfazer). Nada foi enviado.")
        if mot == "ja_importado":
            o_que = ("este complemento (mesma planilha e mesmos números) já foi importado" if complemento
                     else "esta planilha já foi importada")
            raise SystemExit(f"[lote] {o_que} (lote {r.get('lote')}, fechado em {r.get('fim_em')}). Nada foi enviado.")
        if mot == "posicao":
            raise SystemExit("[lote] recusado: a data da planilha (--posicao) precisa ser de hoje ou dos últimos 60 dias")
        raise SystemExit(f"[lote] recusado: {mot}")
    lote = r["lote"]
    print(("lote retomado" if r.get("retomado") else "lote aberto") + f" (lote {lote}) em {seg:.1f}s")

    no_lote, pulados = [], collections.Counter()
    gravado = collections.Counter()
    for n, i in enumerate(range(0, len(pessoas), parte), start=1):
        bloco = pessoas[i:i + parte]
        r, seg = db.rpc("assin_parte", {"lote": lote, "pessoas": bloco})
        if not r.get("ok"):
            mot = str(r.get("motivo"))
            if "23505" in mot:
                raise SystemExit(f"[parte {n}] recusada: {mot} (nada desta parte ficou gravado). 23505 quer dizer que já "
                                 "existe no painel uma cobrança igual, em geral a mensalidade do mesmo mês de um contrato "
                                 "antigo desse número: rodar de novo não resolve; apague por dentro do banco a cobrança "
                                 f"antiga sem recebimento e rode de novo (o lote {lote} continua aberto).")
            raise SystemExit(f"[parte {n}] recusada: {mot} (nada desta parte ficou gravado; rode de novo)")
        fora = {x["i"]: x["motivo"] for x in r.get("pulados") or []}
        criados = [p for j, p in enumerate(bloco) if j not in fora]
        for j, mot in fora.items():
            pulados[mot] += 1
            if mot == "ja_importado":
                no_lote.append(bloco[j])
        no_lote.extend(criados)
        t, s = totais(criados)
        esperado = {"criados": t["pessoas"], "pagas": t["paga"], "abertas": t["aberta"], "recebimentos": t["recebimentos"],
                    "valor_pagas": centavos(s["valor_paga"]), "valor_abertas": centavos(s["valor_aberta"]),
                    "valor_recebimentos": centavos(s["valor_recebimentos"])}
        veio = {k: (centavos(r[k]) if k.startswith("valor") else int(r[k])) for k in esperado}
        if veio != esperado:
            raise SystemExit(f"[parte {n}] as contagens não bateram: gravado {veio}, esperado {esperado}")
        gravado["criados"] += veio["criados"]
        gravado["clientes_novos"] += int(r.get("clientes_novos") or 0)
        print(f"  parte {n}: {veio['criados']} assinantes, {veio['pagas']} pagas, {veio['abertas']} em aberto"
              f"{', ' + str(len(fora)) + ' de fora' if fora else ''} em {seg:.1f}s")
        # complemento: cada número pedido tem que entrar; quem ficou de fora segura o lote aberto
        barrados = {j: mot for j, mot in fora.items() if mot != "ja_importado"}
        if complemento and barrados:
            qtd, ja = len(barrados), len(no_lote)
            entraram = ("nenhum número do arquivo entrou ainda" if ja == 0 else
                        "1 número do arquivo já entrou e está no painel" if ja == 1 else
                        f"{ja} números do arquivo já entraram e estão no painel")
            raise SystemExit(
                "--somente: " + ", ".join(f"final {final(bloco[j])} ({MOTIVOS.get(mot, mot)})" for j, mot in sorted(barrados.items()))
                + (" ficou" if qtd == 1 else " ficaram") + f" de fora; {entraram}. O lote {lote} continua aberto e segura"
                " outras cargas até fechar ou ser desfeito. Confira o contrato "
                + ("desse número" if qtd == 1 else "desses números") + " antes de mexer: contrato que está valendo não"
                " se apaga (só um contrato de teste já excluído pode ser apagado por dentro do banco). Depois rode de novo"
                " com o mesmo arquivo (o lote continua de onde parou) ou peça para desfazer o lote (ag_imp_assin_desfazer).")

    # o banco só fecha o lote se o que ficou gravado bater com a planilha
    t, s = totais(no_lote)
    pedido = {"assinantes": t["pessoas"], "manual": t["manual"], "agenda_servico": t["agenda_servico"],
              "valor_mensal": str(s["valor_mensal"]), "pagas": t["paga"], "valor_pagas": str(s["valor_paga"]),
              "abertas": t["aberta"], "valor_abertas": str(s["valor_aberta"]),
              "recebimentos": t["recebimentos"], "valor_recebimentos": str(s["valor_recebimentos"])}
    r, _ = db.rpc("assin_fim", {"lote": lote, "esperado": pedido})
    if not r.get("ok"):
        if r.get("motivo") == "nao_bateu":
            raise SystemExit(f"o lote não bateu com a planilha (diferente: {', '.join(r.get('diferente') or [])}): "
                             f"gravado {r.get('resumo')}, esperado {pedido}. O lote {lote} continua aberto: confira e, "
                             "se for preciso, peça para desfazer (ag_imp_assin_desfazer).")
        raise SystemExit(f"[fim] recusado: {r.get('motivo')} (lote {lote})")
    res = r["resumo"]
    esperado = {"assinantes": t["pessoas"], "manual": t["manual"], "agenda_servico": t["agenda_servico"],
                "pagas": t["paga"], "abertas": t["aberta"], "recebimentos": t["recebimentos"],
                "valor_pagas": centavos(s["valor_paga"]), "valor_abertas": centavos(s["valor_aberta"]),
                "valor_recebimentos": centavos(s["valor_recebimentos"])}
    veio = {k: (centavos(res[k]) if k.startswith("valor") else int(res[k])) for k in esperado}
    if veio != esperado:
        raise SystemExit(f"o lote não bateu com a planilha: gravado {veio}, esperado {esperado}")
    print(f"conferido: {veio['assinantes']} assinantes no lote (manual {veio['manual']}, pelo Agenda Serviço "
          f"{veio['agenda_servico']}), {veio['pagas']} cobranças pagas ({br(s['valor_paga'])}), {veio['abertas']} em aberto "
          f"({br(s['valor_aberta'])}), {veio['recebimentos']} recebimentos ({br(s['valor_recebimentos'])}); "
          f"conferir valor: {res.get('conferir_valor')}; fichas de cliente novas: {res.get('clientes_novos')}")
    if pulados:
        print("de fora:", ", ".join(f"{k} {v}" for k, v in pulados.most_common()))
    if veio["assinantes"] == 0:
        print("atenção: nenhum assinante novo neste lote (todos já estavam no painel)")
    if "--fim" in sys.argv:
        r, _ = db.rpc("fim")
        print("chave apagada" if r.get("ok") else f"não consegui apagar a chave: {r.get('motivo')}")


def main():
    conferir_opcoes(sys.argv)
    if len(sys.argv) < 2 or arg("--posicao") is None or not ({"--conferir", "--enviar"} & set(sys.argv)):
        raise SystemExit(__doc__)
    try:
        posicao = dt.date.fromisoformat(arg("--posicao"))
    except ValueError:
        raise SystemExit("--posicao precisa ser AAAA-MM-DD")
    chaves = None
    if "--somente" in sys.argv:
        chaves = ler_somente(arg("--somente"))
    try:
        abas, sobras = ler(sys.argv[1])
    except Erro as e:
        raise SystemExit(f"não consegui ler a planilha: {e}")
    pessoas, prob = montar(abas, posicao)
    conferir(abas, sobras, pessoas, prob, posicao)
    if chaves is not None:
        pessoas = filtrar(pessoas, chaves)
        t, s = totais(pessoas)
        quais = ", ".join("final " + final(p) for p in pessoas)
        print(f"{'somente o número' if len(chaves) == 1 else f'somente os {len(chaves)} números'} do arquivo ({quais}): "
              f"cobrança manual {t['manual']}, pelo Agenda Serviço {t['agenda_servico']}, valor mensal somado "
              f"{br(s['valor_mensal'])}; cobranças pagas {t['paga']} ({br(s['valor_paga'])}), em aberto {t['aberta']} "
              f"({br(s['valor_aberta'])}), recebimentos {t['recebimentos']} ({br(s['valor_recebimentos'])})")
    if "--enviar" in sys.argv:
        if prob:
            raise SystemExit("há problemas na planilha: nada foi enviado")
        with open(sys.argv[1], "rb") as f:
            codigo = hashlib.sha256(f.read()).hexdigest()[:12]
        arquivo = f"Assinantes do Agenda Serviço (posição {posicao.strftime('%d/%m/%Y')}, arquivo {codigo})"
        if chaves is not None:
            cod = hashlib.sha256(",".join(sorted(chaves)).encode("utf-8")).hexdigest()[:8]
            arquivo += f" - complemento {cod}, {len(chaves)} número{'s' if len(chaves) > 1 else ''}"
        if len(arquivo) > 120:
            raise SystemExit("nome do lote longo demais")
        enviar(pessoas, posicao, arquivo, complemento=chaves is not None)


if __name__ == "__main__":
    main()
