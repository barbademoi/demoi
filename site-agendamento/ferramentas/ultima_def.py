import sys, re, glob, os
# uso: python3 -I ultima_def.py nome [nome...]  -> última definição de cada função nas migrações
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'db'))
arqs = sorted(glob.glob('0*.sql'))
for nome in sys.argv[1:]:
    achou = None
    for a in arqs:
        txt = open(a, encoding='utf-8').read()
        for m in re.finditer(r'create or replace function ' + re.escape(nome) + r'\(', txt):
            # acha a tag de abertura ($$ ou $x$) depois do cabeçalho e o fechamento correspondente
            t = re.compile(r'\$[a-z_]*\$').search(txt, m.end())
            if not t: continue
            tag = t.group(0)
            fim = txt.find(tag, t.end())
            fim = txt.find(';', fim) + 1
            achou = (a, txt[m.start():fim])
    if not achou:
        print(f'### {nome}: não achei'); continue
    print(f'### {nome} em {achou[0]}')
    print(achou[1]); print()
