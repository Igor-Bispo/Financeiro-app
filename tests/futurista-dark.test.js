import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const css = fs.readFileSync('src/css/styles.css', 'utf8');
const html = fs.readFileSync('src/index.html', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');
describe('redesign futurista dark', () => {
  it('fundo azul-marinho profundo com brilho neon', () => {
    expect(css).toContain('REDESIGN FUTURISTA DE VERDADE');
    expect(css).toContain('radial-gradient');
    expect(css).toContain('#040b1a');
    expect(css).toContain('#19e68c');
  });
  it('cards de vidro e texto claro legível', () => {
    expect(css).toContain('backdrop-filter:blur(10px)');
    expect(css).toContain('--st-text:#eef5ff');
  });
  it('menu inferior escuro já no HTML crítico', () => {
    expect(html).toContain('background:rgba(5,15,34,.96)');
    expect(html).toContain('content="#040b1a"');
  });
  it('cache novo', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
