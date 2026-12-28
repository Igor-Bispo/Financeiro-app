import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(process.cwd(), 'src/css/styles.css'), 'utf8');
const snackbar = readFileSync(resolve(process.cwd(), 'src/js/ui/Snackbar.js'), 'utf8');

describe('alinhamento mobile sem laterais cortadas', () => {
  it('não usa 100vw como largura de container nem força .rounded-* a 100%', () => {
    expect(css).not.toMatch(/(?<![-\w])width:\s*100vw\s*!important/); // max-width:100vw (teto) não é largura de container
    expect(css).not.toMatch(/\.rounded-xl,\.rounded-2xl\{[^}]*width:\s*100%/);
    expect(css).not.toMatch(/(^|[}\s])div\{max-width:100%!important\}/m); // global; seletor escopado (.w-full>div) pode
  });

  it('tem um respiro lateral único e clip horizontal global', () => {
    expect(css).toContain('ALINHAMENTO MOBILE');
    expect(css).toMatch(/html,body\{[^}]*overflow-x:clip!important/);
    expect(css).toMatch(/#app-content,\.content-area,main\{[^}]*padding-left:max\(14px/);
    expect(css).toMatch(/\.settings-simple\{[^}]*padding-left:0!important/);
  });

  it('login e snackbar ficam dentro da tela', () => {
    expect(css).toMatch(/#login-page \.u-card\{[^}]*max-width:384px!important[^}]*margin:0 auto!important/);
    expect(css).toMatch(/\.snackbar\{left:16px!important;right:16px!important;width:auto!important/);
    expect(snackbar).not.toContain("'mx-4'");
    expect(snackbar).not.toContain("'w-full'");
  });
});
