import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildWhatsAppReport } from '../src/features/dashboard/whatsappReport.js';
const dash = readFileSync('src/features/dashboard/DashboardSimple.js','utf8');
describe('progresso do orçamento',()=>{
  it('não corta percentual em 100 e mostra estouro',()=>{
    expect(dash).toContain('progressoReal');
    expect(dash).toContain('Estourou o orçado em R$');
    expect(dash).not.toContain("(progressoOrcado*100).toFixed(1) + '%'");
  });
  it('relatório mostra 6136,7% e estouro de 301832,66',()=>{
    const txt=buildWhatsAppReport({transactions:[{tipo:'despesa',valor:306832.66,data:'2026-12-10'}],categories:[{id:'c',tipo:'despesa',limite:5000}],currentBudget:{}},{year:2026,month:12});
    expect(txt).toContain('6136,7% usado');
    expect(txt).toContain('estourou em R$ 301.832,66');
  });
});
