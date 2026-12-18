"""Grava no banco um mês lido por ler.py, pela internet, com uma chave de uso único.

uso:
  python3 -I enviar.py mes.json --url https://<projeto>.supabase.co --chave-publica <chave pública do site> \
      --chave arquivo_da_chave [--substituir] [--parte 350] [--fim]

Antes de rodar, quem cuida do banco cria a chave (64 letras e números, num arquivo só seu) e grava
no banco só o sha256 dela:  select ag_imp_chave_nova('<barbearia>', '<sha256 da chave>', 30);
O programa nunca mostra a chave. Ele manda o mês (ag_imp_carga 'mes'), depois as linhas em partes
('linhas'), confere as contagens e as somas devolvidas pelo banco e, com --fim, apaga a chave.
Se der erro, ele para na hora e diz em que parte parou; rode de novo com --substituir.
"""
import json
import os
import ssl
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import montar_carga as mc  # noqa: E402


def arg(nome, padrao=None):
    if nome in sys.argv:
        return sys.argv[sys.argv.index(nome) + 1]
    return padrao


def centavos(txt):
    """'123.45' ou 123.45 -> 12345"""
    s = str(txt)
    neg = s.startswith("-")
    s = s.lstrip("-")
    inteiro, _, frac = s.partition(".")
    v = int(inteiro or 0) * 100 + int((frac + "00")[:2])
    return -v if neg else v


class Banco:
    def __init__(self, url, chave_publica, chave):
        self.url = url.rstrip("/") + "/rest/v1/rpc/ag_imp_carga"
        self.hdr = {"apikey": chave_publica, "Authorization": "Bearer " + chave_publica,
                    "Content-Type": "application/json"}
        self.chave = chave
        self.ctx = None
        if self.url.startswith("https://"):
            cafile = os.environ.get("SSL_CERT_FILE")
            self.ctx = ssl.create_default_context(cafile=cafile) if cafile else ssl.create_default_context()

    def rpc(self, acao, dados=None):
        corpo = json.dumps({"p_barbearia": mc.B, "p_chave": self.chave, "p_acao": acao, "d": dados or {}},
                           ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(self.url, data=corpo, headers=self.hdr, method="POST")
        t0 = time.time()
        try:
            with urllib.request.urlopen(req, timeout=90, context=self.ctx) as resp:
                txt = resp.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")[:300]
            raise SystemExit(f"[{acao}] o banco respondeu {e.code}: {msg}")
        return json.loads(txt), time.time() - t0


def main():
    if len(sys.argv) < 2 or arg("--url") is None or arg("--chave-publica") is None or arg("--chave") is None:
        raise SystemExit(__doc__)
    d = json.load(open(sys.argv[1], encoding="utf-8"))
    with open(arg("--chave"), encoding="utf-8") as f:
        chave = f.read().strip()
    if len(chave) < 32:
        raise SystemExit("a chave do arquivo é curta demais")
    parte = int(arg("--parte", "350"))
    db = Banco(arg("--url"), arg("--chave-publica"), chave)

    cab = mc.cabecalho(d, "--substituir" in sys.argv)
    r, seg = db.rpc("mes", cab)
    if not r.get("ok"):
        raise SystemExit(f"[mes {cab['mes']}] recusado: {r.get('motivo')}")
    mes_id = r["mes_id"]
    print(f"mês {cab['mes']} criado ({r.get('profissionais')} profissionais na página 1, "
          f"sem cadastro: {len(r.get('sem_cadastro') or [])}) em {seg:.1f}s")
    if r.get("estava_na_agenda"):
        print(f"  atenção: este mês estava na agenda; as comandas dele saíram de lá. "
              f"Depois da carga, use \"Levar de novo\" no painel (Histórico do Agenda Serviço).")

    serv, prod = mc.linhas(d)
    tot = {"servicos": 0, "produtos": 0, "valor_servicos": 0, "valor_produtos": 0}
    partes = 0
    for i in range(0, max(len(serv), 1), parte):
        partes += 1
        corpo = {"mes_id": mes_id, "servicos": serv[i:i + parte], "produtos": prod if i == 0 else []}
        r, seg = db.rpc("linhas", corpo)
        if not r.get("ok"):
            raise SystemExit(f"[linhas, parte {partes}] recusado: {r.get('motivo')} "
                             f"(rode de novo com --substituir)")
        tot["servicos"] += int(r["servicos"])
        tot["produtos"] += int(r["produtos"])
        tot["valor_servicos"] += centavos(r["valor_servicos"])
        tot["valor_produtos"] += centavos(r["valor_produtos"])
        print(f"  parte {partes}: {r['servicos']} serviços, {r['produtos']} produtos em {seg:.1f}s")

    conf = mc.conferencia(d, partes)
    esperado = {"servicos": conf["servicos_linhas"], "produtos": conf["produtos_linhas"],
                "valor_servicos": centavos(conf["soma_servicos_linhas"]),
                "valor_produtos": centavos(conf["soma_produtos_linhas"])}
    if tot != esperado:
        raise SystemExit(f"as contagens não bateram: gravado {tot}, esperado {esperado}")
    print(f"conferido: {tot['servicos']} serviços (R$ {mc.r(tot['valor_servicos'])}) e "
          f"{tot['produtos']} produtos (R$ {mc.r(tot['valor_produtos'])}) em {partes} partes")

    if "--fim" in sys.argv:
        r, _ = db.rpc("fim")
        print("chave apagada" if r.get("ok") else f"não consegui apagar a chave: {r.get('motivo')}")


if __name__ == "__main__":
    main()
