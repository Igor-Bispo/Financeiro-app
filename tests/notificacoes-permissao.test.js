import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const settings = fs.readFileSync('src/js/config/SettingsPage.js','utf8');
const sw = fs.readFileSync('public/service-worker.js','utf8');
describe('notificações em Configurações', () => {
  it('estado claro concedida/negada/não pedida', () => {
    expect(settings).toContain('Permissão concedida neste aparelho');
    expect(settings).toContain('Permissão negada neste aparelho');
    expect(settings).toContain('Permissão ainda não pedida');
  });
  it('pede permissão de verdade no clique', () => {
    expect(settings).toContain('await Notification.requestPermission()');
    expect(settings).toContain('Ativar notificações neste aparelho');
  });
  it('iPhone orienta Tela de Início', () => {
    expect(settings).toContain('Adicionar à Tela de Início');
    expect(settings).toContain('ios-not-installed');
  });
  it('teste só com permissão e dispara real', () => {
    expect(settings).toContain("if (st !== 'granted')");
    expect(settings).toContain('reg.showNotification');
  });
  it('clique sem permissão abre modal com passo a passo, nunca botão morto', () => {
    expect(settings).toContain('showNotifGuide');
    expect(settings).toContain('Ative pelo app na Tela de Início');
    expect(settings).toContain('1. Toque em Compartilhar no Safari.');
    expect(settings).toContain('2. Toque em “Adicionar à Tela de Início”.');
    expect(settings).toContain("return showNotifGuide(st, 'ativar')");
    expect(settings).toContain("return showNotifGuide(st, 'testar')");
    expect(settings).toContain('Ative primeiro, depois teste');
    expect(settings).not.toContain("if (st === 'ios-not-installed' || st === 'unsupported' || st === 'denied') { paintPerm(); return; }");
  });
  it('cache novo e trava biométrica preservada', () => {
    expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
    expect(settings).toContain('1 minuto');
  });
});
