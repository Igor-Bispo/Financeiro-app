import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const html = readFileSync(resolve(process.cwd(),'src/index.html'),'utf8');
const ui = readFileSync(resolve(process.cwd(),'src/features/ui/UIService.js'),'utf8');
describe('menu inferior estático no HTML', () => {
  it('7 links de rota presentes sem JS dinâmico', () => {
    for (const r of ['/dashboard','/transactions','/categories','/analytics','/recorrentes','/notifications','/settings'])
      expect(html).toContain(`href="#${r}"`);
    expect(html).toContain('id="static-bottom-nav"');
    expect(html).toContain('#static-bottom-nav{position:fixed');
    expect(html).not.toContain('id="bottom-nav"');
  });
  it('UIService não importa BottomNav dinamicamente', () => {
    expect(ui).not.toContain("import('@js/ui/BottomNav.js')");
    expect(ui).toContain('#static-bottom-nav a');
  });
});
