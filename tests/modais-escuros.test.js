import {describe,it,expect} from 'vitest';import fs from 'fs';
const css=fs.readFileSync('src/css/styles.css','utf8');const sw=fs.readFileSync('public/service-worker.js','utf8');
describe('modais escuros',()=>{it('fundo escuro e rotulos claros',()=>{expect(css).toContain('MODAIS PADRAO ESCURO');expect(css).toContain('#app-modal label');expect(css).toContain('color-scheme:dark')});it('cabe na tela com rolagem interna',()=>{expect(css).toContain('overflow-y:auto');expect(css).toContain('max-height:calc(var(--app-height')});it('cache novo',()=>{expect(sw).toContain('recorrentes-compacto')})});
