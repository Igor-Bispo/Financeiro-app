// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';

const modal = fs.readFileSync('src/js/showAddTransactionModal.js', 'utf8');
const service = fs.readFileSync('src/features/transactions/service.js', 'utf8');
const foto = fs.readFileSync('src/features/importacao/fotoComprovante.js', 'utf8');
const pagina = fs.readFileSync('src/features/recorrentes/RecorrentesPage.js', 'utf8');
const guia = fs.readFileSync('src/features/onboarding/guia.js', 'utf8');

describe('recorrente liga/desliga separado de parcelada', () => {
  it('modal tem três modos e interruptor sem quantidade', () => {
    expect(modal).toContain('name="modoLancamento" value="avista"');
    expect(modal).toContain('name="modoLancamento" value="parcelada"');
    expect(modal).toContain('name="modoLancamento" value="recorrente"');
    expect(modal).toContain('id="recorrente-ativa"');
    expect(modal).toContain('role="switch"');
    expect(modal).toContain('parcelasTotal: null');
    expect(modal).not.toContain('Parcelado/recorrente');
  });

  it('parcelada salva em batch uma vez, sem loop de avisos', () => {
    expect(service).toContain('addTransactionsWithNotifications');
    expect(service).toContain('transactionsRepo.createMany');
    expect(modal).toContain('addTransactionsWithNotifications(');
    expect(modal).not.toContain('for (const lancamento of gerarParcelasCartao');
    expect(foto).not.toContain('for (const lancamento of gerarParcelasCartao');
    expect(modal).toContain("submitBtn.textContent = 'Salvando…'");
    expect(modal).toContain('if (salvando) return;');
  });

  it('aba Recorrentes desativa mantendo histórico e reativa', () => {
    expect(pagina).toContain('toggleRecorrenteAtiva');
    expect(pagina).toContain('Histórico mantido');
    expect(pagina).toContain('ativa: !ativo');
  });

  it('guia explica a diferença', () => {
    expect(guia).toContain('Recorrente ativa');
    expect(guia).toContain('Não tem quantidade nem data para acabar');
    expect(guia).toContain('desativar');
  });
});
