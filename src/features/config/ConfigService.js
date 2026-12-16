// features/config/ConfigService.js

// Função para configurar botÃµes do header
export function setupHeaderButtons() {
  console.log('ðŸ”§ Configurando botÃµes do header...');

  // Verificar se os elementos existem
  const voiceModal = document.getElementById('voice-modal');

  console.log('ðŸ”§ Elementos encontrados:', {
    voiceModal: !!voiceModal
  });

  // Botão de voz movido para o FAB

  // Botão de tema - configuração removida para evitar duplicação
  // A configuração do tema é feita apenas uma vez na inicialização do app
}

// Função para configurar botÃµes de categoria
export function setupCategoryButtons() {
  console.log('ðŸ”§ Configurando botÃµes de categoria...');

  // Botão de adicionar categoria
  const addCategoryBtn = document.getElementById('add-category-btn');
  if (addCategoryBtn) {
    addCategoryBtn.onclick = () => {
      if (window.showAddCategoryModal) {
        window.showAddCategoryModal();
      } else {
        console.error('âŒ Função showAddCategoryModal não disponível');
      }
    };
    console.log('âœ… Botão de adicionar categoria configurado');
  }

  // Botão de exportar
  const exportBtn = document.getElementById('export-categories-btn');
  if (exportBtn) {
    exportBtn.onclick = () => {
      if (window.showExportOptions) {
        window.showExportOptions();
      } else {
        console.error('âŒ Função showExportOptions não disponível');
      }
    };
    console.log('âœ… Botão de exportar configurado');
  }

  // Botão de backup
  const backupBtn = document.getElementById('backup-categories-btn');
  if (backupBtn) {
    backupBtn.onclick = () => {
      if (window.downloadBackup) {
        window.downloadBackup();
      } else {
        console.error('âŒ Função downloadBackup não disponível');
      }
    };
    console.log('âœ… Botão de backup configurado');
  }
}

// Função para configurar botÃµes de transação
export function setupTransactionButtons() {
  console.log('ðŸ”§ Configurando botÃµes de transação...');
  // In tests or after environment teardown, document may be undefined
  if (typeof document === 'undefined') {
    return;
  }

  // Botão de adicionar transação
  const addTransactionBtn = document.getElementById('add-transaction-btn');
  if (addTransactionBtn) {
    addTransactionBtn.onclick = () => {
      if (window.showAddTransactionModal) {
        window.showAddTransactionModal();
      } else {
        console.error('âŒ Função showAddTransactionModal não disponível');
      }
    };
    console.log('âœ… Botão de adicionar transação configurado');
  }

  // Botão de voz (abre o modal de voz focado em transaçÃµes)
  const voiceBtn = document.getElementById('voice-btn');
  if (voiceBtn && !voiceBtn.dataset.bound) {
    voiceBtn.dataset.bound = '1';
    voiceBtn.onclick = async () => {
      try {
        if (typeof window.openVoiceModal === 'function') {
          await window.openVoiceModal('transaction');
          return;
        }
        // Fallback: carregamento dinâmico do serviço de voz
        const mod = await import('@features/voice/VoiceService.js');
        if (mod && typeof mod.openVoiceModal === 'function') {
          window.openVoiceModal = mod.openVoiceModal; // cachear para próximas
          await mod.openVoiceModal('transaction');
          return;
        }
        console.warn('âš ï¸ openVoiceModal não disponível');
        if (window.Snackbar) { window.Snackbar({ message: 'Recurso de voz indisponível neste dispositivo', type: 'warning' }); }
      } catch (e) {
        console.error('âŒ Falha ao iniciar voz:', e);
        if (window.Snackbar) { window.Snackbar({ message: 'Não foi possível iniciar a captura de voz', type: 'error' }); }
      }
    };
    console.log('âœ… Botão de voz configurado');
  }

  // Botão de exportar transaçÃµes
  const exportTransactionsBtn = document.getElementById('export-transactions-btn');
  if (exportTransactionsBtn) {
    exportTransactionsBtn.onclick = () => {
      if (window.exportToExcel) {
        window.exportToExcel();
      } else {
        console.error('âŒ Função exportToExcel não disponível');
      }
    };
    console.log('âœ… Botão de exportar transaçÃµes configurado');
  }
}

// Função para configurar botÃµes do dashboard
export function setupDashboardButtons() {
  console.log('ðŸ”§ Configurando botÃµes do dashboard...');

  // Botão de adicionar transação rÃ¡pida
  const quickAddBtn = document.getElementById('quick-add-btn');
  if (quickAddBtn) {
    quickAddBtn.onclick = () => {
      if (window.showAddTransactionModal) {
        window.showAddTransactionModal();
      } else {
        console.error('âŒ Função showAddTransactionModal não disponível');
      }
    };
    console.log('âœ… Botão de adicionar transação rÃ¡pida configurado');
  }

  // Botão de configuraçÃµes
  const settingsBtn = document.getElementById('dashboard-settings-btn');
  if (settingsBtn) {
    settingsBtn.onclick = () => {
      window.location.hash = '#/settings';
    };
    console.log('âœ… Botão de configuraçÃµes configurado');
  }
}
