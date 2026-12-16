import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const html = fs.readFileSync('src/index.html', 'utf8');
const manifest = JSON.parse(fs.readFileSync('public/manifest.json', 'utf8'));
const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const dash = fs.readFileSync('src/features/dashboard/DashboardSimple.js', 'utf8');
const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const css = fs.readFileSync('src/css/styles.css', 'utf8');

describe('identidade Servo Finanças', () => {
  it('nome novo em título, metas e manifesto', () => {
    expect(html).toContain('<title>Servo Finanças</title>');
    expect(html).toContain('apple-mobile-web-app-title" content="Servo Finanças"');
    expect(html).not.toContain('Bem-vindo ao Controle Financeiro');
    expect(manifest.name).toBe('Servo Finanças');
    expect(manifest.short_name).toBe('Servo Finanças');
  });

  it('emblema da Servo embutido no login, na abertura e no topo do Dashboard', () => {
    expect(html).toContain('id="servo-emblema-critical"');
    expect(html).toMatch(/\.servo-emblema,\.servo-emblema-topo\{background-image:url\("data:image\/webp;base64,[A-Za-z0-9+/=]+"\)/);
    expect(html.match(/class="servo-emblema"/g).length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('Servo Finanças');
    expect(dash).toContain('class="servo-emblema-topo"');
    expect(dash).toContain('Servo Finanças · Dashboard');
    expect(settings).toContain("appSay('Servo Finanças.");
    expect(css).toContain('.servo-emblema{display:block;width:128px;aspect-ratio:473/404');
  });

  it('nenhuma referência a ícone binário novo inexistente no repositório', () => {
    for (const broken of ['emblema-servo.png', 'apple-touch-icon.png', 'favicon-32.png']) {
      expect(html).not.toContain(broken);
      expect(dash).not.toContain(broken);
      expect(sw).not.toContain(broken);
      expect(JSON.stringify(manifest)).not.toContain(broken);
    }
    expect(html).toMatch(/rel="icon" type="image\/webp" sizes="96x96" href="data:image\/webp;base64,/);
    expect(html).toContain('rel="apple-touch-icon" sizes="192x192" href="/icon-192.png"');
    const iconSrcs = [
      ...manifest.icons.map((i) => i.src),
      ...manifest.shortcuts.flatMap((s) => s.icons.map((i) => i.src)),
    ];
    expect(iconSrcs.length).toBeGreaterThan(0);
    for (const src of iconSrcs) {
      expect(['/icon-192.png', '/icon-512.png']).toContain(src);
      const buf = fs.readFileSync(`public${src}`);
      expect(buf.subarray(0, 4).toString('hex')).toBe('89504e47');
    }
  });

  it('cache novo sem pré-cache de arquivo inexistente', () => {
    expect(sw).toContain('v6.10.0-20261216-notificacoes-biometria-aviso');
    expect(sw).toContain("'/icon-192.png'");
    expect(sw).toContain("'/icon-512.png'");
    expect(sw).toContain("'/favicon.ico'");
  });
});
