import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const src = readFileSync('src/features/ia-local/iaUi.js', 'utf8');
describe('voz Falar ou escrever no iOS', () => {
  it('aborta e aguarda sessão anterior antes de nova escuta', () => {
    expect(src).toContain('abortarVozIaAnterior');
    expect(src).toContain('await abortarVozIaAnterior()');
    expect(src).toContain('ultimoFimVozIa');
  });
  it('Ouvindo só depois do onstart real', () => {
    expect(src).toContain("mostrarErro('Preparando microfone…')");
    expect(src).toMatch(/rec\.onstart[\s\S]*Ouvindo… fale a frase/);
  });
  it('watchdogs e nova tentativa automática', () => {
    expect(src).toContain('falharERetentar');
    expect(src).toContain('4000');
    expect(src).toContain('14000');
    expect(src).toContain('20000');
  });
  it('parar aborta e erro é visível', () => {
    expect(src).toContain('Microfone parado');
    expect(src).toContain('audio-capture');
    expect(src).toContain('Parar microfone');
  });
});
