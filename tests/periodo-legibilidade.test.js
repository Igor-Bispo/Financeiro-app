import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
const read=(p)=>fs.readFileSync(p,'utf8');
describe('período coerente e legibilidade',()=>{
 it('período inicial é mês atual, sem selectedYM antigo',()=>{
   const s=read('src/core/utils/globalUtils.js');
   const fn=s.slice(s.indexOf('export function getSelectedPeriod'),s.indexOf('export function setSelectedPeriod'));
   expect(fn).not.toContain('selectedYM');
   expect(fn).toContain('now.getMonth() + 1');
 });
 it('hash ym antigo não manda no período',()=>{
   const s=read('src/app/main.js');
   expect(s).not.toContain('setSelectedPeriod(fromHash');
   expect(s).toContain('ensureHashHasYm(cur.year, cur.month)');
 });
 it('dashboard usa a mesma fonte do seletor',()=>{
   expect(read('src/features/dashboard/DashboardSimple.js')).toContain('var sel = getSelectedPeriod()');
 });
 it('mês/ano com contraste alto',()=>{
   const css=read('src/css/styles.css');
   expect(css).toContain('.period-indicator__month{color:#ffffff!important');
   expect(css).toContain('LEGIBILIDADE TOTAL');
 });
 it('cache novo',()=>{
   expect(read('public/service-worker.js')).toMatch(/const VERSION = 'v\d+\.\d+\.\d+-\d{8}-[a-z0-9-]+'/);
 });
});
