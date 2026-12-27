// Arquivo de entrada principal da aplicação
// Substitui o app.js gigante com uma versão limpa e modular

import '../css/styles.css';
import '../css/correcao-cabecalhos.css';
import '../css/correcao-transacoes-categorias.css';
import '../css/correcao-restante.css';
import '../css/correcao-espacamentos.css';
import '../css/correcao-claro.css';
import '../css/grupo-servo-contatos.css';
import '../css/login-centrado.css';
import '../css/boas-vindas.css';
import '../css/guia.css';
import '../css/saldo-livre.css';
import '../css/fatura.css';
import { bootstrap } from './main.js';
import { logger } from '@core/logger/logger.js';
import { applyThemeSettings, setupThemeToggle } from '@features/theme/ThemeService.js';
import { eventBus } from '@core/events/eventBus.js';
import { installConfirmModalGlobals, showConfirmationModal } from '@features/ui/confirmModal.js';
import { installVisualViewportModalFix } from '@features/ui/visualViewportModal.js';
// Modais de movimentacao carregados junto do app: o clique em editar
// categoria/transacao/recorrente abre direto, sem depender de baixar
// um pedaco novo do codigo na hora (que falhava com cache antigo).
import '@js/showAddCategoryModal.js';
import '@js/showAddRecorrenteModal.js';
import '@js/showAddTransactionModal.js';

// Modal bonito do app no lugar de confirm()/alert() nativos, desde o início.
installConfirmModalGlobals();

// Foto compartilhada do WhatsApp: no iPhone o Atalho abre o app com
// #foto=<base64>; captura já, antes de o roteador forçar o dashboard.
try {
  if (window.location.hash.startsWith('#foto=')) window.__servoFotoHash = window.location.hash;
} catch {}

// Área visível real (iPhone/navegador embutido): 100dvh pode ser maior
// que a área visível com as barras do navegador, empurrando o rodapé
// para abaixo da dobra. Medir o visualViewport (altura --app-height
// E deslocamento --app-offset-top: com o teclado aberto o Safari desloca a área visível) e fixar o shell
// e os modais nela, sem jogar o modal para cima atrás da barra.
installVisualViewportModalFix();

