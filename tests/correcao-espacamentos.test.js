import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const css=read('src/css/correcao-espacamentos.css');
const entry=read('src/app/entry.js');
const sw=read('public/service-worker.js');
test('camada espacamentos por ultimo e SW novo',()=>{
  assert.ok(entry.indexOf('correcao-espacamentos.css')>entry.indexOf('correcao-restante.css'));
  assert.match(sw, /const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
});
test('radio checked vence regra do modal com ID',()=>{
  assert.ok(css.includes('html body #app-modal input[type="radio"]:checked'));
  assert.ok(css.includes('background-color:#00a86b!important'));
});
test('linha de transacao sem reserva de 52px',()=>{
  assert.ok(css.includes('#app-content .tx-item-side{margin-right:0!important}'));
});
test('chips do login quebram linha',()=>{
  assert.ok(css.includes('#login-page .hero-chips{flex-wrap:wrap!important'));
});
