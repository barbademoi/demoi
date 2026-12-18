"""Monta a carga de um mês (JSON lido por ler.py) em chamadas SQL.

uso: python3 -I montar_carga.py mes.json pasta_saida [--substituir] [--parte N]

Gera na pasta:
  01_mes.sql            select ag_imp_mes_criar(...)  (devolve mes_id)
  02_linhas_K.sql       select ag_imp_linhas(...)      (usa :'mes_id' do psql ou o texto MES_ID)
  conferencia.json      o que tem que bater depois de gravar
Os valores vão em reais com 2 casas (texto), sem arredondar de novo.
"""
import json
import os
import sys

B = "60cd4fbd-dc1b-45ba-97d1-052cb6c191c7"


def eh_clube(s):
    """Linha do clube: valor "assinatura" ou serviço com CLUBE no nome que saiu por R$ 0,00."""
    if s["assinatura"]:
        return True
    return (s["valor"] or 0) == 0 and "CLUBE" in (s["servico"] or "").upper()


def r(c):
    """centavos (int) -> '123.45'"""
    neg = c < 0
    c = abs(c)
    s = f"{c // 100}.{c % 100:02d}"
    return "-" + s if neg else s


def taxa(t):
    t = t.strip().replace("%", "").replace(".", "").replace(",", ".")
    return t or "0"


def lit(obj):
    """jsonb literal seguro para SQL (dólar com etiqueta que não aparece no texto)."""
    txt = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    tag = "$imp$"
    assert tag not in txt
    return f"{tag}{txt}{tag}::jsonb"


def cabecalho(d, substituir=False):
    """O mês (página 1) no formato de ag_imp_mes_criar."""
    resumo = []
    for prof, linha in d["resumo"].items():
        if prof == "Total":
            continue
        resumo.append({
            "profissional": prof,
            "servicos": r(linha.get("Serviços", 0)),
            "produtos": r(linha.get("Produtos", 0)),
            "assinaturas": r(linha.get("Assinaturas", 0)),
            "bruto": r(linha.get("Rendimento total bruto", 0)),
            "comissoes": r(linha.get("Total em comissões", 0)),
            "liquido": r(linha.get("Rendimento total liquido", 0)),
        })
    formas = [{"forma": f, "bruto": r(v["bruto"]), "taxa_pct": taxa(v["taxa"]), "liquido": r(v["liquido"])}
              for f, v in d["formas"].items()]
    cab = {
        "mes": d["periodo"]["inicio"][:7] + "-01",
        "inicio": d["periodo"]["inicio"],
        "fim": d["periodo"]["fim"],
        "arquivo": "Relatório de faturamento total (Agenda Serviço)",
        "substituir": substituir,
        "resumo": resumo,
        "total": {
            "servicos": r(d["resumo"]["Total"].get("Serviços", 0)),
            "produtos": r(d["resumo"]["Total"].get("Produtos", 0)),
            "assinaturas": r(d["resumo"]["Total"].get("Assinaturas", 0)),
            "bruto": r(d["resumo"]["Total"].get("Rendimento total bruto", 0)),
            "comissoes": r(d["resumo"]["Total"].get("Total em comissões", 0)),
            "liquido": r(d["resumo"]["Total"].get("Rendimento total liquido", 0)),
        },
        "formas": formas,
    }
    return cab


def linhas(d):
    """As linhas de serviços e de produtos no formato de ag_imp_linhas."""
    serv = [{
        "data": s["data"], "hora": s["hora"], "profissional": s["prof"], "servico": s["servico"],
        "valor": r(s["valor"] or 0), "clube": eh_clube(s), "forma": s["forma"], "cliente": s["cliente"],
    } for s in d["servicos"]]
    prod = [{
        "data": p["data"], "profissional": p["prof"], "produto": p["produto"], "qtd": p["qtd"],
        "valor": r(p["valor"] or 0), "cliente": p["cliente"],
    } for p in d["produtos"]]
    return serv, prod


def conferencia(d, partes):
    """O que tem que bater depois de gravar."""
    return {
        "mes": d["periodo"]["inicio"][:7] + "-01",
        "servicos_linhas": len(d["servicos"]), "produtos_linhas": len(d["produtos"]),
        "soma_servicos_linhas": r(sum(s["valor"] or 0 for s in d["servicos"])),
        "soma_produtos_linhas": r(sum(p["valor"] or 0 for p in d["produtos"])),
        "pag1": {k2: r(v) for k2, v in d["resumo"]["Total"].items()},
        "formas_bruto": r(sum(v["bruto"] for v in d["formas"].values())),
        "partes": partes,
    }


def main():
    arq, saida = sys.argv[1], sys.argv[2]
    substituir = "--substituir" in sys.argv
    parte = 700
    if "--parte" in sys.argv:
        parte = int(sys.argv[sys.argv.index("--parte") + 1])
    d = json.load(open(arq, encoding="utf-8"))
    os.makedirs(saida, exist_ok=True)
    cab = cabecalho(d, substituir)
    with open(os.path.join(saida, "01_mes.sql"), "w", encoding="utf-8") as f:
        f.write(f"select ag_imp_mes_criar('{B}'::uuid, {lit(cab)}) as r;\n")
    serv, prod = linhas(d)
    k = 0
    for i in range(0, max(len(serv), 1), parte):
        k += 1
        corpo = {"mes_id": "MES_ID", "servicos": serv[i:i + parte], "produtos": prod if i == 0 else []}
        with open(os.path.join(saida, f"02_linhas_{k:02d}.sql"), "w", encoding="utf-8") as f:
            f.write(f"select ag_imp_linhas('{B}'::uuid, {lit(corpo)}) as r;\n")
    conf = conferencia(d, k)
    with open(os.path.join(saida, "conferencia.json"), "w", encoding="utf-8") as f:
        json.dump(conf, f, ensure_ascii=False, indent=1)
    print(json.dumps(conf, ensure_ascii=False))


if __name__ == "__main__":
    main()
