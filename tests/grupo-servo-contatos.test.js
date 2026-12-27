import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
const settings = readFileSync('src/js/config/SettingsPage.js', 'utf8');
const css = readFileSync('src/css/grupo-servo-contatos.css', 'utf8');
describe('Grupo Servo em Configurações', () => {
  it('mostra os três contatos clicáveis e Grupo Servo no fim', () => {
    expect(settings).toContain('https://wa.me/5571992003106');
    expect(settings).toContain('(71) 99200-3106');
    expect(settings).toContain('https://www.instagram.com/servotechservicos/');
    expect(settings).toContain('@servotechservicos');
    expect(settings).toContain('https://servotechservicos.com.br');
    expect(settings).toContain('Grupo Servo');
    expect(settings.indexOf('Grupo Servo')).toBeGreaterThan(settings.indexOf('Sair da conta'));
  });
  it('botões inteiros sem overflow', () => {
    expect(css).toContain('box-sizing:border-box');
    expect(css).toContain('min-width:0');
    expect(css).toContain('text-overflow:ellipsis');
  });
});
