import {describe,it,expect} from 'vitest';import fs from 'node:fs';
const form=fs.readFileSync('src/js/ui/RecorrenteForm.js','utf8');
const modal=fs.readFileSync('src/js/showAddRecorrenteModal.js','utf8');
const page=fs.readFileSync('src/features/recorrentes/RecorrentesPage.js','utf8');
const sw=fs.readFileSync('public/service-worker.js','utf8');
describe('recorrente única',()=>{
 it('bloqueia duplo envio',()=>{expect(form).toContain('if (salvando) return');expect(form).toContain("btnSalvar.textContent = 'Salvando…'");expect(modal).toContain('if (salvandoRecorrente) return')});
 it('confirma sucesso em modal',()=>{expect(modal).toContain('Recorrente salva');expect(modal).toContain('uma única vez')});
 it('textos limpos e status separado',()=>{expect(page).not.toContain('âž');expect(page).not.toContain('âš');expect(page).toContain('Aplicada neste mês')});
 it('cache novo',()=>{expect(sw).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/)});
});