// Inicializar aplicação quando DOM estiver pronto
document.addEventListener('DOMContentLoaded', async () => {
  try {
    logger.info('DOM carregado, iniciando aplicação...');
    // Segurança: garantir que o modal de voz comece fechado e sem eventos
    try {
      const vm = document.getElementById('voice-modal');
      if (vm) {
        vm.style.display = 'none';
        vm.style.pointerEvents = 'none';
        vm.style.background = 'rgba(0, 0, 0, 0)';
        vm.style.backdropFilter = 'blur(0px)';
      }
    } catch {}
    try { document.body.classList.add('mobile-ui'); } catch {}
    // Aplicar tema salvo e modo compacto antes de renderizar para evitar flicker
    try {
      applyThemeSettings();
    } catch (e) {
      logger.warn('Falha ao aplicar configurações de tema iniciais:', e);
    }
    // Aplicar preferências de Snackbar (toasts) salvas
    // Preferências são aplicadas automaticamente ao importar Snackbar.js
    // Garantir rota inicial no Dashboard (antes de qualquer outra configuração)
    try {
      const allowed = new Set(['#/dashboard', '#/transactions', '#/categories', '#/analytics', '#/recorrentes', '#/notifications', '#/settings']);
      const currentRaw = window.location.hash || '';
      const current = currentRaw.split('?')[0];
      // Forçar Dashboard quando: vazio, raiz, desconhecida ou Recorrentes (pedido do usuário)
      if (!current || current === '#' || current === '#/' || !allowed.has(current) || current === '#/recorrentes') {
        window.location.hash = '#/dashboard';
      }
      // Pequena janela de proteção contra redirecionamentos tardios
      if (typeof window !== 'undefined' && window.performance && typeof window.performance.now === 'function') {
        window.__forceDashboardUntil = window.performance.now() + 2500;
      } else {
        window.__forceDashboardUntil = Date.now() + 2500;
      }
    } catch {}
    // Ativar login e observar estado de auth antes do bootstrap
    try {
      const { setupLoginButton, checkAuthState } = await import('@features/index.js');
      setupLoginButton();
      await checkAuthState();
    } catch (authWireErr) {
      logger.warn('Falha ao configurar login/estado de auth:', authWireErr);
    }
    // Boas-vindas do primeiro acesso: ouve app:ready (login novo) e
    // confere também quem já abriu logado com o orçamento recém-criado.
    try {
      const bv = await import('@features/onboarding/boasVindas.js');
      bv.installBoasVindas();
      setTimeout(() => bv.mostrarBoasVindasSePendente(), 900);
    } catch {}
    await bootstrap();
    // Se chegou foto compartilhada (WhatsApp/Atalho), abre a prévia dela.
    import('@features/importacao/fotoComprovante.js')
      .then((mod) => mod.consumirFotoCompartilhada())
      .catch(() => {});
    // Alerta de vencimento próximo, uma vez por dia.
    import('@features/melhorias/melhorias.js')
      .then((mod) => mod.verificarVencimentosAoAbrir())
      .catch(() => {});
    // Backup automático diário no aparelho (uma vez por dia).
    import('@features/backup/BackupService.js')
      .then((mod) => mod.backupAutomaticoSePreciso())
      .catch(() => {});
    // Conectar toggle de tema após bootstrap quando o botão existir
    try {
      setupThemeToggle();
    } catch (e) {
      logger.warn('Falha ao configurar toggle de tema pós-bootstrap:', e);
    }
  } catch (error) {
    logger.error('Erro fatal ao inicializar aplicação:', error);
    // Mostrar erro para o usuário
    document.body.innerHTML = `
      <div style="padding: 2rem; text-align: center; color: #ef4444;">
        <h1>Erro ao carregar aplicação</h1>
        <p>${error.message}</p>
        <button onclick="location.reload()" style="padding: 0.5rem 1rem; background: #3b82f6; color: white; border: none; border-radius: 0.5rem; cursor: pointer;">
          Tentar novamente
        </button>
      </div>
    `;
  }
});

