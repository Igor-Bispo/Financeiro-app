import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const dash = readFileSync('src/features/dashboard/DashboardSimple.js', 'utf8');
const analise = readFileSync('src/js/ui/AnalyticsPage.js', 'utf8');

describe('Saldo Livre e Fatura completos na Análise, Dashboard enxuto', () => {
  it('Dashboard não importa as telas pesadas, só o cálculo', () => {
    expect(dash).not.toContain('saldoLivreUi');
    expect(dash).not.toContain('cartoesUi');
    expect(dash).toContain('dash-essencial');
    expect(dash).toContain("data-ir-analise=\"saldo\"");
    expect(dash).toContain("data-ir-analise=\"fatura\"");
  });
  it('Dashboard sem seções duplicadas de Compromissos/Análise', () => {
    expect(dash).not.toContain('Top Recorrentes');
    expect(dash).not.toContain('Categorias & Limites');
  });
  it('Análise carrega os cards completos sob demanda', () => {
    expect(analise).toContain('saldoLivreCardHtml');
    expect(analise).toContain('compromissosCartoesHtml');
    expect(analise).toContain("import('../../features/saldo-livre/saldoLivreUi.js')");
    expect(analise).toContain('analise-saldo-livre');
    expect(analise).toContain('analise-fatura');
  });
});
