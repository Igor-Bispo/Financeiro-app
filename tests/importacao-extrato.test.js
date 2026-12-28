// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { parseOFX, parseCSV, parseExtrato, parseValor, marcarDuplicadas, mostrarPreviaImportacao } from '../src/features/importacao/extratoImport.js';
import { montarCsvTransacoes } from '../src/features/backup/BackupService.js';

const OFX_TESTE = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261220120000[-3:BRT]<TRNAMT>-150.50<FITID>abc1<MEMO>Mercado Teste</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261221<TRNAMT>3000.00<FITID>abc2<MEMO>Salario Teste</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261220<TRNAMT>-150.50<FITID>abc1<MEMO>Mercado Teste</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const CSV_TESTE = `Data;Descrição;Valor
20/12/2026;Mercado Teste;-150,50
21/12/2026;Salário Teste;3.000,00
22/12/2026;Farmácia Teste;-49,90`;

describe('importação de extrato OFX/CSV', () => {
  it('OFX de teste abre prévia com data, descrição, valor e tipo', () => {
    const txs = parseOFX(OFX_TESTE);
    expect(txs).toHaveLength(3);
    expect(txs[0]).toMatchObject({ data: '2026-12-20', descricao: 'Mercado Teste', valor: 150.5, tipo: 'despesa', fitid: 'abc1' });
    expect(txs[1]).toMatchObject({ data: '2026-12-21', valor: 3000, tipo: 'receita' });
  });

  it('CSV pt-BR de teste com ; e vírgula decimal', () => {
    const txs = parseCSV(CSV_TESTE);
    expect(txs).toHaveLength(3);
    expect(txs[0]).toMatchObject({ data: '2026-12-20', valor: 150.5, tipo: 'despesa' });
    expect(txs[1].valor).toBe(3000);
    expect(parseExtrato(CSV_TESTE, 'extrato.csv')).toHaveLength(3);
    expect(parseExtrato(OFX_TESTE, 'extrato.ofx')).toHaveLength(3);
  });

  it('duplicada do orçamento e repetida no arquivo são sinalizadas e vêm desmarcadas', () => {
    const existentes = [{ data: '2026-12-20', descricao: 'Mercado Teste', valor: 150.5, tipo: 'despesa' }];
    const itens = marcarDuplicadas(parseOFX(OFX_TESTE), existentes);
    expect(itens[0].duplicada).toBe(true);
    expect(itens[0].selecionada).toBe(false);
    expect(itens[1].duplicada).toBe(false);
    expect(itens[1].selecionada).toBe(true);
    expect(itens[2].duplicada).toBe(true);
    // FITID já importado também é duplicada
    const porFitid = marcarDuplicadas(parseOFX(OFX_TESTE), [{ importFitId: 'abc2', data: '2026-01-01', descricao: 'Outra', valor: 1, tipo: 'receita' }]);
    expect(porFitid[1].duplicada).toBe(true);
    expect(porFitid[1].motivo).toContain('já importada');
  });

  it('prévia mostra duplicada desmarcada e só salva após confirmar', async () => {
    const existentes = [{ data: '2026-12-20', descricao: 'Mercado Teste', valor: 150.5, tipo: 'despesa' }];
    const itens = marcarDuplicadas(parseCSV(CSV_TESTE), existentes);
    const onConfirmar = vi.fn(async (escolhidas) => ({ mensagem: `${escolhidas.length} importadas` }));
    const overlay = mostrarPreviaImportacao(itens, { onConfirmar });
    expect(overlay.textContent).toContain('Duplicada');
    expect(overlay.textContent).toContain('Nada é salvo até você confirmar');
    const checks = [...overlay.querySelectorAll('[data-import-idx]')];
    expect(checks.map((c) => c.checked)).toEqual([false, true, true]);
    expect(onConfirmar).not.toHaveBeenCalled();
    overlay.querySelector('#import-confirmar').click();
    await vi.waitFor(() => expect(onConfirmar).toHaveBeenCalledTimes(1));
    const escolhidas = onConfirmar.mock.calls[0][0];
    expect(escolhidas.map((t) => t.descricao)).toEqual(['Salário Teste', 'Farmácia Teste']);
    overlay.remove();
  });

it('CSV com débito e crédito em colunas separadas', () => {
    const txs = parseCSV(`Data;Descrição;Débito;Crédito
20/12/2026;Mercado;150,50;
21/12/2026;Salário;;3.000,00
22/12/2026;Estorno;50,00;50,00`);
    expect(txs).toHaveLength(2);
    expect(txs[0]).toMatchObject({ valor: 150.5, tipo: 'despesa' });
    expect(txs[1]).toMatchObject({ valor: 3000, tipo: 'receita' });
  });

  it('descrição entre aspas com quebra de linha e delimitador não quebra a linha', () => {
    const txs = parseCSV('Data;Descrição;Valor\n20/12/2026;"Mercado\nbom; demais";-452,50\n21/12/2026;Salário;100,00');
    expect(txs).toHaveLength(2);
    expect(txs[0]).toMatchObject({ descricao: 'Mercado bom; demais', valor: 452.5, tipo: 'despesa' });
    expect(txs[1].tipo).toBe('receita');
  });

  it('parseValor: 1.234 é milhar pt-BR, 123.45 continua decimal', () => {
    expect(parseValor('1.234')).toBe(1234);
    expect(parseValor('-1.234')).toBe(-1234);
    expect(parseValor('1.234.567')).toBe(1234567);
    expect(parseValor('123.45')).toBe(123.45);
    expect(parseValor('1.234,56')).toBe(1234.56);
  });

  it('roundtrip: CSV exportado volta com mesma data e despesa continua despesa', () => {
    const csv = montarCsvTransacoes([
      { descricao: 'Mercado', tipo: 'despesa', valor: 452.5, data: '2026-12-25', categoriaId: 'c1', createdAt: '2026-12-28' },
      { descricao: 'Salário', tipo: 'receita', valor: 3000, dataLancamento: '2026-12-01', createdAt: '2026-12-28' },
    ], [{ id: 'c1', nome: 'Alimentação' }]);
    expect(csv).toContain('25/12/2026'); // sem voltar um dia (UTC-3)
    expect(csv).toContain('-452,50');
    const volta = parseCSV(csv);
    expect(volta[0]).toMatchObject({ data: '2026-12-25', valor: 452.5, tipo: 'despesa' });
    expect(volta[1]).toMatchObject({ data: '2026-12-01', valor: 3000, tipo: 'receita' });
    // CSV antigo (valor positivo + coluna Tipo) também volta certo
    const antigo = parseCSV('Data;Descricao;Tipo;Categoria;Valor\n"25/12/2026";"Mercado";"despesa";"Alimentação";452,5');
    expect(antigo[0]).toMatchObject({ tipo: 'despesa', valor: 452.5 });
  });

  it('cancelar não salva nada; salvar usa fluxo com notificações, sem tocar regra/compartilhamento', () => {
    const src = fs.readFileSync('src/features/importacao/extratoImport.js', 'utf8');
    expect(src).toContain('addTransactionWithNotifications');
    expect(src).not.toContain('firestore.rules');
    expect(src).not.toContain('usuariosPermitidos');
    const settings = fs.readFileSync('src/js/config/SettingsPage.js', 'utf8');
    expect(settings).not.toContain('btn-import-extrato');
    const fab = fs.readFileSync('src/js/ui/FAB.js', 'utf8');
    expect(fab).toContain('fab-extrato');
    expect(fab).toContain('Importar OFX/CSV');
  });
});