// Configurar PWA apenas em produção para evitar cache conflitando no dev
if (import.meta.env && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' });
      // Novo SW assumiu: recarrega uma vez para o iPhone pegar o CSS novo
      if (navigator.serviceWorker.controller) {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          try {
            if (sessionStorage.getItem('sw-shell-reloaded')) return;
            // Não recarregar no meio do retorno do login com Google.
            if (sessionStorage.getItem('servo-login-redirect-pending')) return;
            sessionStorage.setItem('sw-shell-reloaded','1');
          } catch {}
          window.location.reload();
        }, { once: true });
      }
      try { await registration.update(); } catch {}
      logger.info('Service Worker registrado:', registration.scope);

      // Banner persistente para atualização
      const showUpdateBanner = () => {
        try {
          if (document.getElementById('update-banner')) return;
          const bar = document.createElement('div');
          bar.id = 'update-banner';
          bar.style.position = 'fixed';
          // Respeitar safe-area e aparecer acima do FAB
          bar.style.bottom = 'calc(env(safe-area-inset-bottom, 0px) + 12px)';
          bar.style.left = '12px';
          bar.style.right = '12px';
          // FAB usa z-index 10000; deixe a barra acima
          bar.style.zIndex = '10050';
          bar.style.padding = '10px 12px';
          bar.style.borderRadius = '10px';
          bar.style.boxShadow = '0 6px 24px rgba(0,0,0,0.2)';
          bar.style.display = 'flex';
          bar.style.gap = '10px';
          bar.style.alignItems = 'center';
          bar.style.justifyContent = 'space-between';
          bar.style.background = 'var(--card-bg, #111827)';
          bar.style.color = 'var(--card-fg, #fff)';
          bar.style.pointerEvents = 'auto';
          bar.setAttribute('role', 'status');
          bar.innerHTML = `
            <span style="font-size: 0.9rem;">Nova versão disponível</span>
            <div style="display:flex; gap:8px;">
              <button id="update-apply-btn" class="u-btn u-btn--primary" style="padding:6px 10px;">Atualizar</button>
              <button id="update-settings-btn" class="u-btn u-btn--outline" style="padding:6px 10px;">Detalhes</button>
            </div>
          `;
          document.body.appendChild(bar);
          // Auto-hide de segurança após 90s
          try { setTimeout(() => { const el = document.getElementById('update-banner'); el && el.remove(); }, 90000); } catch {}
          // Ações
          const applyBtn = document.getElementById('update-apply-btn');
          const detailBtn = document.getElementById('update-settings-btn');
          applyBtn?.addEventListener('click', async () => {
            try {
              // Sempre esconder a barra ao tentar aplicar
              try { const el = document.getElementById('update-banner'); el && el.remove(); } catch {}
              // Caminho 1: já há um SW aguardando
              if (registration && registration.waiting) {
                const onCtrl = () => { try { window.location.reload(); } catch {} };
                navigator.serviceWorker.addEventListener('controllerchange', onCtrl, { once: true });
                registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                setTimeout(() => { try { navigator.serviceWorker.removeEventListener('controllerchange', onCtrl); } catch {}; try { window.location.reload(); } catch {} }, 2000);
                return;
              }
              // Caminho 2: forçar update e checar novamente
              try { await registration?.update(); } catch {}
              const latest = await navigator.serviceWorker.getRegistration().catch(() => null);
              if (latest && latest.waiting) {
                const onCtrl = () => { try { window.location.reload(); } catch {} };
                navigator.serviceWorker.addEventListener('controllerchange', onCtrl, { once: true });
                latest.waiting.postMessage({ type: 'SKIP_WAITING' });
                setTimeout(() => { try { navigator.serviceWorker.removeEventListener('controllerchange', onCtrl); } catch {}; try { window.location.reload(); } catch {} }, 2000);
                return;
              }
              // Caminho 3: fallback — recarregar a página (HTML está em network-first)
              window.location.reload();
            } catch {}
          });
          detailBtn?.addEventListener('click', () => {
            try { window.location.hash = '#/settings?section=about'; } catch {}
            // Esconder a barra ao navegar para detalhes
            try { const el = document.getElementById('update-banner'); el && el.remove(); } catch {}
          });
          // Delegação global (fallback) — caso listeners diretos não disparem
          if (!window.__updateBannerDelegated) {
            window.__updateBannerDelegated = true;
            document.addEventListener('click', async (ev) => {
              try {
                const t = ev.target;
                if (!t) return;
                const apply = t.closest && t.closest('#update-apply-btn');
                const details = t.closest && t.closest('#update-settings-btn');
                if (!apply && !details) return;
                ev.preventDefault();
                if (apply) {
                  try { const el = document.getElementById('update-banner'); el && el.remove(); } catch {}
                  try {
                    if (registration && registration.waiting) {
                      const onCtrl = () => { try { window.location.reload(); } catch {} };
                      navigator.serviceWorker.addEventListener('controllerchange', onCtrl, { once: true });
                      registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                      setTimeout(() => { try { navigator.serviceWorker.removeEventListener('controllerchange', onCtrl); } catch {}; try { window.location.reload(); } catch {} }, 2000);
                      return;
                    }
                    try { await registration?.update(); } catch {}
                    const latest = await navigator.serviceWorker.getRegistration().catch(() => null);
                    if (latest && latest.waiting) {
                      const onCtrl = () => { try { window.location.reload(); } catch {} };
                      navigator.serviceWorker.addEventListener('controllerchange', onCtrl, { once: true });
                      latest.waiting.postMessage({ type: 'SKIP_WAITING' });
                      setTimeout(() => { try { navigator.serviceWorker.removeEventListener('controllerchange', onCtrl); } catch {}; try { window.location.reload(); } catch {} }, 2000);
                      return;
                    }
                    window.location.reload();
                  } catch {}
                } else if (details) {
                  try { window.location.hash = '#/settings?section=about'; } catch {}
                  try { const el = document.getElementById('update-banner'); el && el.remove(); } catch {}
                }
              } catch {}
            }, true);
            // Ocultar ao trocar de rota
            window.addEventListener('hashchange', () => {
              try { const el = document.getElementById('update-banner'); el && el.remove(); } catch {}
            });
          }
        } catch {}
      };
      const hideUpdateBanner = () => {
        try { const el = document.getElementById('update-banner'); if (el) el.remove(); } catch {}
      };

      // Detectar atualização disponível e oferecer refresh
      function promptUpdate() {
        try {
          // Lazy import do Snackbar
          import('@js/ui/Snackbar.js').then(({ Snackbar }) => {
            const action = {
              label: 'Atualizar',
              onClick: () => {
                // Pede para o SW aplicar imediatamente
                if (registration && registration.waiting) {
                  try {
                    // Feedback imediato ao usuário
                    try { Snackbar.show('Aplicando atualização…', 'info', 3000); } catch {}
                    // Recarregar quando o novo SW assumir o controle
                    const onCtrl = () => {
                      try { window.location.reload(); } catch {}
                    };
                    navigator.serviceWorker.addEventListener('controllerchange', onCtrl, { once: true });
                    registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                    // Fallback: se o evento não disparar em ~2s, forçar reload
                    setTimeout(() => {
                      try { navigator.serviceWorker.removeEventListener('controllerchange', onCtrl); } catch {}
                      try { window.location.reload(); } catch {}
                    }, 2000);
                  } catch {
                    // Último recurso
                    setTimeout(() => window.location.reload(), 300);
                  }
                }
              }
            };
            Snackbar.show('Nova versão disponível', 'info', 6000, action);
          }).catch(async () => {
            const atualizar = await showConfirmationModal({
              title: 'Nova versão disponível',
              message: 'Atualizar agora para usar a versão mais nova do Servo Finanças?',
              confirmText: 'Atualizar agora',
              cancelText: 'Depois',
              icon: '🔄',
            });
            if (atualizar) {
              if (registration && registration.waiting) {
                registration.waiting.postMessage({ type: 'SKIP_WAITING' });
              }
              setTimeout(() => window.location.reload(), 300);
            }
          });
        } catch {}
      }

      // Se um novo SW foi instalado e está waiting, marca e sugere atualizar
      if (registration.waiting) {
        try { window.__updateAvailable = true; } catch {}
        try { eventBus.emit('update:available', true); } catch {}
        showUpdateBanner();
        promptUpdate();
      }
      // Ouvir mudanças de estado
      registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker) { return; }
        newWorker.addEventListener('statechange', () => {
          if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
            promptUpdate();
          }
        });
      });

      // Mensagens do SW (ex.: UPDATE_AVAILABLE)
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data && event.data.type === 'UPDATE_AVAILABLE') {
          try { window.__updateAvailable = true; } catch {}
          try { eventBus.emit('update:available', true); } catch {}
          showUpdateBanner();
          promptUpdate();

          // Aplicação automática quando for seguro (aba oculta ou após breve idle)
          const autoApply = () => {
            try {
              if (registration && registration.waiting) {
                const onCtrl = () => { try { window.location.reload(); } catch {} };
                navigator.serviceWorker.addEventListener('controllerchange', onCtrl, { once: true });
                registration.waiting.postMessage({ type: 'SKIP_WAITING' });
                setTimeout(() => { try { navigator.serviceWorker.removeEventListener('controllerchange', onCtrl); } catch {}; try { window.location.reload(); } catch {} }, 2000);
              }
            } catch {}
          };

          // Se a aba estiver oculta, aplica imediatamente em background
          try { if (document.visibilityState === 'hidden') { autoApply(); } } catch {}
          // Caso contrário, agenda um apply suave após 60s de inatividade
          try {
            const idleTimer = setTimeout(() => { autoApply(); }, 60000);
            const cancelIdle = () => { try { clearTimeout(idleTimer); } catch {} };
            window.addEventListener('pointerdown', cancelIdle, { once: true, capture: true });
            window.addEventListener('keydown', cancelIdle, { once: true, capture: true });
          } catch {}
        }
        if (event.data && event.data.type === 'READY') {
          try {
            // Após pronto, solicitar limpeza de cache dinâmico para evitar conteúdo antigo
            if (navigator.serviceWorker.controller) {
              const channel = new MessageChannel();
              navigator.serviceWorker.controller.postMessage({ action: 'clearCache' }, [channel.port2]);
            }
            // Novo SW ativo: limpar indicador de update
            try { window.__updateAvailable = false; } catch {}
            try { eventBus.emit('update:available', false); } catch {}
            hideUpdateBanner();
            // Atualizar status da seção Sobre, se aberta
            try { if (typeof window.updateSwStatus === 'function') { setTimeout(() => window.updateSwStatus(), 50); } } catch {}
          } catch {}
        }
      });

      // Verificação periódica e ao voltar ao app (sem interromper o usuário)
      try {
        const softCheck = async () => { try { await registration.update(); } catch {} };
        // A cada 30 minutos
        const UPDATE_INTERVAL_MS = 30 * 60 * 1000;
        setInterval(softCheck, UPDATE_INTERVAL_MS);
        // Quando a aba volta a ficar visível
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') { softCheck(); }
        });
      } catch {}
    } catch (error) {
      logger.error('Erro ao registrar Service Worker:', error);
    }
  });
}

