// features/backup/BackupService.js
import { eventBus } from '@core/events/eventBus.js';
import { showMessageModal } from '../ui/confirmModal.js';

export async function importBackup() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json';
  input.onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;

    try {
      const text = await file.text();
      const data = JSON.parse(text);

      if (data.transactions && data.categories && data.budgets) {
        eventBus.emit('backup:imported', { file, data });
      } else {
        eventBus.emit('backup:error', 'Arquivo de backup inválido');
      }
    } catch (err) {
      eventBus.emit('backup:error', `Erro ao ler backup: ${err.message}`);
    }
  };
  input.click();
}

export async function restoreBackup() {
  eventBus.emit('backup:restore:requested');
}

export async function selectBackupFile() {
  eventBus.emit('backup:file:select');
}

export async function previewBackup(data) {
  eventBus.emit('backup:preview', data);
}

// Funções de exportação (migradas do app.js)
export function downloadBackup() {
  try {
    // Verificar se há dados para exportar
    if (!window.appState || !window.appState.transactions) {
      if (window.Snackbar) {
        window.Snackbar({
          message: 'Nenhum dado disponível para exportar.',
          type: 'warning'
        });
      } else {
        showMessageModal({ title: 'Exportação', variant: 'error', message: 'Nenhum dado disponível para exportar.' });
      }
      return;
    }

    // Baixa um JSON com todos os dados do usuário
    const data = {
      transactions: window.appState.transactions,
      categories: window.appState.categories,
      budgets: window.appState.budgets,
      recorrentes: window.appState.recorrentes
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json'
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'financeiro-backup.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    if (window.Snackbar) {
      window.Snackbar({
        message: '✅ Backup JSON exportado com sucesso!',
        type: 'success'
      });
    }
  } catch (error) {
    console.error('❌ Erro ao exportar backup:', error);
    if (window.Snackbar) {
      window.Snackbar({
        message: 'Erro ao exportar backup: ' + error.message,
        type: 'error'
      });
    } else {
      showMessageModal({ title: 'Exportação', variant: 'error', message: 'Erro ao exportar backup: ' + error.message });
    }
  }
}

// Data do lançamento (não a de criação): mesma prioridade do resto do
// app. String 'AAAA-MM-DD' é dia de calendário: formatar direto, sem
// new Date() (UTC), que em UTC-3 voltava um dia no CSV/Excel/PDF.
export function dataExportacao(t) {
  const v = t?.dataEfetivacao || t?.dataLancamento || t?.data || t?.date ||
    t?.dataTransacao || t?.createdAt;
  if (!v) return '';
  if (typeof v === 'string') {
    const s = v.trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
  }
  const d = v?.toDate ? v.toDate()
    : (typeof v === 'object' && v.seconds ? new Date(v.seconds * 1000)
      : new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : v));
  return d && !isNaN(d) ? d.toLocaleDateString('pt-BR') : '';
}

const dataOrdenacao = (t) => {
  const [d, m, a] = dataExportacao(t).split('/').map(Number);
  return a ? new Date(a, m - 1, d).getTime() : 0;
};

// Valor com sinal pelo tipo: despesa sai negativa, para o CSV exportado
// voltar pela importação como despesa (não como receita).
export function valorAssinadoExportacao(t) {
  const v = Math.abs(parseFloat(t?.valor) || 0);
  if (t?.tipo === 'despesa') return -v;
  if (t?.tipo === 'receita') return v;
  return parseFloat(t?.valor) || 0;
}

export function montarCsvTransacoes(transacoes = [], categorias = []) {
  const campo = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const linhas = [['Data', 'Descricao', 'Tipo', 'Categoria', 'Valor'].join(';')];
  for (const t of transacoes || []) {
    linhas.push([
      campo(dataExportacao(t)), campo(t?.descricao || ''), campo(t?.tipo || ''),
      campo((categorias || []).find((c) => c.id === t?.categoriaId)?.nome || ''),
      valorAssinadoExportacao(t).toFixed(2).replace('.', ','),
    ].join(';'));
  }
  return '\uFEFF' + linhas.join('\r\n');
}

