import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const css = readFileSync(resolve(process.cwd(),'src/css/styles.css'),'utf8');
const html = readFileSync(resolve(process.cwd(),'src/index.html'),'utf8');
const sw = readFileSync(resolve(process.cwd(),'public/service-worker.js'),'utf8');
describe('app shell iPhone (print real)', () => {
  it('viewport sem zoom automático e com safe-area', () => {
    expect(html).toContain('width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover');
  });
  it('body 100dvh sem rolagem, conteúdo rola por dentro', () => {
    expect(css).toContain('APP SHELL iPhone');
    expect(css).toMatch(/body\{height:100vh!important;height:100svh!important;height:100dvh!important/);
    expect(css).toMatch(/#app-content,\.content-area,main\{flex:1 1 auto!important;min-height:0!important;\s*overflow-y:auto!important;overflow-x:hidden!important/);
  });
  it('rodapé no fluxo (não fixed), FAB absoluto acima dele', () => {
    expect(css).toMatch(/#bottom-nav\.bottom-nav-container\{position:static!important;flex:0 0 auto!important/);
    expect(css).toMatch(/#fab-container\{position:absolute!important/);
  });
  it('campos 16px e cache novo', () => {
    expect(css).toContain('input,select,textarea{font-size:16px!important}');
    expect(sw).toContain("v4.4.0-20261216-shell");
  });
});
