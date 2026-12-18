"""Lê o "Relatório de faturamento total" do Agenda Serviço (PDF do dompdf).

uso: python3 -I ler.py arquivo.pdf saida.json

Gera um JSON com:
  periodo: {inicio, fim}
  resumo:  tabela da página 1 por profissional (servicos, produtos, assinaturas,
           bruto, comissoes, liquido) e por forma de pagamento
  servicos: [{prof, data, hora, valor, assinatura, servico, cliente, forma, pagina}]
  produtos: [{prof, data, qtd, valor, produto, cliente, pagina}]
  avisos:   linhas que não entendi
"""
import json
import re
import sys

import pdfplumber

RE_DATA = re.compile(r"^\d{2}/\d{2}$")
RE_HORA = re.compile(r"^\d{2}:\d{2}$")
RE_QTD = re.compile(r"^\d+$")
RE_VALOR = re.compile(r"^R\$\s*-?[\d.]+,\d{2}$")
RE_PERIODO = re.compile(r"Período:\s*(\d{2})-(\d{2})-(\d{4})\s*a\s*(\d{2})-(\d{2})-(\d{4})")


def limpa(x):
    if x is None:
        return ""
    return re.sub(r"\s+", " ", str(x)).strip()


def reais(txt):
    """'R$ 1.234,56' -> centavos (int)."""
    t = limpa(txt).replace("R$", "").strip()
    neg = t.startswith("-")
    t = t.lstrip("-").strip().replace(".", "").replace(",", ".")
    v = round(float(t) * 100)
    return -v if neg else v