export function exportToCSV() {
  try {
    if (!window.appState?.transactions?.length) {
      showMessageModal({ title: 'Exportação', variant: 'error', message: 'Nenhuma transação disponível para exportar.' });
      return false;
    }
    const blob = new Blob(
      [montarCsvTransacoes(window.appState.transactions, window.appState.categories || [])],
      { type: 'text/csv;charset=utf-8' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'servo-financas-transacoes.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    try { window.Snackbar?.show?.('Arquivo CSV exportado com sucesso', 'success'); } catch {}
    return true;
  } catch (error) {
    showMessageModal({ title: 'Exportação', variant: 'error', message: 'Erro ao exportar CSV: ' + error.message });
    return false;
  }
}


export async function exportToExcel() {
  try {
    // Carregar XLSX sob demanda, se necessário
    if (typeof window.XLSX === 'undefined') {
      await import('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    }

    // Verificar se há dados para exportar
    if (!window.appState || !window.appState.transactions) {
      if (window.Snackbar) {
        window.Snackbar({
          message: 'Nenhum dado disponível para exportar.',
          type: 'warning'
        });
      } else {
        showMessageModal({ title: 'Exportação', variant: 'error', message: 'Nenhum dado disponível para exportar.' });
      }
      return;
    }

    // Gera planilha Excel com transações, categorias e orçamentos
    const wb = window.XLSX.utils.book_new();

    // Transações
    const transacoes = window.appState.transactions.map(t => ({
      Descricao: t.descricao,
      Valor: valorAssinadoExportacao(t),
      Tipo: t.tipo,
      Categoria: (window.appState.categories || []).find(c => c.id === t.categoriaId)?.nome || '',
      Data: dataExportacao(t)
    }));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(transacoes), 'Transações');

    // Categorias
    const categorias = (window.appState.categories || []).map(c => ({
      Nome: c.nome,
      Tipo: c.tipo,
      Limite: c.limite,
      Cor: c.cor
    }));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(categorias), 'Categorias');

    // Orçamentos
    const orcamentos = (window.appState.budgets || []).map(b => ({
      Nome: b.nome,
      Descricao: b.descricao,
      ID: b.id
    }));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(orcamentos), 'Orçamentos');

    window.XLSX.writeFile(wb, 'financeiro-dados.xlsx');

    if (window.Snackbar) {
      window.Snackbar({
        message: '✅ Arquivo Excel exportado com sucesso!',
        type: 'success'
      });
    }
  } catch (error) {
    console.error('❌ Erro ao exportar Excel:', error);
    if (window.Snackbar) {
      window.Snackbar({
        message: 'Erro ao exportar Excel: ' + error.message,
        type: 'error'
      });
    } else {
      showMessageModal({ title: 'Exportação', variant: 'error', message: 'Erro ao exportar Excel: ' + error.message });
    }
  }
}

export async function exportToPDF() {
  try {
    // Carregar jsPDF sob demanda, se necessário
    if (typeof window.jspdf === 'undefined') {
      await import('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
    }

    // Verificar se há dados para exportar
    if (!window.appState || !window.appState.transactions) {
      if (window.Snackbar) {
        window.Snackbar({
          message: 'Nenhum dado disponível para exportar.',
          type: 'warning'
        });
      } else {
        showMessageModal({ title: 'Exportação', variant: 'error', message: 'Nenhum dado disponível para exportar.' });
      }
      return;
    }

    // Gera PDF com resumo das transações, categorias e orçamentos
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let y = 10;

    // Cabeçalho
    doc.setFontSize(20);
    doc.setFont('helvetica', 'bold');
    doc.text('📊 Relatório Financeiro', 10, y);
    y += 15;

    // Informações do orçamento atual
    const currentBudget = window.appState.currentBudget;
    if (currentBudget) {
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text(`Orçamento: ${currentBudget.nome}`, 10, y);
      y += 8;
      doc.setFontSize(10);
      doc.setFont('helvetica', 'normal');
      doc.text(`ID: ${currentBudget.id}`, 10, y);
      y += 10;
    }

    // Resumo financeiro
    const totalReceitas = window.appState.transactions
      .filter(t => t.tipo === 'receita')
      .reduce((sum, t) => sum + Math.abs(parseFloat(t.valor) || 0), 0);

    const totalDespesas = window.appState.transactions
      .filter(t => t.tipo === 'despesa')
      .reduce((sum, t) => sum + Math.abs(parseFloat(t.valor) || 0), 0);

    const saldo = totalReceitas - totalDespesas;

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Resumo Geral:', 10, y);
    y += 8;
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Total Receitas: R$ ${totalReceitas.toFixed(2)}`, 12, y);
    y += 6;
    doc.text(`Total Despesas: R$ ${totalDespesas.toFixed(2)}`, 12, y);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.text(`Saldo: R$ ${saldo.toFixed(2)}`, 12, y);
    // y += 10; // not used further

    // Transações recentes
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Transações Recentes:', 10, y);
    y += 8;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');

    [...window.appState.transactions]
      .sort((a, b) => dataOrdenacao(b) - dataOrdenacao(a))
      .slice(0, 15)
      .forEach(t => {
        const categoria = (window.appState.categories || []).find(c => c.id === t.categoriaId)?.nome || 'Sem categoria';
        const data = dataExportacao(t) || 'Data não disponível';
        const valorFmt = Math.abs(parseFloat(t.valor) || 0).toFixed(2).replace('.', ',');
        const texto = `${data} - ${t.descricao} | R$ ${valorFmt} | ${t.tipo} | ${categoria}`;

        if (y > 270) {
          doc.addPage();
          y = 10;
        }

        doc.text(texto, 12, y);
        y += 6;
      });

    y += 5;

    // Categorias com gastos
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.text('Gastos por Categoria:', 10, y);
    y += 8;
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');

    (window.appState.categories || []).forEach(cat => {
      const gastos = window.appState.transactions
        .filter(t => t.categoriaId === cat.id && t.tipo === 'despesa')
        .reduce((sum, t) => sum + Math.abs(parseFloat(t.valor) || 0), 0);

      if (gastos > 0) {
        const limite = cat.limite ? ` / R$ ${cat.limite}` : '';
        const percentual = cat.limite ? ` (${((gastos / cat.limite) * 100).toFixed(1)}%)` : '';

        if (y > 270) {
          doc.addPage();
          y = 10;
        }

        doc.text(`${cat.nome}: R$ ${gastos.toFixed(2)}${limite}${percentual}`, 12, y);
        y += 6;
      }
    });

    doc.save('relatorio-financeiro.pdf');

    if (window.Snackbar) {
      window.Snackbar({
        message: '✅ Relatório PDF exportado com sucesso!',
        type: 'success'
      });
    }
  } catch (error) {
    console.error('❌ Erro ao exportar PDF:', error);
    if (window.Snackbar) {
      window.Snackbar({
        message: 'Erro ao exportar PDF: ' + error.message,
        type: 'error'
      });
    } else {
      showMessageModal({ title: 'Exportação', variant: 'error', message: 'Erro ao exportar PDF: ' + error.message });
    }
  }
}

export function exportReadmePDF() {
  try {
    // Verificar se a biblioteca jsPDF está disponível
    if (typeof window.jspdf === 'undefined') {
      console.error('❌ Biblioteca jsPDF não está disponível');
      if (window.Snackbar) {
        window.Snackbar({
          message: 'Erro: Biblioteca jsPDF não está carregada. Tente recarregar a página.',
          type: 'error'
        });
      } else {
        showMessageModal({ title: 'Exportação', variant: 'error', message: 'Erro: Biblioteca jsPDF não está carregada. Tente recarregar a página.' });
      }
      return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    let y = 10;

    // Função para adicionar texto com quebra de linha
    function addText(text, x, y, maxWidth = 170) {
      const lines = doc.splitTextToSize(text, maxWidth);
      lines.forEach(line => {
        if (y > 270) {
          doc.addPage();
          y = 10;
        }
        doc.text(line, x, y);
        y += 6;
      });
      return y;
    }

    // Cabeçalho
    doc.setFontSize(24);
    doc.setFont('helvetica', 'bold');
    doc.setFillColor(79, 70, 229);
    doc.rect(0, 0, 210, 40, 'F');
    doc.setTextColor(255, 255, 255);
    doc.text('Servo Finanças', 20, 25);
    doc.setFontSize(14);
    doc.text('Guia Completo de Uso', 20, 35);
    y = 50;

    // Conteúdo do guia
    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    y = addText('🎯 Como Usar o Aplicativo', 20, y);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    y = addText('1. Faça login com sua conta Google', 25, y);
    y = addText('2. Crie categorias para organizar suas despesas e receitas', 25, y);
    y = addText('3. Adicione transações usando o botão + ou comandos de voz', 25, y);
    y = addText('4. Configure despesas recorrentes para pagamentos fixos', 25, y);
    y = addText('5. Monitore seu saldo e gastos no dashboard', 25, y);
    y += 10;

    doc.setFontSize(12);
    doc.setFont('helvetica', 'bold');
    y = addText('🎤 Comandos de Voz Disponíveis', 20, y);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    y = addText('• "gastei 50 reais no supermercado em alimentação"', 25, y);
    y = addText('• "recebi 2000 de salário em rendimentos"', 25, y);
    y = addText('• "criar categoria alimentação despesa 500"', 25, y);
    y = addText('• "qual meu saldo"', 25, y);
    y = addText('• "mostrar transações"', 25, y);
    y += 10;

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  y = addText('📊 Funcionalidades Principais', 20, y);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  y = addText('• Dashboard com resumo financeiro', 25, y);
  y = addText('• Gestão de transações e categorias', 25, y);
  y = addText('• Sistema de despesas recorrentes', 25, y);
  y = addText('• Alertas de limite de categoria', 25, y);
  y = addText('• Backup e exportação de dados', 25, y);
  y = addText('• Interface responsiva para mobile', 25, y);
  y += 10;

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  y = addText('💾 Backup e Exportação', 20, y);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  y = addText('• Exportação em JSON para backup completo', 25, y);
  y = addText('• Exportação em Excel para relatórios', 25, y);
  y = addText('• Exportação em PDF para documentação', 25, y);
  y = addText('• Restauração de dados de backup', 25, y);
  y += 10;

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  y = addText('🔧 Suporte e Contato', 20, y);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  y = addText('Para dúvidas ou problemas:', 25, y);
  y = addText('• Verifique os logs do console (F12)', 30, y);
  y = addText('• Teste em diferentes navegadores', 30, y);
  y = addText('• Consulte a documentação técnica', 30, y);
  // Garantir leitura de y para satisfazer o linter (no-unused-vars)
  if (y) { /* noop: posição final Y */ }

    doc.save('guia-servo-tech-financas.pdf');

    if (window.Snackbar) {
      window.Snackbar({
        message: '✅ Guia PDF exportado com sucesso!',
        type: 'success'
      });
    }
  } catch (error) {
    console.error('❌ Erro ao exportar guia PDF:', error);
    if (window.Snackbar) {
      window.Snackbar({
        message: 'Erro ao exportar guia PDF: ' + error.message,
        type: 'error'
      });
    } else {
      showMessageModal({ title: 'Exportação', variant: 'error', message: 'Erro ao exportar guia PDF: ' + error.message });
    }
  }
}

export function showExportOptions() {
  try { window.exportToCSV = exportToCSV; } catch {}
  console.log('🔍 showExportOptions chamada');
  import('@ui/index.js').then(({ Modal }) => {
    Modal({
      title: '📤 Opções de Exportação',
      content: `
        <div class="space-y-4">
          <button onclick="window.downloadBackup && window.downloadBackup()" class="w-full u-btn u-btn--primary">
            <span class="icon-standard">💾</span>
            Backup JSON Completo
          </button>
          <button onclick="window.exportToCSV && window.exportToCSV()" class="w-full u-btn u-btn--outline">
            <span class="icon-standard">🧾</span>
            Exportar transações em CSV
          </button>
          <button onclick="window.exportToExcel && window.exportToExcel()" class="w-full u-btn u-btn--outline">
            <span class="icon-standard">📊</span>
            Exportar para Excel
          </button>
          <button onclick="window.exportToPDF && window.exportToPDF()" class="w-full u-btn u-btn--outline">
            <span class="icon-standard">📄</span>
            Exportar para PDF
          </button>
          <button onclick="window.exportReadmePDF && window.exportReadmePDF()" class="w-full u-btn u-btn--outline">
            <span class="icon-standard">📖</span>
            Guia de Uso (PDF)
          </button>
        </div>
      `
    });
  }).catch(() => {
    // fallback simples
    showMessageModal({ title: 'Exportação', variant: 'error', message: 'Abra as opções de exportação em Transações.' });
  });
}

// ---------- Backup automático diário (novo; o manual continua igual) ----------
// Uma vez por dia, ao abrir o app com o orçamento carregado, guarda um
// snapshot JSON no próprio aparelho. Dá para baixar em Configurações.
export async function backupAutomaticoSePreciso() {
  try {
    if (typeof window === 'undefined') return null;
    const { deveFazerBackupAutomatico, montarSnapshotBackup,
      CHAVE_BACKUP_AUTO, CHAVE_BACKUP_AUTO_DATA } =
      await import('../busca-metas/buscaMetas.js');
    if (!deveFazerBackupAutomatico(localStorage.getItem(CHAVE_BACKUP_AUTO_DATA))) return null;
    for (let i = 0; i < 30; i++) {
      if (window.appState?.currentUser && window.appState?.currentBudget &&
          Array.isArray(window.appState?.transactions)) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    if (!window.appState?.currentBudget) return null;
    const snapshot = montarSnapshotBackup(window.appState);
    try {
      localStorage.setItem(CHAVE_BACKUP_AUTO, JSON.stringify(snapshot));
    } catch {
      // Sem espaço local: guarda só os lançamentos do orçamento atual.
      const leve = { ...snapshot, transactions: snapshot.transactions.slice(-500) };
      localStorage.setItem(CHAVE_BACKUP_AUTO, JSON.stringify(leve));
    }
    localStorage.setItem(CHAVE_BACKUP_AUTO_DATA, snapshot.geradoEm);
    return snapshot;
  } catch { return null; }
}

export function baixarBackupAutomatico() {
  try {
    const bruto = localStorage.getItem('servo-backup-automatico');
    if (!bruto) return false;
    const blob = new Blob([bruto], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'servo-financas-backup-automatico.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch { return false; }
}
