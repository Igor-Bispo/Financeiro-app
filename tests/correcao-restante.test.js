import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const css=read('src/css/correcao-restante.css');
const entry=read('src/app/entry.js');
const fab=read('src/js/ui/FAB.js');
const sw=read('public/service-worker.js');
test('camada restante por ultimo e SW novo',()=>{
  assert.ok(entry.indexOf('correcao-restante.css')>entry.indexOf('correcao-transacoes-categorias.css'));
  assert.match(sw, /const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
});
test('barrinha na margem do card, sem padding extra',()=>{
  assert.ok(css.includes('padding-left:0!important'));
  assert.ok(css.includes('.dash-section-head')&&css.includes('.notif-section-head'));
  assert.ok(css.includes(':has(>.w-1.h-6)'));
});
test('meta: guardar valor largo e texto inteiro',()=>{
  assert.ok(css.includes('grid-template-columns:1.4fr 1fr 1fr'));
  assert.ok(css.includes('.servo-meta-actions button'));
  assert.ok(!css.includes('white-space:nowrap!important'));
});
test('botao + menor com margem segura sincronizada',()=>{
  assert.ok(css.includes('width:48px'));
  assert.ok(fab.includes('const FAB_SIZE = 48;'));
  assert.ok(fab.includes('const FAB_MARGIN = 10;'));
});
test('selecionado visivel: radio e checkbox preenchidos',()=>{
  assert.ok(css.includes('input[type="radio"]:checked'));
  assert.ok(css.includes('radial-gradient(circle,#ffffff'));
  assert.ok(css.includes('label:has(>input[type="radio"]:checked)'));
  assert.match(sw, /const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
});
