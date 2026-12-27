// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { base64ParaBlob, fotoDoHash, FOTO_CACHE } from '../src/features/importacao/fotoComprovante.js';
const lerBlob = (blob) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });

describe('foto compartilhada do WhatsApp (grátis)', () => {
  it('decodifica a foto do Atalho do iPhone (#foto=base64)', async () => {
    const blob = fotoDoHash('#foto=' + btoa('imagem-teste'));
    expect(blob.type).toBe('image/jpeg');
    expect(await lerBlob(blob)).toBe('imagem-teste');
    const png = fotoDoHash('#foto=data:image/png;base64,' + btoa('png'));
    expect(png.type).toBe('image/png');
    expect(fotoDoHash('#/dashboard')).toBeNull();
    expect(await lerBlob(base64ParaBlob(btoa('x')))).toBe('x');
  });

  it('manifest declara share target de imagem e SW guarda a foto', () => {
    const manifest = JSON.parse(fs.readFileSync('public/manifest.json', 'utf8'));
    expect(manifest.share_target.action).toBe('/compartilhar-foto');
    expect(manifest.share_target.method).toBe('POST');
    expect(manifest.share_target.params.files[0].accept).toContain('image/*');
    const sw = fs.readFileSync('public/service-worker.js', 'utf8');
    expect(sw).toContain("url.pathname === '/compartilhar-foto'");
    expect(sw).toContain(FOTO_CACHE);
    // a limpeza de caches não apaga a foto pendente
    expect(sw).toContain('FOTO_CACHE'); expect(sw).toMatch(/preserv|KEEP|keep/);
  });

  it('app consome a foto na abertura e Configurações explica colar no iPhone', () => {
    const entry = fs.readFileSync('src/app/entry.js', 'utf8');
    expect(entry).toContain("__servoFotoHash");
    expect(entry).toContain('consumirFotoCompartilhada');
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    expect(settings).toContain('Foto do WhatsApp no iPhone (grátis, sem Atalho)');
    expect(settings).toContain('Colar foto copiada do WhatsApp');
    const src = fs.readFileSync('src/features/importacao/fotoComprovante.js', 'utf8');
    expect(src).toContain('processarFotoComprovante');
    expect(src).toContain('addTransactionWithNotifications');
  });
});
