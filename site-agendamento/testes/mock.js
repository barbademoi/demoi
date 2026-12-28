// Simula o PostgREST do Supabase contra o Postgres local de teste.
// RPC: POST /rest/v1/rpc/<fn>  -> select fn(arg := $n ...)  como role anon
// GET  /rest/v1/<tabela>?...  -> select como anon (filtros eq./select/order simples)
const { Pool } = require('pg');
const pool = new Pool({ host: process.env.PGHOST || '/var/lib/postgresql/agtest/sock', port: +(process.env.PGPORT || 54329), user: 'postgres', database: process.env.PGDATABASE || 't', max: 4 });
const retset = {};
async function ehSet(fn){
  if(fn in retset) return retset[fn];
  const r = await pool.query("select bool_or(proretset) s from pg_proc where proname=$1", [fn]);
  return (retset[fn] = !!r.rows[0].s);
}
const ident = s => { if(!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error('ident inválido: '+s); return s; };
const PAPEIS = ['anon', 'authenticated', 'service_role'];
async function comoAnon(sql, params, papel = 'anon'){
  if(!PAPEIS.includes(papel)) throw new Error('papel inválido: ' + papel);
  const c = await pool.connect();
  try{
    await c.query('begin'); await c.query('set local role ' + papel);
    const r = await c.query(sql, params);
    await c.query('commit'); return r;
  }catch(e){ try{ await c.query('rollback'); }catch(_){} throw e; }
  finally{ c.release(); }
}
async function rpc(fn, body, papel = 'anon'){
  ident(fn);
  const ks = Object.keys(body||{}); const params = [];
  const args = ks.map((k,i)=>{ ident(k); const v = body[k]; params.push(v===null||v===undefined?null:(typeof v==='object'?JSON.stringify(v):String(v))); return k+' := $'+(i+1); }).join(', ');
  const set = await ehSet(fn);
  const sql = set ? `select coalesce(json_agg(t.x),'[]'::json) r from ${fn}(${args}) as t(x)` : `select to_json(${fn}(${args})) r`;
  const r = await comoAnon(sql, params, papel);
  return r.rows[0].r;
}
// como a função do Supabase chama o banco (chave de serviço)
const rpcComo = (papel, fn, body) => rpc(fn, body, papel);
// funções do Supabase (/functions/v1/<nome>) simuladas nos testes: nome -> (Request) => Response
const FUNCOES = {};
function funcao(nome, handler){ FUNCOES[nome] = handler; }
async function tabela(path){
  const u = new URL('http://x/'+path); const t = ident(u.pathname.slice(1));
  let cols = '*', order = '', where = [], params = [];
  for(const [k,v] of u.searchParams){
    if(k==='select') cols = v.split(',').map(ident).join(',');
    else if(k==='order') order = ' order by '+v.split(',').map(x=>{ const [c,d]=x.split('.'); return ident(c)+(d==='desc'?' desc':''); }).join(',');
    else if(/^in\.\(.*\)$/.test(v)){ const lst = v.slice(4,-1).split(','); params.push(lst); where.push(ident(k)+'::text = any($'+params.length+'::text[])'); }
    else { const m = v.match(/^(eq|neq|gte|lte|gt|lt)\.(.*)$/); if(!m) throw new Error('filtro '+v);
      const op = {eq:'=',neq:'<>',gte:'>=',lte:'<=',gt:'>',lt:'<'}[m[1]]; params.push(m[2]); where.push(ident(k)+' '+op+' $'+params.length); }
  }
  const sql = `select coalesce(json_agg(x),'[]'::json) r from (select ${cols} from ${t}${where.length?' where '+where.join(' and '):''}${order}) x`;
  const r = await comoAnon(sql, params);
  return r.rows[0].r;
}
const LOG = [];
async function rotear(page){
  await page.route('https://pibuakgjfphxlhvcilwv.supabase.co/**', async route => {
    const req = route.request(); const url = new URL(req.url());
    const CORS = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS'};
    if(req.method()==='OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const path = url.pathname.replace('/rest/v1/','') + url.search;
    if(url.pathname.startsWith('/functions/v1/')){
      const nome = url.pathname.split('/')[3]; const h = FUNCOES[nome];
      if(!h) return route.fulfill({ status: 404, headers: CORS, body: 'sem a função ' + nome });
      try{
        const r = await h(new Request(req.url(), { method: req.method(), headers: req.headers(),
          body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData() || '' }));
        // em bytes: a função ag-foto devolve imagem (texto estragaria os bytes)
        const corpo = Buffer.from(await r.arrayBuffer());
        const img = /^image\//.test(r.headers.get('content-type') || '');
        LOG.push({ funcao: nome, status: r.status, corpo: img ? '[imagem ' + corpo.length + ' bytes]' : corpo.toString('utf8').slice(0, 300) });
        return route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: corpo });
      }catch(e){
        LOG.push({ erro: e.message, funcao: nome });
        return route.fulfill({ status: 500, headers: CORS, body: e.message });
      }
    }
    try{
      let j;
      if(url.pathname.startsWith('/rest/v1/rpc/')){
        const fn = url.pathname.split('/').pop(); const body = JSON.parse(req.postData()||'{}');
        j = await rpc(fn, body);
        LOG.push({fn, acao: body.p_acao, ok: j && j.ok, motivo: j && j.motivo, detalhe: j && j.detalhe});
      } else j = await tabela(path);
      await route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(j) });
    }catch(e){
      LOG.push({erro: e.message, path});
      await route.fulfill({ status: 400, headers: CORS, contentType: 'application/json', body: JSON.stringify({ message: e.message }) });
    }
  });
  // fotos de mentira do banco de teste (https://x/...): devolve vazio
  await page.route('https://x/**', r => r.fulfill({ status: 404, body: '' }));
  // fontes externas: não precisa baixar
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, body: '' }));
}
// Serve a página e os arquivos da pasta dela (midia/...). Caminho que não existe = a página.
async function servir(page, host, arquivo){
  const fs = require('fs'), path = require('path');
  const base = path.dirname(arquivo);
  const TIPOS = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.svg': 'image/svg+xml', '.json': 'application/json',
    '.js': 'text/javascript; charset=utf-8', '.webmanifest': 'application/manifest+json' };
  await page.route(host+'**', r => {
    const rel = decodeURIComponent(new URL(r.request().url()).pathname).replace(/^\/+/, '');
    const p = path.join(base, rel);
    if (rel && p.startsWith(base + path.sep) && fs.existsSync(p) && fs.statSync(p).isFile())
      return r.fulfill({ status: 200, contentType: TIPOS[path.extname(p).toLowerCase()] || 'application/octet-stream', body: fs.readFileSync(p) });
    return r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(arquivo, 'utf8') });
  });
}
module.exports = { rotear, servir, pool, LOG, rpc, rpcComo, funcao };
