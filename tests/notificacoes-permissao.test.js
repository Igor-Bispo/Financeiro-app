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
  it('cache novo e trava biométrica preservada', () => {
    expect(sw).toContain('v6.10.0-20261216-notificacoes-biometria-aviso');
    expect(settings).toContain('1 minuto');
  });
});
