import {describe,it,expect} from 'vitest';import fs from 'node:fs';
const css=fs.readFileSync('src/css/styles.css','utf8');const page=fs.readFileSync('src/features/transactions/TransactionsPage.js','utf8');const sw=fs.readFileSync('public/service-worker.js','utf8');
describe('transacoes compacto',()=>{
 it('resumo em grade lado a lado',()=>{expect(page).toContain('tx-summary-grid');expect(css).toContain('TRANSACOES COMPACTO');expect(css).toContain('.tx-summary-grid{display:grid!important;grid-template-columns:repeat(3')});
 it('historico denso em linha sem FAB cobrir acoes',()=>{expect(css).toContain('#app-content .list-item.tx-item{display:flex!important');expect(css).toContain('grid-template-columns:30px minmax(0,1fr) auto');expect(css).toContain('#app-content #transactions-list .tx-action{width:34px')});
 it('cache novo',()=>{expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/)});
});
