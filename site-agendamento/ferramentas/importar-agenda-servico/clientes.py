"""Lê a lista de clientes exportada pelo Agenda Serviço (arquivo .csv) e grava em Clientes do painel.

uso:
  python3 -I clientes.py clientes.csv --posicao AAAA-MM-DD --conferir
      só lê e confere: mostra contagens (nunca nomes ou telefones)
  python3 -I clientes.py clientes.csv --posicao AAAA-MM-DD --enviar --url https://<projeto>.supabase.co \\
      --chave-publica <chave pública do site> --chave arquivo_da_chave [--parte 250] [--fim]

--posicao é o dia em que a lista foi exportada. "Último agendamento" depois desse dia é horário marcado
para a frente, não visita: a data não entra (o cliente entra do mesmo jeito).
A chave de uso único é a mesma das outras cargas (ver enviar.py): quem cuida do banco cria a chave num
arquivo só seu e grava no banco só o sha256 dela. O programa nunca mostra a chave.

O que entra de cada linha: nome, telefone, nascimento, data do último agendamento (se já passou) e o
serviço desse agendamento. CPF, CNPJ, observação e valor do arquivo não são lidos para o banco.
Uma pessoa = DDD + 8 últimos números do telefone. Linhas repetidas da mesma pessoa viram uma só (fica a
do agendamento mais recente). Ficam de fora os telefones que não servem:
  curto ...... não tem 10 nem 11 números
  ddd ........ o DDD não existe
  cortado .... número digitado com +55 na frente, que o Agenda Serviço cortou no fim (55 + DDD + 9...)
Quem já está em Clientes não tem o nome nem o telefone trocados: só recebe o que estava vazio.
Se uma parte der erro, ela volta atrás inteira e o programa para; rode de novo com o mesmo arquivo
(o que a tentativa anterior já tinha criado passa para o lote novo).
As opções vão sempre separadas do valor ("--posicao 2026-12-26", nunca "--posicao=2026-12-26").
"""
import collections
import csv
import datetime as dt
import hashlib
import io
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

