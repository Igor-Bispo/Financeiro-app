// features/ui/UIService.js
import { eventBus } from '@core/events/eventBus.js';

// Função para renderizar FAB
export function renderFAB() {
  console.log('🔧 Renderizando FAB corrigido...');
  let fabContainer = document.getElementById('fab-container');
  if (!fabContainer) { fabContainer = document.createElement('div'); fabContainer.id = 'fab-container'; fabContainer.className = 'fab-container'; }
  if (fabContainer.parentElement !== document.body) document.body.appendChild(fabContainer);
  fabContainer.style.removeProperty('display'); fabContainer.style.removeProperty('visibility'); fabContainer.style.removeProperty('transform');

  if (!fabContainer) {
    console.error('❌ Container FAB não encontrado');
    return;
  }

  console.log('✅ Container FAB encontrado, criando FAB corrigido...');

  try {
    // Limpar container e event listeners antigos
    if (window.currentFAB && window.currentFAB.cleanup) {
      console.log('🧹 Limpando FAB anterior...');
      window.currentFAB.cleanup();
    }

    fabContainer.innerHTML = '';

    // Criar FAB corrigido
    console.log('🔧 Criando FAB corrigido...');
    import('@js/ui/FAB.js').then(({ FAB }) => {
      const fab = FAB();
      console.log('🔧 FAB corrigido criado:', fab);
      fabContainer.appendChild(fab);
      console.log('🔧 FAB corrigido adicionado ao container');

      // Armazenar referência para limpeza
      window.currentFAB = fab;

      console.log('✅ FAB corrigido criado e adicionado ao DOM');

      // Verificar se o FAB está visível e funcionando
      setTimeout(() => {
        const fabMain = document.getElementById('fab-main');
        const fabContainerMain = document.getElementById('fab-container-main');
        const fabActions = document.getElementById('fab-actions');

        if (fabMain) {
          console.log('✅ FAB principal encontrado e visível');
        } else {
          console.error('❌ FAB principal não encontrado');
        }

        if (fabContainerMain) {
          console.log('✅ Container FAB principal encontrado');
        } else {
          console.error('❌ Container FAB principal não encontrado');
        }

        if (fabActions) {
          console.log('✅ Container de ações FAB encontrado');
        } else {
          console.error('❌ Container de ações FAB não encontrado');
        }

        // Verificar botões de ação
        const transactionBtn = document.getElementById('fab-transaction');
        const recorrenteBtn = document.getElementById('fab-recorrente');
        const voiceBtn = document.getElementById('fab-voice');

        console.log('🔧 Verificando botões de ação:');
        console.log('  - Nova Transação:', !!transactionBtn);
        console.log('  - Nova Recorrente:', !!recorrenteBtn);
        console.log('  - Voz:', !!voiceBtn);

        // Verificar funções globais
        console.log('🔧 Verificando funções globais:');
        console.log('  - showAddTransactionModal:', typeof window.showAddTransactionModal === 'function');
        console.log('  - showAddRecorrenteModal:', typeof window.showAddRecorrenteModal === 'function');
        console.log('  - openVoiceModal:', typeof window.openVoiceModal === 'function');
        console.log('  - Snackbar:', typeof window.Snackbar === 'function');

      }, 300);
    });

  } catch (error) {
    console.error('❌ Erro ao criar FAB corrigido:', error);
  }
}

// Função para renderizar bottom navigation
const BOTTOM_TABS = [
  ['/dashboard','📊','Dash'],['/transactions','💸','Trans'],['/categories','📂','Cat'],
  ['/analytics','📈','Anál.'],['/recorrentes','♻️','Rec'],['/notifications','🔔','Notif'],
  ['/settings','⚙️','Conf']
];
function ensureBottomNavContainer() {
  let bottomNav = document.getElementById('bottom-nav');
  if (!bottomNav) {
    bottomNav = document.createElement('div');
    bottomNav.id = 'bottom-nav';
    bottomNav.className = 'bottom-nav-container';
  }
  // Fora de .app-container/#app-content: nenhum overflow/transform de tela
  // pode prender ou cortar a barra fixa no iOS.
  // Sempre último item do body (flex column): rodapé no fim do fluxo,
  // mesmo se FAB/snackbar/banner foram anexados depois dele.
  document.body.appendChild(bottomNav);
  bottomNav.classList.remove('hidden');
  bottomNav.style.removeProperty('display');
  bottomNav.style.removeProperty('visibility');
  bottomNav.style.removeProperty('opacity');
  bottomNav.style.removeProperty('transform');
  return bottomNav;
}
function fallbackBottomNav(activeRoute) {
  const nav = document.createElement('nav');
  nav.className = 'bottom-nav';
  BOTTOM_TABS.forEach(([route, icon, label]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'nav-btn' + (route === activeRoute ? ' active' : '');
    btn.dataset.route = route;
    btn.setAttribute('aria-label', route === '/settings' ? 'Configurações' : label);
    btn.innerHTML = `<span>${icon}</span><span>${label}</span>`;
    btn.addEventListener('click', () => { window.location.hash = route; });
    nav.appendChild(btn);
  });
  return nav;
}
export function renderBottomNav(activeRoute) {
  const bottomNav = ensureBottomNavContainer();
  const buttons = bottomNav.querySelectorAll('.nav-btn');
  const complete = buttons.length === BOTTOM_TABS.length &&
    BOTTOM_TABS.every(([route]) => bottomNav.querySelector(`[data-route="${route}"]`));
  if (!complete) {
    import('@js/ui/BottomNav.js').then(({ BottomNav }) => {
      bottomNav.innerHTML = '';
      bottomNav.appendChild(BottomNav(activeRoute));
      bottomNav.dataset.activeRoute = activeRoute;
      try { eventBus.emit('notifications:updated', window.appState?.notifications || []); } catch {}
    }).catch(() => {
      bottomNav.innerHTML = '';
      bottomNav.appendChild(fallbackBottomNav(activeRoute));
      bottomNav.dataset.activeRoute = activeRoute;
    });
    return;
  }
  buttons.forEach(btn => btn.classList.toggle('active', btn.dataset.route === activeRoute));
  bottomNav.dataset.activeRoute = activeRoute;
}

// Função para mostrar loading
export function showLoading(show) {
  const loadingElement = document.getElementById('loading');
  if (loadingElement) {
    loadingElement.style.display = show ? 'flex' : 'none';
  }
}

// Função para resetar posição de scroll
export function resetScrollPosition() {
  const mainContent = document.getElementById('app-content');
  if (mainContent) {
    mainContent.scrollTop = 0;
  }
}
