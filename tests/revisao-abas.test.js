import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { resolve } from 'node:path';
const css = fs.readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const sw = fs.readFileSync(resolve(process.cwd(), 'public/service-worker.js'), 'utf8');
const analytics = fs.readFileSync(resolve(process.cwd(), 'src/js/ui/AnalyticsPage.js'), 'utf8');
const dash = fs.readFileSync(resolve(process.cwd(), 'src/features/dashboard/DashboardSimple.js'), 'utf8');

describe('revisão de todas as abas (2026-12-26)', () => {
  it('camada de padronização presente', () => {
    expect(css).toContain('REVISÃO DE TODAS AS ABAS');
    expect(css).toContain('#servo-vencimentos-banner');
    expect(css).toContain('.servo-meta-actions{display:grid!important');
    expect(css).toContain('#app-content .tx-item-actions button');
  });
  it('análise sem capitalize forçado e dashboard com valor formatado', () => {
    expect(analytics).not.toContain('text-transform:capitalize');
    expect(dash).toContain('formatBR(_total)');
  });
  it('service worker novo', () => {
    expect(sw).toContain('v6.76.0-20261226-transacoes-categorias-notificacoes');
  });
});