B = "60cd4fbd-dc1b-45ba-97d1-052cb6c191c7"
COLUNAS = ["nome", "telefone", "nascimento", "ultimo agendamento", "nome do servico"]
DDDS = set("11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 "
           "61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split())
OPCOES_COM_VALOR = {"--posicao", "--url", "--chave-publica", "--chave", "--parte"}
OPCOES_SEM_VALOR = {"--conferir", "--enviar", "--fim"}


def conferir_opcoes(argv):
    i = 2
    while i < len(argv):
        a = argv[i]
        if a in OPCOES_COM_VALOR:
            if i + 1 >= len(argv) or argv[i + 1].startswith("--"):
                raise SystemExit(f"{a} precisa de um valor")
            i += 2
        elif a in OPCOES_SEM_VALOR:
            i += 1
        else:
            raise SystemExit(f"opção desconhecida: {a.split('=')[0]}")


def arg(nome, padrao=None):
    if nome in sys.argv:
        return sys.argv[sys.argv.index(nome) + 1]
    return padrao


def sem_acento(s):
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


def data(v, minimo, maximo):
    """'DD/MM/AAAA' -> date, ou None quando está vazia, é inválida ou fica fora do intervalo."""
    m = re.fullmatch(r"\s*(\d{2})/(\d{2})/(\d{4})\s*", v or "")
    if not m:
        return None
    try:
        d = dt.date(int(m.group(3)), int(m.group(2)), int(m.group(1)))
    except ValueError:
        return None
    return d if minimo <= d <= maximo else None


def telefone(v):
    """Devolve (digitos, None) quando serve, ou (None, motivo) quando fica de fora."""
    d = re.sub(r"\D", "", v or "")
    if len(d) in (12, 13) and d.startswith("55"):
        d = d[2:]
    if len(d) not in (10, 11):
        return None, "curto"
    if d[:2] not in DDDS:
        return None, "ddd"
    if len(d) == 11 and d.startswith("55") and d[2:4] in DDDS and d[2] != "9" and d[4] == "9":
        return None, "cortado"
    return d, None


def ler(caminho):
    with open(caminho, "rb") as f:
        bruto = f.read()
    try:
        txt = bruto.decode("utf-8-sig")
    except UnicodeDecodeError:
        txt = bruto.decode("latin-1")
    primeira = txt.split("\n", 1)[0]
    sep = max([",", ";", "\t"], key=primeira.count)
    linhas = list(csv.reader(io.StringIO(txt), delimiter=sep))
    if not linhas:
        raise SystemExit("o arquivo está vazio")
    cab = [sem_acento(c.strip().lower()) for c in linhas[0]]
    falta = [c for c in COLUNAS if c not in cab]
    if falta:
        raise SystemExit("o arquivo não tem a(s) coluna(s): " + ", ".join(falta))
    pos = {c: cab.index(c) for c in COLUNAS}
    dados = [r for r in linhas[1:] if any(c.strip() for c in r)]
    curtas = sum(1 for r in dados if len(r) < len(cab))
    if curtas:
        raise SystemExit(f"{curtas} linha(s) com colunas a menos que o cabeçalho: confira o arquivo")
    return [{c: r[pos[c]] for c in COLUNAS} for r in dados], bruto


def montar(linhas, posicao):
    """Uma pessoa por telefone. Devolve (clientes, contagens)."""
    cont = collections.Counter(linhas=len(linhas))
    por_chave = {}
    for r in linhas:
        d, motivo = telefone(r["telefone"])
        if motivo:
            cont["fora_" + motivo] += 1
            continue
        nome = re.sub(r"\s+", " ", r["nome"]).strip()[:80]
        nasc = data(r["nascimento"], dt.date(1900, 1, 1), posicao)
        bruta = r["ultimo agendamento"].strip()
        ult = data(bruta, dt.date(2000, 1, 1), posicao)
        if bruta and ult is None:
            cont["data_futura" if data(bruta, posicao, dt.date(2100, 1, 1)) else "data_invalida"] += 1
        srv = re.sub(r"\s+", " ", r["nome do servico"]).strip().lstrip("-").strip()[:80] if ult else ""
        chave = d[:2] + d[-8:]
        novo = {"nome": nome, "telefone": d, "nascimento": nasc, "ultimo": ult, "servico": srv}
        velho = por_chave.get(chave)
        if velho is None:
            por_chave[chave] = novo
            continue
        cont["repetidas"] += 1
        # fica a linha do agendamento mais recente; o que faltar nela vem da outra
        melhor, outra = (novo, velho) if (novo["ultimo"] or dt.date.min) > (velho["ultimo"] or dt.date.min) else (velho, novo)
        for campo in ("nome", "nascimento"):
            if not melhor[campo] and outra[campo]:
                melhor[campo] = outra[campo]
        por_chave[chave] = melhor
    clientes = []
    for c in por_chave.values():
        clientes.append({"nome": c["nome"], "telefone": c["telefone"],
                         "nascimento": c["nascimento"].isoformat() if c["nascimento"] else None,
                         "ultimo": c["ultimo"].isoformat() if c["ultimo"] else None,
                         "servico": c["servico"] or None})
    cont["pessoas"] = len(clientes)
    cont["sem_nome"] = sum(1 for c in clientes if not c["nome"])
    cont["com_nascimento"] = sum(1 for c in clientes if c["nascimento"])
    cont["com_ultimo"] = sum(1 for c in clientes if c["ultimo"])
    return clientes, cont


def conferir(cont, posicao):
    fora = cont["fora_curto"] + cont["fora_ddd"] + cont["fora_cortado"]
    print(f"lista de clientes (posição {posicao.strftime('%d/%m/%Y')}): {cont['linhas']} linhas")
    print(f"  telefone que não serve: {fora} (curto {cont['fora_curto']}, DDD que não existe {cont['fora_ddd']}, "
          f"cortado por causa do +55 {cont['fora_cortado']})")
    print(f"  linhas repetidas da mesma pessoa: {cont['repetidas']}")
    print(f"  pessoas para mandar: {cont['pessoas']} (sem nome {cont['sem_nome']}, com nascimento {cont['com_nascimento']}, "
          f"com data do último agendamento {cont['com_ultimo']})")
    print(f"  último agendamento que não entra como visita: marcado para a frente {cont['data_futura']}, "
          f"data inválida {cont['data_invalida']}")
    if cont["linhas"] != fora + cont["repetidas"] + cont["pessoas"]:
        raise SystemExit("a conta das linhas não fecha: nada foi enviado")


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


def enviar(clientes, arquivo):
    if arg("--url") is None or arg("--chave-publica") is None or arg("--chave") is None:
        raise SystemExit(__doc__)
    with open(arg("--chave"), encoding="utf-8") as f:
        chave_uso = f.read().strip()
    if len(chave_uso) < 32:
        raise SystemExit("a chave do arquivo é curta demais")
    parte = int(arg("--parte", "250"))
    if not 1 <= parte <= 300:
        raise SystemExit("--parte vai de 1 a 300")
    u = urllib.parse.urlsplit(arg("--url"))
    if not (u.scheme == "https" or (u.scheme == "http" and u.hostname in ("localhost", "127.0.0.1"))):
        raise SystemExit("--url precisa começar com https:// (http:// só para teste no próprio computador)")
    db = Banco(arg("--url"), arg("--chave-publica"), chave_uso)

    r, _ = db.rpc("cli_lote", {"arquivo": arquivo})
    if not r.get("ok"):
        raise SystemExit(f"[lote] recusado: {r.get('motivo')} (nada foi gravado)")
    lote = r["lote"]
    soma = collections.Counter()
    for n, i in enumerate(range(0, len(clientes), parte), start=1):
        bloco = clientes[i:i + parte]
        r, seg = db.rpc("cli_parte", {"lote": lote, "clientes": bloco})
        if not r.get("ok"):
            raise SystemExit(f"[parte {n}] recusada: {r.get('motivo')} (nada desta parte ficou gravado; as partes "
                             f"anteriores ficaram no lote {lote}; rode de novo com o mesmo arquivo)")
        for k in ("novos", "existentes", "ignorados"):
            soma[k] += int(r.get(k) or 0)
        if int(r.get("novos") or 0) + int(r.get("existentes") or 0) + int(r.get("ignorados") or 0) != len(bloco):
            raise SystemExit(f"[parte {n}] a conta não fechou (lote {lote}): confira antes de continuar")
        print(f"  parte {n}: {len(bloco)} pessoas em {seg:.1f}s")
    r, _ = db.rpc("cli_fim", {"lote": lote})
    if not r.get("ok"):
        raise SystemExit(f"[fim] recusado: {r.get('motivo')} (lote {lote})")
    veio = {k: int(r.get(k) or 0) for k in ("linhas", "novos", "existentes", "ignorados")}
    esperado = {"linhas": len(clientes), "novos": soma["novos"], "existentes": soma["existentes"],
                "ignorados": soma["ignorados"]}
    if veio != esperado:
        raise SystemExit(f"o lote {lote} não bateu: gravado {veio}, esperado {esperado}")
    print(f"conferido (lote {lote}): {veio['linhas']} pessoas mandadas; {veio['novos']} clientes novos, "
          f"{veio['existentes']} já estavam em Clientes, {veio['ignorados']} de fora; "
          f"agora são {int(r.get('total_clientes') or 0)} clientes no painel")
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
    linhas, bruto = ler(sys.argv[1])
    clientes, cont = montar(linhas, posicao)
    conferir(cont, posicao)
    if "--enviar" in sys.argv:
        if not clientes:
            raise SystemExit("nenhuma pessoa para mandar")
        codigo = hashlib.sha256(bruto).hexdigest()[:12]
        enviar(clientes, f"Clientes do Agenda Serviço (posição {posicao.strftime('%d/%m/%Y')}, arquivo {codigo})")


if __name__ == "__main__":
    main()
