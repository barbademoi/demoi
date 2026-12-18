"""Confere o que foi lido com a página 1 de cada mês.

uso: python3 -I conferir.py m09.json m10.json m11.json
"""
import collections
import json
import sys


def br(c):
    s = f"{abs(c) / 100:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    return ("-" if c < 0 else "") + "R$ " + s


for arq in sys.argv[1:]:
    d = json.load(open(arq, encoding="utf-8"))
    print("=" * 100)
    print("PERÍODO", d["periodo"])
    res = d["resumo"]
    sv = collections.defaultdict(int)
    pr = collections.defaultdict(int)
    nsv = collections.Counter()
    nas = collections.Counter()
    for s in d["servicos"]:
        sv[s["prof"]] += s["valor"] or 0
        nsv[s["prof"]] += 1
        if s["assinatura"]:
            nas[s["prof"]] += 1
    for p in d["produtos"]:
        pr[p["prof"]] += p["valor"] or 0
    profs = [p for p in res if p != "Total"]
    lidos = set(sv) | set(pr)
    print("profissionais no resumo:", profs)
    print("profissionais lidos     :", sorted(lidos, key=str))
    print(f"{'prof':14} {'serv lido':>12} {'serv pág1':>12} {'ok':>3} | {'prod lido':>11} {'prod pág1':>11} {'ok':>3} | linhas  clube  assin(pág1)")
    tsv = tpr = 0
    for p in profs:
        r = res[p]
        a = sv.get(p, 0)
        b = r.get("Serviços", 0)
        c = pr.get(p, 0)
        e = r.get("Produtos", 0)
        tsv += a
        tpr += c
        print(f"{p:14} {br(a):>12} {br(b):>12} {'ok' if a == b else 'X':>3} | {br(c):>11} {br(e):>11} {'ok' if c == e else 'X':>3} | {nsv[p]:6} {nas[p]:6}  {br(r.get('Assinaturas', 0))}")
    T = res.get("Total", {})
    print(f"{'TOTAL':14} {br(tsv):>12} {br(T.get('Serviços', 0)):>12} {'ok' if tsv == T.get('Serviços') else 'X':>3} | {br(tpr):>11} {br(T.get('Produtos', 0)):>11} {'ok' if tpr == T.get('Produtos') else 'X':>3}")
    # formas de pagamento (só serviços têm forma)
    fs = collections.defaultdict(int)
    fn = collections.Counter()
    for s in d["servicos"]:
        fs[s["forma"]] += s["valor"] or 0
        fn[s["forma"]] += 1
    print("formas lidas nos serviços (valor, linhas):")
    for f, v in sorted(fs.items(), key=lambda x: -x[1]):
        pag1 = d["formas"].get(f, {}).get("bruto")
        print(f"   {f!r:22} {br(v):>13} {fn[f]:5}   pág1: {br(pag1) if pag1 is not None else '-'}")
    tot_formas = sum(x["bruto"] for x in d["formas"].values())
    print("   soma das formas na pág1:", br(tot_formas), "| serviços+produtos:", br(T.get("Serviços", 0) + T.get("Produtos", 0)))
    # outras conferências
    print("valores 'assinatura' com forma diferente de '-':",
          sum(1 for s in d["servicos"] if s["assinatura"] and s["forma"] not in ("-", "")))
    print("serviços com valor 0 (não assinatura):", sum(1 for s in d["servicos"] if not s["assinatura"] and s["valor"] == 0))
    print("clientes vazios: serviços", sum(1 for s in d["servicos"] if not s["cliente"]),
          "produtos", sum(1 for p in d["produtos"] if not p["cliente"]))
    print("datas fora do período:",
          sum(1 for s in d["servicos"] if not (d["periodo"]["inicio"] <= s["data"] <= d["periodo"]["fim"])) +
          sum(1 for p in d["produtos"] if not (d["periodo"]["inicio"] <= p["data"] <= d["periodo"]["fim"])))