// Configurar modo offline
window.addEventListener('online', () => {
  logger.info('Aplicação online');
  document.body.classList.remove('offline');
});

window.addEventListener('offline', () => {
  logger.info('Aplicação offline');
  document.body.classList.add('offline');
});

// Configurar modo de compactação inicial
import { applyCompactMode } from '@core/utils/globalUtils.js';
applyCompactMode();

// PWA Install (A2HS) wiring: capture prompt and expose helpers for Settings
try {
  window.deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    try {
      e.preventDefault();
    } catch {}
    try { window.deferredPrompt = e; } catch {}
    try { window.updateInstallButton && window.updateInstallButton(); } catch {}
  });
  window.addEventListener('appinstalled', () => {
    try { window.deferredPrompt = null; } catch {}
    try { window.Snackbar?.({ message: 'App instalado com sucesso', type: 'success' }); } catch {}
    try { window.updateInstallButton && window.updateInstallButton(); } catch {}
  });
  // Global helper used by Settings button
  if (typeof window.installApp !== 'function') {
    window.installApp = async function () {
      try {
        const promptEvent = window.deferredPrompt;
        if (!promptEvent) {
          window.Snackbar?.({ message: 'Instalação não disponível neste momento', type: 'warning' });
          return false;
        }
        promptEvent.prompt();
        const choice = await promptEvent.userChoice.catch(() => ({ outcome: 'dismissed' }));
        if (choice && choice.outcome === 'accepted') {
          window.Snackbar?.({ message: 'Instalação iniciada', type: 'success' });
        } else {
          window.Snackbar?.({ message: 'Instalação cancelada', type: 'info' });
        }
        // Only use prompt once
        try { window.deferredPrompt = null; } catch {}
        try { window.updateInstallButton && window.updateInstallButton(); } catch {}
        return choice?.outcome === 'accepted';
      } catch (err) {
        console.warn('installApp error:', err);
        window.Snackbar?.({ message: 'Falha ao solicitar instalação', type: 'error' });
        return false;
      }
    };
  }
} catch {}
