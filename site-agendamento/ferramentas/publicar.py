"""Envia uma pasta para um projeto da Vercel e confere o que ficou no ar. Chamado por publicar.sh."""
import hashlib
import json
import os
import subprocess
import sys
import time

PROJ, PASTA, ENDERECO, SO_CONFERIR = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4] == '1'
API = 'https://api.vercel.com'


def api(caminho, metodo='GET', corpo=None, arquivo=None, extra=()):
    cmd = ['curl', '-sS', '-m', '60', '-X', metodo, '-H', 'Authorization: Bearer dummy', *extra, '-w', '\n%{http_code}']
    if corpo is not None:
        cmd += ['-H', 'Content-Type: application/json', '--data-binary', '@-']
    if arquivo:
        cmd += ['-H', 'Content-Type: application/octet-stream', '--data-binary', '@' + arquivo]
    r = subprocess.run(cmd + [API + caminho], input=json.dumps(corpo) if corpo is not None else None, capture_output=True, text=True)
    txt, _, cod = r.stdout.rpartition('\n')
    try:
        return int(cod or 0), json.loads(txt or 'null')
    except ValueError:
        return int(cod or 0), None


def dono_do_projeto():
    for t in (api('/v2/teams')[1] or {}).get('teams', []):
        cod, p = api(f"/v9/projects/{PROJ}?teamId={t['id']}")
        if cod == 200 and p.get('id'):
            return t['id'], p
    sys.exit(f'não achei o projeto {PROJ} na Vercel')


def locais():
    out = {}
    for raiz, _, fs in os.walk(PASTA):
        for f in fs:
            if not f.startswith('.'):
                p = os.path.join(raiz, f)
                with open(p, 'rb') as h:
                    b = h.read()
                out[os.path.relpath(p, PASTA)] = (hashlib.sha1(b).hexdigest(), len(b), p)
    if 'index.html' not in out:
        sys.exit('a pasta não tem index.html')
    return out


def no_ar(dep, time_id):
    out = {}

    def anda(nos, pre=''):
        for n in nos or []:
            nome = f"{pre}/{n['name']}" if pre else n['name']
            if n.get('type') == 'directory':
                anda(n.get('children'), nome)
            elif n.get('type') == 'file':
                out[nome[4:] if nome.startswith('src/') else nome] = n.get('uid')
    anda(api(f'/v6/deployments/{dep}/files?teamId={time_id}')[1])
    return out


TIME, projeto = dono_do_projeto()
meus = locais()
if SO_CONFERIR:
    dep = ((projeto.get('targets') or {}).get('production') or {}).get('id')
else:
    for nome, (sha, _, p) in sorted(meus.items()):
        for i in range(4):
            cod, _r = api(f'/v2/files?teamId={TIME}', 'POST', arquivo=p, extra=('-H', 'x-vercel-digest: ' + sha))
            if cod == 200:
                break
            time.sleep(2 * (i + 1))
        else:
            sys.exit(f'falhou o envio de {nome} (HTTP {cod}); nada foi publicado')
    cod, d = api(f'/v13/deployments?teamId={TIME}&forceNew=1', 'POST', {
        'name': PROJ, 'target': 'production', 'projectSettings': {'framework': None},
        'files': [{'file': n, 'sha': s, 'size': t} for n, (s, t, _) in sorted(meus.items())]})
    dep = (d or {}).get('id')
    if not dep:
        sys.exit(f"a Vercel recusou a publicação (HTTP {cod}): {((d or {}).get('error') or {}).get('message')}")
    print('enviado:', dep)

estado, fim = '', time.time() + 240
while time.time() < fim:
    estado = (api(f'/v13/deployments/{dep}?teamId={TIME}')[1] or {}).get('readyState', '')
    if estado in ('READY', 'ERROR', 'CANCELED'):
        break
    time.sleep(5)
ar = no_ar(dep, TIME)
dif = sorted(set(ar) ^ set(meus)) + [n for n in meus if n in ar and ar[n] != meus[n][0]]
alvo = (api(f'/v4/aliases/{ENDERECO}?teamId={TIME}')[1] or {}).get('deploymentId')
print(f'estado: {estado} | arquivos: {len(meus)} aqui, {len(ar)} no ar | diferenças:', dif or 'nenhuma')
print(f'{ENDERECO} aponta para esta versão:', 'sim' if alvo == dep else f'NÃO ({alvo})')
if estado not in ('READY', 'ERROR', 'CANCELED'):
    print('ainda na fila da Vercel: rode "publicar.sh conferir" daqui a pouco, sem publicar de novo')
sys.exit(0 if estado == 'READY' and not dif and alvo == dep else 1)
