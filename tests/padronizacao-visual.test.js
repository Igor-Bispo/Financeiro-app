import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(path, 'utf8');
const css = read('src/css/styles.css');
const index = read('src/index.html');
const fab = read('src/js/ui/FAB.js');
const analytics = read('src/js/ui/AnalyticsPage.js');
const sw = read('public/service-worker.js');

describe('padronização visual única', () => {
  it('define tokens únicos de fonte, respiro, raio e alturas', () => {
    expect(css).toContain("--sv-font:'Inter'");
    expect(css).toContain('--sv-gutter:12px');
    expect(css).toContain('--sv-radius-card:14px');
    expect(css).toContain('--sv-h-title:44px');
    expect(css).toContain('--sv-h-period:52px');
    expect(css).toContain('--sv-h-btn:44px');
    expect(css).toContain('--sv-h-icon-btn:40px');
    expect(css).toContain('font-variant-numeric:tabular-nums');
  });

  it('usa o mesmo título e gradiente nas sete abas', () => {
    expect(css).toContain('#app-content .tab-title-highlight');
    expect(css).toContain('background:var(--sv-gradient)!important');
    expect(css).toContain('text-transform:uppercase!important');
  });

  it('corrige resumo de transações, checkbox e valores que vazavam', () => {
    expect(css).toContain('#app-content .tx-summary-stat');
    expect(css).toContain('background:rgba(255,255,255,.14)!important');
    expect(css).toContain('input[type="checkbox"]');
    expect(css).toContain('width:22px!important');
    expect(css).toContain('#app-content .tx-summary-value{font-size:15px!important');
  });

  it('menu inferior usa Inter, 10/600 e item de 52px', () => {
    expect(index).toContain('font-family:Inter,system-ui');
    expect(index).toContain('min-height:52px;height:52px');
    expect(index).toContain('font-size:10px;font-weight:600');
    expect(css).toContain('#static-bottom-nav a span:first-child{font-size:18px!important');
  });

  it('FAB fica fixo em 56px e ações em 48px', () => {
    expect(fab).toContain('width: 56px !important');
    expect(fab).toContain('height: 56px !important');
    expect(fab).toContain('right: 12px !important');
    expect(fab).not.toContain('scale(1.1)');
    expect(css).toContain('#fab-actions button{min-height:48px!important');
  });

  it('Análises ganha o mesmo seletor de período e atualiza ao trocar', () => {
    expect(analytics).toContain('id="analytics-period-indicator"');
    expect(analytics).toContain('mountPeriodIndicator');
    expect(analytics).toContain("eventBus.on('period:changed'");
  });

  it('revisão v6.28 corrige desvios medidos sem sair da escala', () => {
    expect(css).toContain('REVISÃO DE PADRONIZAÇÃO v6.28');
    expect(css).toContain('flex:0 0 4px!important;width:4px!important;height:18px!important');
    expect(css).toContain('#app-content .cat-total-value{font-size:15px!important');
    expect(css).toContain('#app-content .notifications-page .notif-card .flex.flex-wrap.gap-2>button');
    expect(css).toContain('height:44px!important;min-height:44px!important');
    expect(css).toContain('#voice-modal .voice-content');
    expect(css).toContain('margin-left:12px!important;margin-right:12px!important');
    expect(read('src/js/recorrentes.js')).toContain('limpiarLogsAntigos as limparLogsAntigos');
  });

  it('publica cache novo da padronização', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
  });
});
