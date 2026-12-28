import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'src/css/correcao-claro.css'), 'utf8');
const entry = fs.readFileSync(path.join(root, 'src/app/entry.js'), 'utf8');

describe('paridade claro x escuro', () => {
  it('camada do claro vence as correções; camadas novas têm paridade própria', () => {
    const imports = [...entry.matchAll(/import '\.\.\/css\/([\w-]+)\.css';/g)].map((m) => m[1]);
    const claro = imports.indexOf('correcao-claro');
    expect(claro).toBeGreaterThan(imports.indexOf('styles'));
    for (const camada of imports.slice(0, claro)) {
      if (camada.startsWith('correcao-')) expect(claro).toBeGreaterThan(imports.indexOf(camada));
    }
    // login-centrado/saldo-livre/fatura vieram depois (2026-12-26/27) e
    // trazem as próprias regras do tema claro; não dependem desta camada.
    for (const camada of imports.slice(claro + 1)) {
      const cssCamada = fs.readFileSync(path.join(root, `src/css/${camada}.css`), 'utf8');
      expect(cssCamada, camada).toContain('html[data-theme="light"]');
    }
  });

  it('correções de moldura/borda valem só no tema claro', () => {
    const rules = css.match(/[^{}]+\{[^{}]*\}/g) || [];
    const visual = rules.filter((r) => /border|box-shadow|--st-shadow/.test(r));
    expect(visual.length).toBeGreaterThan(0);
    for (const rule of visual) {
      expect(rule).toContain('html[data-theme="light"]');
    }
  });

  it('sem moldura dupla: card dentro de card sem borda/sombra no claro', () => {
    expect(css).toContain('.u-card .u-card');
    expect(css).toMatch(/background:transparent!important/);
    expect(css).toMatch(/box-shadow:none!important/);
  });

  it('borda de botão/campo de 1px e lista sem barra de 4px no claro', () => {
    expect(css).toMatch(/border-width:1px!important/);
    expect(css).toMatch(/\.tx-item--pos[\s\S]*border-left:1px solid/);
    expect(css).not.toMatch(/border-left:4px/);
  });
});
