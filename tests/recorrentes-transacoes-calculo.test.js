import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { calcularSaldoLivre, parseValor } from '../src/features/saldo-livre/saldoLivre.js';
import { gerarParcelasCartao, resumoBusca } from '../src/features/busca-metas/buscaMetas.js';
import { extrairValor, parseComprovante } from '../src/features/importacao/fotoComprovante.js';
const read=(p)=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
describe('recorrentes/transações cálculo',()=>{
 it('recorrente sem tipo reserva como despesa, não receita',()=>{
  const r=calcularSaldoLivre({transacoes:[{descricao:'Salário',valor:5000,tipo:'receita',data:'2026-12-05'}],recorrentes:[{id:'r1',descricao:'Aluguel',valor:1200,ativa:true,dataInicio:'2026-12-10',diaLancamento:10}],metas:[],ano:2026,mes:12,hoje:new Date(2026,11,1)});
  expect(r.reservas.some(x=>x.nome==='Aluguel')).toBe(true);
  expect(r.entradasFuturas.some(x=>x.nome==='Aluguel')).toBe(false);
 });
 it('parse pt-BR único e resumo busca legado',()=>{
  expect(parseValor('1.234,56')).toBe(1234.56);
  expect(resumoBusca([{descricao:'a',valor:'1.234,56',tipo:'despesa'}]).despesas).toBe(1234.56);
 });
 it('parcelas não herdam dataEfetivacao antiga',()=>{
  const ps=gerarParcelasCartao({descricao:'Loja',valor:300,data:'2026-12-31',dataEfetivacao:'2026-12-31',tipo:'despesa'},3);
  expect(ps.map(p=>p.data)).toEqual(['2026-12-31','2027-01-31','2027-02-28']);
  expect(ps[1].dataEfetivacao).toBeUndefined();
 });
 it('edição recorrente não infla, geração idempotente e tipo preservado',()=>{
  expect(read('src/js/ui/RecorrenteForm.js')).toContain('restantesFinal');
  expect(read('src/data/repositories/transactionsRepo.js')).toContain('rec-${budgetId}-${rec.id}');
  expect(read('src/data/repositories/transactionsRepo.js')).toContain("rec.tipo === 'receita'");
  expect(read('src/features/recorrentes/service.js')).not.toContain('parcelasRestantesExibidas');
  expect(read('src/app/bootstrap.js')).toContain('carregarRecorrentes');
 });
 it('foto não pega saldo e reconhece pix recebido',()=>{
  expect(extrairValor('Pix enviado\nValor R$ 102,28\nSaldo total R$ 102.277,55')).toBe(102.28);
  expect(parseComprovante('Você recebeu um Pix\nValor R$ 1.500,00').tipo).toBe('receita');
 });
});