def ler(caminho):
    out = {"periodo": None, "resumo": {}, "formas": {}, "servicos": [], "produtos": [], "avisos": []}
    prof = None
    secao = None
    with pdfplumber.open(caminho) as pdf:
        # ---------- página 1: período e resumo ----------
        p1 = pdf.pages[0]
        texto1 = p1.extract_text() or ""
        m = RE_PERIODO.search(texto1)
        if not m:
            raise SystemExit("não achei o período na página 1")
        d1, m1, a1, d2, m2, a2 = m.groups()
        out["periodo"] = {"inicio": f"{a1}-{m1}-{d1}", "fim": f"{a2}-{m2}-{d2}"}
        ano = int(a1)
        tabs = p1.extract_tables()
        for t in tabs:
            cab = [limpa(c) for c in t[0]]
            if cab and cab[0] == "Profissional":
                profs = cab[1:]
                for linha in t[1:]:
                    nome = limpa(linha[0])
                    for i, pnome in enumerate(profs):
                        out["resumo"].setdefault(pnome, {})[nome] = reais(linha[i + 1])
            elif cab and cab[0] == "Forma":
                for linha in t[1:]:
                    f = limpa(linha[0])
                    out["formas"][f] = {
                        "bruto": reais(linha[1]),
                        "taxa": limpa(linha[2]),
                        "liquido": reais(linha[3]),
                    }
        # ---------- páginas de detalhe ----------
        conhecidos = set(out["resumo"]) - {"Total"}
        nome_do_fim = None  # nome que ficou sozinho no pé da página anterior
        for np_, pg in enumerate(pdf.pages[1:], start=2):
            topo = 0
            tabelas = pg.find_tables()
            for tab in tabelas:
                t = tab.extract()
                # nome do profissional escrito fora da tabela, logo acima dela
                acima = ""
                if tab.bbox[1] > topo:
                    acima = pg.crop((0, topo, pg.width, tab.bbox[1])).extract_text() or ""
                topo = tab.bbox[3]
                linhas_acima = [limpa(x) for x in acima.splitlines() if limpa(x)]
                primeira = limpa(t[0][0]) if t and t[0] else ""
                if primeira == "Serviços":
                    cand = [x for x in linhas_acima if x in conhecidos]
                    if cand:
                        prof = cand[-1]
                    elif nome_do_fim:
                        prof = nome_do_fim
                    else:
                        out["avisos"].append({"pagina": np_, "tipo": "bloco_sem_nome", "acima": linhas_acima[-3:]})
                for linha in t:
                    cel = [limpa(c) for c in linha]
                    cheias = [c for c in cel if c]
                    if not cheias:
                        continue
                    c0 = cel[0]
                    if c0.startswith("Notice"):
                        resto = [c for c in cel[1:] if c]
                        if resto:
                            out["avisos"].append({"pagina": np_, "tipo": "notice_com_dados", "linha": cel})
                        continue
                    if len(cheias) == 1 and c0:
                        if c0 == "Serviços":
                            secao = "servicos"
                        elif c0 == "Produtos":
                            secao = "produtos"
                        else:
                            if c0 not in conhecidos:
                                out["avisos"].append({"pagina": np_, "tipo": "nome_desconhecido", "nome": c0})
                            prof = c0
                        continue
                    if c0 == "Data":
                        secao = "servicos" if len(cel) > 1 and cel[1] == "Hora" else "produtos"
                        continue
                    if RE_DATA.match(c0):
                        dd, mm = c0.split("/")
                        data = f"{ano}-{mm}-{dd}"
                        if len(cel) >= 2 and RE_HORA.match(cel[1]):
                            # serviço: data, hora, valor, serviço, cliente, forma
                            v = cel[2] if len(cel) > 2 else ""
                            reg = {
                                "prof": prof, "data": data, "hora": cel[1],
                                "valor_txt": v,
                                "servico": cel[3] if len(cel) > 3 else "",
                                "cliente": cel[4] if len(cel) > 4 else "",
                                "forma": cel[5] if len(cel) > 5 else "",
                                "pagina": np_,
                            }
                            if v.lower() == "assinatura":
                                reg["assinatura"] = True
                                reg["valor"] = 0
                            elif RE_VALOR.match(v):
                                reg["assinatura"] = False
                                reg["valor"] = reais(v)
                            else:
                                reg["assinatura"] = False
                                reg["valor"] = None
                                out["avisos"].append({"pagina": np_, "tipo": "valor_estranho", "linha": cel})
                            if secao != "servicos":
                                out["avisos"].append({"pagina": np_, "tipo": "servico_fora_da_secao", "linha": cel})
                            out["servicos"].append(reg)
                        elif len(cel) >= 2 and RE_QTD.match(cel[1]):
                            v = cel[2] if len(cel) > 2 else ""
                            reg = {
                                "prof": prof, "data": data, "qtd": int(cel[1]),
                                "valor_txt": v,
                                "produto": cel[3] if len(cel) > 3 else "",
                                "cliente": cel[4] if len(cel) > 4 else "",
                                "pagina": np_,
                            }
                            reg["valor"] = reais(v) if RE_VALOR.match(v) else None
                            if reg["valor"] is None:
                                out["avisos"].append({"pagina": np_, "tipo": "valor_estranho", "linha": cel})
                            if secao != "produtos":
                                out["avisos"].append({"pagina": np_, "tipo": "produto_fora_da_secao", "linha": cel})
                            out["produtos"].append(reg)
                        else:
                            out["avisos"].append({"pagina": np_, "tipo": "linha_com_data_estranha", "linha": cel})
                        continue
                    out["avisos"].append({"pagina": np_, "tipo": "linha_desconhecida", "linha": cel})
                nome_do_fim = None
            if tabelas:
                pe = pg.crop((0, tabelas[-1].bbox[3], pg.width, pg.height)).extract_text() or ""
                soltos = [limpa(x) for x in pe.splitlines() if limpa(x) in conhecidos]
                nome_do_fim = soltos[-1] if soltos else None
    return out


if __name__ == "__main__":
    dados = ler(sys.argv[1])
    with open(sys.argv[2], "w", encoding="utf-8") as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
    print("periodo", dados["periodo"], "servicos", len(dados["servicos"]),
          "produtos", len(dados["produtos"]), "avisos", len(dados["avisos"]))
