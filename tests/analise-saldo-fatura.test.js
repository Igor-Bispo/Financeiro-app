import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const dash = readFileSync('src/features/dashboard/DashboardSimple.js', 'utf8');
const analise = readFileSync('src/js/ui/AnalyticsPage.js', 'utf8');
const guia = readFileSync('src/features/onboarding/guia.js', 'utf8');

describe('Saldo Livre e Fatura só na Análise', () => {
  it('Dashboard não mostra faixa nem resumo de Saldo Livre/Fatura', () => {
    expect(dash).not.toContain('dash-essencial');
    expect(dash).not.toContain('data-ir-analise');
    expect(dash).not.toContain('Saldo Livre');
    expect(dash).not.toContain('Fatura atual');
    expect(dash).not.toContain('calcularSaldoLivre');
    expect(dash).not.toContain('calcularFatura');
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
  it('guia diz que ficam só na Análise', () => {
    expect(guia).toContain('Saldo Livre e Fatura ficam só na aba Análise');
    expect(guia).not.toContain('resumo essencial');
  });
});
