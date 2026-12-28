import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const read = (f) => readFileSync(resolve(process.cwd(), f), 'utf8');

describe('troca de aba abre no topo (relato 2026-12-26)', () => {
  it('reset de rolagem é instantâneo, sem smooth interrompido', () => {
    const utils = read('src/core/utils/globalUtils.js');
    expect(utils).toContain("behavior: 'instant'");
    expect(utils).toContain("setProperty('scroll-behavior', 'auto', 'important')");
    const css = read('src/css/correcao-espacamentos.css');
    expect(css).toContain('#app-content{scroll-behavior:auto!important}');
  });
  it('menu inferior: tocar na aba ativa volta ao topo', () => {
    const html = read('src/index.html');
    expect(html).toContain("a.getAttribute('data-route')===atual");
    expect(html).toContain('e.preventDefault();if(window.requestAnimationFrame)requestAnimationFrame(topo)');
    const nav = read('src/js/ui/BottomNav.js');
    expect(nav).toContain('Tocar na aba ja ativa volta ao topo');
  });
  it('roteador zera a rolagem antes e depois do render', () => {
    const main = read('src/app/main.js');
    expect(main).toContain('scrollToTop(true); requestAnimationFrame');
    const routes = read('src/app/routes.js');
    expect(routes).toContain('scrollToTop()');
  });
  it('itens anteriores continuam na camada final', () => {
    const css = read('src/css/correcao-espacamentos.css');
    expect(css).toContain('input[type="radio"]:checked');
    expect(css).toContain('#00a86b');
    expect(css).toContain('.tx-item-side{margin-right:0!important}');
    const restante = read('src/css/correcao-restante.css');
    expect(restante).toContain('Guardar valor');
  });
});
