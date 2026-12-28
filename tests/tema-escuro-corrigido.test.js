import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const css = fs.readFileSync('src/css/styles.css', 'utf8');
const sw = fs.readFileSync('public/service-worker.js', 'utf8');

describe('tema escuro corrigido (print 16/12: cards brancos)', () => {
  it('camada final escura vence os remendos .dark brancos da Fase 1', () => {
    expect(css).toContain('TEMA ESCURO CORRIGIDO');
    // camada escura vem depois da camada clara
    expect(css.indexOf('TEMA ESCURO CORRIGIDO')).toBeGreaterThan(css.indexOf('TEMA AUTOMÁTICO CLARO/ESCURO'));
    // cards internos do print: u-card, bg-gray-50 e faixas from-*-50 escuros
    expect(css).toContain('html[data-theme="dark"] .u-card');
    expect(css).toContain('html[data-theme="dark"] .bg-gray-50');
    expect(css).toContain('html[data-theme="dark"] .bg-gradient-to-r.from-purple-50');
    expect(css).toContain('html[data-theme="dark"] .bg-gradient-to-r.from-red-50');
    expect(css).toContain('html[data-theme="dark"] .bg-white');
  });

  it('texto claro legível e cobertura de abas, modais, menu e login', () => {
    expect(css).toContain('html[data-theme="dark"] #app-content .text-gray-900');
    expect(css).toContain('html[data-theme="dark"] .tx-item');
    expect(css).toContain('html[data-theme="dark"] .rec-item');
    expect(css).toContain('html[data-theme="dark"] .cat-item');
    expect(css).toContain('html[data-theme="dark"] .notifications-page .notif-card');
    expect(css).toContain('html[data-theme="dark"] #app-modal>div');
    expect(css).toContain('html[data-theme="dark"] #static-bottom-nav');
    expect(css).toContain('html[data-theme="dark"] #login-page .u-card');
    expect(css).toContain('html[data-theme="dark"] input');
    expect(css).toContain('color-scheme:dark');
  });

  it('cache novo', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
