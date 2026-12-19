// "Sair deste celular" no site chama, ao mesmo tempo, ag_cli_sair (sai de Meus horários e desliga os celulares
// daquele login) e ag_app_remover (desliga os avisos deste celular). As duas mexem na linha do celular
// (ag_app_inscricoes) e na fila dele (ag_app_fila). Se mexerem em ordem diferente, o Postgres acusa "deadlock",
// cancela uma das duas e o cliente pode continuar com o login valendo no servidor.
// Este teste dispara as duas juntas várias vezes, com a fila cheia (a janela da corrida fica larga), e confere
// que nenhuma trava e que, no fim, o login saiu, o celular está desligado e nada ficou pendente.
// Usa o Postgres local de teste (banco t, com as migrações). Nada sai para a internet.
//   node teste_concorrencia_app.mjs   (precisa de "pg" no NODE_PATH)
import { createRequire } from 'node:module';
import nodeCrypto from 'node:crypto';
const require = createRequire(import.meta.url);
const m = require('./mock.js');

const B = '60cd4fbd-dc1b-45ba-97d1-052cb6c191c7';
const VEZES = 30;            // números de mentira (11) 90000-0960 a 0989
const FILA = 3000;           // avisos pendentes no celular em cada rodada
let ok = 0, falhas = 0;
function passo(nome, cond, info) {
  if (cond) ok++;
  else { falhas++; console.log('FALHA ' + nome + (info !== undefined ? '  => ' + JSON.stringify(info).slice(0, 600) : '')); }
}
const q = (sql, p = []) => m.pool.query(sql, p);
const q1 = async (sql, p = []) => (await q(sql, p)).rows[0];
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

try {
  await q('update ag_config set cliente_area = true where barbearia_id = $1', [B]);
  await q(`update ag_app_config set modo = 'todos' where barbearia_id = $1`, [B]);
  let travou = 0, naoOk = 0, sessaoViva = 0, ligado = 0, pendentes = 0, semInscricao = 0;
  const erros = [];
  for (let i = 0; i < VEZES; i++) {
    const tel = '119000009' + String(60 + i);
    const tok = (await q1(`select ag_cli_sessao_nova($1, ag_chave($2), 'codigo') t`, [B, tel])).t;
    const ecdh = nodeCrypto.createECDH('prime256v1'); ecdh.generateKeys();
    const ep = 'https://fcm.googleapis.com/fcm/send/conc-' + i + '-' + nodeCrypto.createHash('md5').update('conc' + i).digest('hex');
    const ins = await m.rpc('ag_app_inscrever', { p_barbearia: B, p_token: tok, p_endpoint: ep,
      p_p256dh: b64u(ecdh.getPublicKey()), p_auth: b64u(nodeCrypto.randomBytes(16)), p_aparelho: 'Celular ' + i, p_promo: false });
    const id = (await q1('select id from ag_app_inscricoes where endpoint = $1', [ep]))?.id;
    if (!ins?.ok || !id) { semInscricao++; erros.push({ i, ins }); continue; }
    await q(`insert into ag_app_fila(barbearia_id, inscricao_id, chave, tipo, titulo, texto, url, enviar_em)
             select $1, $2, i.chave, 'aviso', 'Teste', 'Teste ' || g, '/', now() + interval '1 day'
               from generate_series(1, $3::int) g, ag_app_inscricoes i where i.id = $2`,
            [B, id, FILA]);
    // metade das vezes o site manda primeiro o "sair", na outra metade primeiro o "desligar"
    const sair = () => m.rpc('ag_cli_sair', { p_barbearia: B, p_token: tok });
    const desligar = () => m.rpc('ag_app_remover', { p_barbearia: B, p_endpoint: ep });
    const res = await Promise.allSettled(i % 2 ? [desligar(), sair()] : [sair(), desligar()]);
    for (const r of res) {
      if (r.status === 'rejected') {
        if (/deadlock/i.test(String(r.reason && r.reason.message))) travou++;
        erros.push({ i, erro: String(r.reason && r.reason.message).slice(0, 160) });
      } else if (!r.value || r.value.ok !== true) naoOk++;
    }
    const fim = await q1(`select (select revogado_em is not null from ag_cli_sessoes where hash = ag_cli_hash($1)) revogada,
                                 (select ativo from ag_app_inscricoes where id = $2) ativo,
                                 (select count(*) from ag_app_fila where inscricao_id = $2 and status = 'pendente')::int pend`, [tok, id]);
    if (!fim.revogada) sessaoViva++;
    if (fim.ativo) ligado++;
    if (fim.pend > 0) pendentes++;
  }
  passo('sair e desligar ao mesmo tempo: o celular de cada rodada liga os avisos antes', semInscricao === 0, erros.slice(0, 3));
  passo('sair e desligar ao mesmo tempo (' + VEZES + ' vezes, ' + FILA + ' avisos na fila): nenhuma trava (deadlock)',
    travou === 0, { travou, erros: erros.slice(0, 3) });
  passo('sair e desligar ao mesmo tempo: as duas respondem ok', naoOk === 0 && erros.length === 0, { naoOk, erros: erros.slice(0, 3) });
  passo('sair e desligar ao mesmo tempo: o login sai do servidor todas as vezes', sessaoViva === 0, { sessaoViva });
  passo('sair e desligar ao mesmo tempo: o celular fica desligado e nada fica pendente na fila', ligado === 0 && pendentes === 0,
    { ligado, pendentes });
} catch (e) {
  falhas++; console.log('FALHA erro geral: ' + (e && e.message));
}
console.log('RESULTADO ' + ok + ' ok / ' + falhas + ' falhas');
await m.pool.end();
