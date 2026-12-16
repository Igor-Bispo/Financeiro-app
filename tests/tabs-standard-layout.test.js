import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const settings = readFileSync('src/js/config/SettingsPage.js','utf8');
const notif = readFileSync('src/features/notifications/NotificationsPage.js','utf8');
const analytics = readFileSync('src/js/ui/AnalyticsPage.js','utf8');
const css = readFileSync('src/css/styles.css','utf8');
describe('padronização Configurações e Notificações', () => {
  it('configurações usa tab-container/tab-header e cards de seção', () => {
    expect(settings).toContain('tab-container settings-page');
    expect(settings).toContain('tab-title-highlight');
    expect(settings).toContain('settings-section-head');
    for (const id of ['sharing-copy-id','share-email','sharing-invite','sharing-enter-id','sharing-enter','sharing-leave','btn-logout','notif-toasts-enabled']) expect(settings).toContain(id);
    expect(settings).not.toContain('settings-simple');
  });
  it('notificações usa o mesmo padrão e sem textos duplicados', () => {
    expect(notif).toContain('tab-container notifications-page');
    expect(notif.match(/Você não tem notificações no momento/g)).toHaveLength(1);
    expect(notif).toContain('markAllNotificationsAsRead');
    expect(notif).toContain('deleteAllReadNotifications');
  });
  it('CSS comum da faixa e das seções existe', () => {
    expect(css).toContain('.settings-page .tab-title-highlight,.notifications-page .tab-title-highlight,.analytics-page .tab-title-highlight');
    expect(css).toContain('PADRONIZAÇÃO CONFIGURAÇÕES + NOTIFICAÇÕES');
  });
  it('análises usa o mesmo padrão preservando a análise avançada', () => {
    expect(analytics).toContain('tab-container analytics-page');
    expect(analytics).toContain('analytics-summary');
    for (const t of ['Diagnóstico do mês','Comparação com o mês anterior','Gastos por categoria','Ritmo do mês','Alertas inteligentes','Recomendações práticas','analytics-exportar-csv','analytics-imprimir']) expect(analytics).toContain(t);
  });
});
