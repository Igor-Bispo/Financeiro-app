import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const html = fs.readFileSync('src/index.html', 'utf8');
const manifest = JSON.parse(fs.readFileSync('public/manifest.json', 'utf8'));
const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const dash = fs.readFileSync('src/features/dashboard/DashboardSimple.js', 'utf8');
const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
const css = fs.readFileSync('src/css/styles.css', 'utf8');
const vite = fs.readFileSync('vite.config.js', 'utf8');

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

  it('ícone da Tela de Início é o escudo ST gerado no build, sem binário novo', async () => {
    const { SERVO_ICON_FILES, SERVO_ICON_VERSION } = await import('../scripts/servo-icons.mjs');
    expect(SERVO_ICON_VERSION).toBe('20261216-escudo');
    expect(html).toContain('rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=20261216-escudo"');
    expect(html).not.toContain('rel="apple-touch-icon" sizes="192x192" href="/icon-192.png"');
    expect(vite).toContain("from './scripts/servo-icons.mjs'");
    expect(vite).toContain('Object.entries(SERVO_ICON_FILES)');
    expect(vite).toContain("Buffer.from(base64, 'base64')");
    expect(vite).not.toContain("'public/icon-192.png'");
    expect(vite).not.toContain("'public/icon-512.png'");

    const expected = {
      'apple-touch-icon.png': [180, 180],
      'icon-192.png': [192, 192],
      'icon-512.png': [512, 512],
    };
    for (const [file, [width, height]] of Object.entries(expected)) {
      const buf = Buffer.from(SERVO_ICON_FILES[file], 'base64');
      expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(buf.readUInt32BE(16)).toBe(width);
      expect(buf.readUInt32BE(20)).toBe(height);
      expect(buf.length).toBeGreaterThan(5000);
    }

    const iconSrcs = [
      ...manifest.icons.map((i) => i.src),
      ...manifest.shortcuts.flatMap((s) => s.icons.map((i) => i.src)),
    ];
    expect(iconSrcs).toContain('/icon-192.png?v=20261216-escudo');
    expect(iconSrcs).toContain('/icon-512.png?v=20261216-escudo');
    for (const src of iconSrcs) {
      expect(['/icon-192.png?v=20261216-escudo', '/icon-512.png?v=20261216-escudo']).toContain(src);
    }
  });

  it('cache novo sem pré-cache de arquivo inexistente', () => {
    expect(sw).toContain('v6.15.0-20261216-modal-inteiro-icone-escudo');
    expect(sw).toContain("'/apple-touch-icon.png?v=20261216-escudo'");
    expect(sw).toContain("'/icon-192.png?v=20261216-escudo'");
    expect(sw).toContain("'/icon-512.png?v=20261216-escudo'");
    expect(sw).toContain("'/favicon.ico'");
  });
});
