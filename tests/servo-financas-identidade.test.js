import { describe, it, expect } from 'vitest';
import fs from 'node:fs';

const html = fs.readFileSync('src/index.html', 'utf8');
const manifest = JSON.parse(fs.readFileSync('public/manifest.json', 'utf8'));
const sw = fs.readFileSync('public/service-worker.js', 'utf8');
const dash = fs.readFileSync('src/features/dashboard/DashboardSimple.js', 'utf8');
const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');

describe('identidade Servo Finanças', () => {
  it('nome novo em título, metas e manifesto', () => {
    expect(html).toContain('<title>Servo Finanças</title>');
    expect(html).toContain('apple-mobile-web-app-title" content="Servo Finanças"');
    expect(html).not.toContain('Bem-vindo ao Controle Financeiro');
    expect(manifest.name).toBe('Servo Finanças');
    expect(manifest.short_name).toBe('Servo Finanças');
  });

  it('emblema da Servo no login, na abertura e no topo do Dashboard', () => {
    // login + loading usam o emblema; sem o emoji antigo
    expect(html.match(/emblema-servo\.png/g).length).toBeGreaterThanOrEqual(2);
    expect(html).toContain('Servo Finanças');
    expect(dash).toContain('emblema-servo.png');
    expect(dash).toContain('Servo Finanças · Dashboard');
    expect(settings).toContain("appSay('Servo Finanças.");
  });

  it('ícones derivados do escudo existem e são PNG/ICO válidos', () => {
    for (const f of ['public/emblema-servo.png', 'public/icon-192.png',
      'public/icon-512.png', 'public/apple-touch-icon.png', 'public/favicon-32.png']) {
      const buf = fs.readFileSync(f);
      expect(buf.subarray(0, 4).toString('hex')).toBe('89504e47'); // PNG
      expect(buf.length).toBeGreaterThan(1000);
    }
    const ico = fs.readFileSync('public/favicon.ico');
    expect(ico.subarray(0, 4).toString('hex')).toBe('00000100'); // ICO
    expect(html).toContain('/apple-touch-icon.png');
    expect(html).toContain('/favicon-32.png');
  });

  it('cache novo com a identidade no pré-cache', () => {
    expect(sw).toContain('v5.9.0-20261216-servo-financas');
    expect(sw).toContain('/emblema-servo.png');
  });
});
