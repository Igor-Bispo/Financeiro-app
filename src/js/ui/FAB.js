// FAB (Floating Action Button) - Versão Corrigida
// Resolve bugs: conflitos CSS, problemas de estado, event listeners duplicados, z-index e animações

export function FAB() {
  console.log('🔧 Criando FAB corrigido...');

  // Idempotência: garantir apenas uma instância do FAB no DOM
  const existing = document.getElementById('fab-container-main');
  if (existing) {
    try {
      if (typeof existing.cleanup === 'function') {
        existing.cleanup();
      }
    } catch (e) {
      console.warn('⚠️ Erro ao limpar FAB existente:', e);
    }
    try {
      existing.remove();
      console.log('♻️ FAB existente removido antes de criar novo.');
    } catch (e) {
      console.warn('⚠️ Erro ao remover FAB existente:', e);
    }
  }

  // Estado interno do FAB
  let isOpen = false;
  let isAnimating = false;
  // Botão + arrastável (2026-12-26, pedido do Igor Bispo): toque curto
  // abre o menu; arrastar move; ao soltar encosta na lateral mais
  // próxima dentro da área segura e a posição fica lembrada no aparelho.
  const FAB_POS_KEY = 'servo-fab-pos-v2'; // v2: posicao antiga no meio-esquerda cobria texto; volta ao canto
  const FAB_SIZE = 48;
  const FAB_MARGIN = 10;
  const FAB_NAV_CLEAR = 66; // menu inferior (56) + respiro
  const DRAG_THRESHOLD = 8;
  let drag = null;
  let suppressClickUntil = 0;
  let eventListeners = [];
  let fabInstance = null;

  // Container principal
  const fabContainer = createFabContainer();

  // Botão principal
  const mainButton = createMainButton();

  // Container de ações
  const actionsContainer = createActionsContainer();

  // Menu Adicionar do botão flutuante +: desenho seguro em 2 toques.
  // O + NÃO abre Despesa direto (esconderia Receita/foto/voz e geraria
  // lançamento errado por toque acidental): 1º toque abre este menu com
  // Despesa primeiro, 2º toque em Despesa abre o modal já com o valor
  // focado. Todas as opções continuam visíveis, nenhuma escondida.
  const botoesAdicionar = [
    { id: 'fab-despesa', text: 'Despesa', icon: '💸', color: 'var(--danger-color, #e5484d)', action: () => handleTransactionClick('despesa') },
    { id: 'fab-receita', text: 'Receita', icon: '💰', color: 'var(--success-color)', action: () => handleTransactionClick('receita') },
    { id: 'fab-foto-pdf', text: 'Adicionar foto/PDF', icon: '📸', color: 'var(--primary-color)', action: handleFotoPdfClick },
    { id: 'fab-colar-whatsapp', text: 'Colar do WhatsApp', icon: '📋', color: 'var(--primary-color)', action: handleColarWhatsappClick },
    { id: 'fab-extrato', text: 'Importar OFX/CSV', icon: '📥', color: 'var(--secondary-color)', action: handleExtratoClick },
    { id: 'fab-recorrente', text: 'Recorrente', icon: '🔄', color: 'var(--secondary-color)', action: handleRecorrenteClick },
    { id: 'fab-voice', text: 'Voz', icon: '🎤', color: 'var(--success-color)', action: handleVoiceClick },
    { id: 'fab-ia-texto', text: 'Lançar por texto (IA)', icon: '🤖', color: 'var(--primary-color)', action: handleIaTextoClick }
  ];
  botoesAdicionar.forEach((cfg) => actionsContainer.appendChild(createActionButton(cfg)));

  // Montar estrutura
  fabContainer.appendChild(actionsContainer);
  fabContainer.appendChild(mainButton);

  // Configurar event listeners
  setupEventListeners();

  // Armazenar instância para limpeza
  fabInstance = {
    container: fabContainer,
    mainButton,
    actionsContainer,
    cleanup: cleanup
  };

  console.log('✅ FAB corrigido criado com sucesso');
  return fabContainer;

  // ===== FUNÇÕES INTERNAS =====

  function createFabContainer() {
    const container = document.createElement('div');
    container.id = 'fab-container-main';
    container.className = 'fab-container-refactored';

    // Estilos inline para evitar conflitos
    container.style.cssText = `
      position: fixed !important;
      bottom: calc(64px + env(safe-area-inset-bottom, 0px)) !important;
      right: 12px !important;
      z-index: 9999 !important;
      display: flex !important;
      flex-direction: column !important;
      align-items: flex-end !important;
      gap: 8px !important;
      pointer-events: auto !important;
      overflow: visible !important;
      visibility: visible !important;
      opacity: 1 !important;
      transform: none !important;
      max-width: 230px !important;
      max-height: none !important;
    `;

    return container;
  }

  function createMainButton() {
    const button = document.createElement('button');
    button.id = 'fab-main';
    button.innerHTML = '<span class="fab-main-icon" aria-hidden="true">+</span>';
    button.type = 'button';
    button.setAttribute('aria-label', 'Adicionar. Toque para abrir, arraste para mover o botão.');
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');

    // Estilos inline para evitar conflitos, usando variáveis CSS do tema
    button.style.cssText = `
      width: 56px !important;
      height: 56px !important;
      border-radius: 50% !important;
      background: linear-gradient(135deg, var(--primary-color), var(--secondary-color)) !important;
      color: white !important;
      border: none !important;
      font-size: 28px !important;
      font-weight: 700 !important;
      cursor: pointer !important;
      display: flex !important;
      align-items: center !important;
      justify-content: center !important;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2) !important;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
      z-index: 10000 !important;
      min-width: 56px !important;
      min-height: 56px !important;
      touch-action: none !important;
      -webkit-tap-highlight-color: transparent !important;
      user-select: none !important;
      -webkit-user-select: none !important;
      outline: none !important;
      position: relative !important;
      cursor: grab !important;
      transform: rotate(0deg) !important;
    `;

    // Hover effects
    const hoverEffect = () => {
      if (!isOpen && !isAnimating) {
        button.style.transform = 'rotate(0deg)';
        button.style.boxShadow = '0 6px 20px rgba(0, 0, 0, 0.3)';
      }
    };

    const leaveEffect = () => {
      if (!isOpen && !isAnimating) {
        button.style.transform = 'rotate(0deg)';
        button.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.2)';
      }
    };

    button.addEventListener('mouseenter', hoverEffect);
    button.addEventListener('mouseleave', leaveEffect);
    button.addEventListener('touchstart', hoverEffect);
    button.addEventListener('touchend', leaveEffect);

    // Armazenar listeners para limpeza
    eventListeners.push(
      { element: button, type: 'mouseenter', handler: hoverEffect },
      { element: button, type: 'mouseleave', handler: leaveEffect },
      { element: button, type: 'touchstart', handler: hoverEffect },
      { element: button, type: 'touchend', handler: leaveEffect }
    );

    return button;
  }

  function createActionsContainer() {
    const container = document.createElement('div');
    container.id = 'fab-actions';
    container.setAttribute('role', 'menu');
    container.setAttribute('aria-label', 'Adicionar');

    // Estilos inline para evitar conflitos
    container.style.cssText = `
      display: none !important;
      flex-direction: column !important;
      gap: 8px !important;
      z-index: 9999 !important;
      margin-bottom: 0 !important;
      overflow: visible !important;
      opacity: 0 !important;
      transform: translateY(20px) !important;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1) !important;
      visibility: hidden !important;
      position: fixed !important;
      left: 8px !important;
      top: 8px !important;
      width: max-content !important;
      pointer-events: none !important;
      max-height: none !important;
      max-width: 230px !important;
    `;

    return container;
  }

  function createActionButton({ id, text, icon, color, action }) {
    const button = document.createElement('button');
    button.id = id;
    button.innerHTML = `${icon} ${text}`;
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    button.setAttribute('aria-label', text);

    // Estilos inline para evitar conflitos, usando variáveis CSS do tema
    button.style.cssText = `
      background: linear-gradient(135deg, ${color}, ${adjustColor(color, -20)}) !important;
      color: var(--text-white) !important;
      padding: 0 14px !important;
      border-radius: 12px !important;
      border: none !important;
      font-size: 14px !important;
      font-weight: 700 !important;
      cursor: pointer !important;
      display: flex !important;
      align-items: center !important;
      justify-content: flex-start !important;
      gap: 8px !important;
      height: 44px !important;
      min-height: 44px !important;
      min-width: 196px !important;
      max-width: 220px !important;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2) !important;
      transition: all var(--transition-normal) !important;
      z-index: 10000 !important;
      white-space: nowrap !important;
      flex-shrink: 0 !important;
      touch-action: manipulation !important;
      -webkit-tap-highlight-color: transparent !important;
      user-select: none !important;
      outline: none !important;
      position: relative !important;
      transform: scale(1) !important;
    `;

    // Hover effects usando variáveis CSS do tema
    const hoverEffect = () => {
      if (!isAnimating) {
        button.style.transform = 'scale(1)';
        button.style.boxShadow = '0 6px 20px rgba(0, 0, 0, 0.3)';
      }
    };

    const leaveEffect = () => {
      if (!isAnimating) {
        button.style.transform = 'scale(1)';
        button.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.2)';
      }
    };

    button.addEventListener('mouseenter', hoverEffect);
    button.addEventListener('mouseleave', leaveEffect);
    button.addEventListener('touchstart', hoverEffect);
    button.addEventListener('touchend', leaveEffect);

    // Click handler
    const clickHandler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      console.log(`🔧 Botão ${id} clicado!`);

      // Verificar se a função está disponível antes de fechar o FAB
      let functionAvailable = false;
      try {
        if (action) {
          action();
          functionAvailable = true;
        }
      } catch (error) {
        console.error(`❌ Erro ao executar ação do botão ${id}:`, error);
        showError(`Erro ao executar ${text}`);
      }

      // Fechar FAB apenas se a função foi executada com sucesso
      if (functionAvailable) {
        closeFAB();
      }
    };

    button.addEventListener('click', clickHandler);

    // Armazenar listeners para limpeza
    eventListeners.push(
      { element: button, type: 'mouseenter', handler: hoverEffect },
      { element: button, type: 'mouseleave', handler: leaveEffect },
      { element: button, type: 'touchstart', handler: hoverEffect },
      { element: button, type: 'touchend', handler: leaveEffect },
      { element: button, type: 'click', handler: clickHandler }
    );

    return button;
  }

  function setupEventListeners() {
    // Toggle FAB
    const toggleHandler = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() < suppressClickUntil) return;
      // detail 0 = ativação por teclado: foca a 1ª opção (Despesa)
      toggleFAB(e.detail === 0);
    };

    mainButton.addEventListener('click', toggleHandler);
    eventListeners.push({ element: mainButton, type: 'click', handler: toggleHandler });

    // Arrasto com Pointer Events: limiar de 8px separa toque de arrasto,
    // então toque curto continua abrindo o menu e arrastar não abre.
    const onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const rect = mainButton.getBoundingClientRect();
      drag = {
        id: e.pointerId, startX: e.clientX, startY: e.clientY,
        dx: e.clientX - rect.left, dy: e.clientY - rect.top,
        moved: false
      };
    };
    const onPointerMove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
      if (!drag.moved && dist < DRAG_THRESHOLD) return;
      if (!drag.moved) {
        drag.moved = true;
        if (isOpen) closeFAB();
        fabContainer.classList.add('fab-dragging');
        try { mainButton.setPointerCapture(e.pointerId); } catch {}
      }
      e.preventDefault();
      placeFab(e.clientX - drag.dx, e.clientY - drag.dy);
    };
    const onPointerUp = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const wasDrag = drag.moved;
      drag = null;
      fabContainer.classList.remove('fab-dragging');
      if (!wasDrag) return;
      suppressClickUntil = Date.now() + 350;
      snapFab();
    };
    mainButton.addEventListener('pointerdown', onPointerDown);
    mainButton.addEventListener('pointermove', onPointerMove);
    mainButton.addEventListener('pointerup', onPointerUp);
    mainButton.addEventListener('pointercancel', onPointerUp);
    eventListeners.push(
      { element: mainButton, type: 'pointerdown', handler: onPointerDown },
      { element: mainButton, type: 'pointermove', handler: onPointerMove },
      { element: mainButton, type: 'pointerup', handler: onPointerUp },
      { element: mainButton, type: 'pointercancel', handler: onPointerUp }
    );

    // Posição lembrada + reajuste ao girar/redimensionar a tela
    applySavedFabPos();
    const onResize = () => { applySavedFabPos(); if (isOpen) positionMenu(); };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    eventListeners.push(
      { element: window, type: 'resize', handler: onResize },
      { element: window, type: 'orientationchange', handler: onResize }
    );

    // Fechar ao clicar fora
    const outsideClickHandler = (e) => {
      if (!fabContainer.contains(e.target) && isOpen) {
        closeFAB();
      }
    };

    document.addEventListener('click', outsideClickHandler);
    eventListeners.push({ element: document, type: 'click', handler: outsideClickHandler });

    // Fechar com ESC
    const escapeHandler = (e) => {
      if (e.key === 'Escape' && isOpen) {
        closeFAB();
      }
    };

    document.addEventListener('keydown', escapeHandler);
    eventListeners.push({ element: document, type: 'keydown', handler: escapeHandler });

    // Prevenir propagação de eventos do container
    fabContainer.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    eventListeners.push({ element: fabContainer, type: 'click', handler: (e) => e.stopPropagation() });
  }

  function fabViewport() {
    const vv = window.visualViewport;
    return {
      w: (vv && vv.width) || window.innerWidth || 390,
      h: (vv && vv.height) || window.innerHeight || 844
    };
  }

  function fabLimits() {
    const { w, h } = fabViewport();
    return {
      minX: FAB_MARGIN,
      maxX: Math.max(FAB_MARGIN, w - FAB_SIZE - FAB_MARGIN),
      minY: FAB_MARGIN,
      maxY: Math.max(FAB_MARGIN, h - FAB_NAV_CLEAR - FAB_SIZE)
    };
  }

  // Posiciona o container por left/top (menu acompanha o botão) e
  // decide se o menu abre para cima ou para baixo e alinhado a qual lado.
  function placeFab(x, y) {
    const lim = fabLimits();
    const cx = Math.min(Math.max(x, lim.minX), lim.maxX);
    const cy = Math.min(Math.max(y, lim.minY), lim.maxY);
    fabContainer.style.setProperty('left', cx + 'px', 'important');
    fabContainer.style.setProperty('top', cy + 'px', 'important');
    fabContainer.style.setProperty('right', 'auto', 'important');
    fabContainer.style.setProperty('bottom', 'auto', 'important');
    const { w } = fabViewport();
    const onLeft = cx + FAB_SIZE / 2 < w / 2;
    if (isOpen) positionMenu();
    return { x: cx, y: cy, onLeft };
  }

  // Menu ancorado ao botão e sempre inteiro na tela (2026-12-26):
  // fora do fluxo do container, posição calculada do retângulo real
  // do botão e do tamanho real do menu, com clamp final x/y.
  function positionMenu() {
    const btn = mainButton.getBoundingClientRect();
    const menuW = actionsContainer.offsetWidth || 220;
    const menuH = actionsContainer.offsetHeight || 384;
    const { w, h } = fabViewport();
    const GAP = 10, EDGE = 8;
    const bottomLimit = h - FAB_NAV_CLEAR;
    const onLeft = btn.left + btn.width / 2 < w / 2;
    let x = onLeft ? btn.left : btn.right - menuW;
    x = Math.min(Math.max(x, EDGE), Math.max(EDGE, w - menuW - EDGE));
    const fitsAbove = btn.top - GAP - menuH >= EDGE;
    const fitsBelow = btn.bottom + GAP + menuH <= bottomLimit;
    let y = (fitsAbove || !fitsBelow) ? btn.top - GAP - menuH : btn.bottom + GAP;
    y = Math.min(Math.max(y, EDGE), Math.max(EDGE, bottomLimit - menuH));
    actionsContainer.style.setProperty('left', x + 'px', 'important');
    actionsContainer.style.setProperty('top', y + 'px', 'important');
    actionsContainer.style.setProperty('right', 'auto', 'important');
    actionsContainer.style.setProperty('bottom', 'auto', 'important');
    return { x, y, menuW, menuH };
  }

  function snapFab() {
    const rect = mainButton.getBoundingClientRect();
    const lim = fabLimits();
    const { w, h } = fabViewport();
    const onLeft = rect.left + FAB_SIZE / 2 < w / 2;
    fabContainer.classList.add('fab-snapping');
    const pos = placeFab(onLeft ? lim.minX : lim.maxX, rect.top);
    setTimeout(() => fabContainer.classList.remove('fab-snapping'), 220);
    try {
      const span = Math.max(1, lim.maxY - lim.minY);
      localStorage.setItem(FAB_POS_KEY, JSON.stringify({
        side: onLeft ? 'left' : 'right',
        yRatio: Math.min(1, Math.max(0, (pos.y - lim.minY) / span))
      }));
    } catch {}
  }

  function applySavedFabPos() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(FAB_POS_KEY) || 'null'); } catch {}
    if (!saved || (saved.side !== 'left' && saved.side !== 'right')) return;
    const lim = fabLimits();
    const ratio = Math.min(1, Math.max(0, Number(saved.yRatio) || 0));
    placeFab(saved.side === 'left' ? lim.minX : lim.maxX, lim.minY + ratio * (lim.maxY - lim.minY));
  }

  function toggleFAB(focarPrimeiraOpcao = false) {
    if (isAnimating) {
      console.log('⚠️ FAB está animando, ignorando clique');
      return;
    }

    isAnimating = true;
    console.log('🔧 Alternando FAB:', isOpen ? 'Fechando' : 'Abrindo');

    if (!isOpen) {
      openFAB(focarPrimeiraOpcao);
    } else {
      closeFAB();
    }
  }

  function openFAB(focarPrimeiraOpcao = false) {
    console.log('🔧 Abrindo FAB...');

    // Mostrar container de ações
    actionsContainer.style.setProperty('display', 'flex', 'important');
    positionMenu();
    actionsContainer.style.visibility = 'visible';
    actionsContainer.style.pointerEvents = 'auto';
    actionsContainer.style.opacity = '0';
    actionsContainer.style.transform = 'translateY(20px)';

    // Animar entrada dos botões
    requestAnimationFrame(() => {
      actionsContainer.style.transition = 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
      actionsContainer.style.opacity = '1';
      actionsContainer.style.transform = 'translateY(0)';
    });

    // Rotacionar botão principal
    mainButton.querySelector('.fab-main-icon')?.style.setProperty('transform','rotate(45deg)');

    isOpen = true;
    mainButton.setAttribute('aria-expanded', 'true');
    if (focarPrimeiraOpcao) {
      try { actionsContainer.querySelector('#fab-despesa')?.focus({ preventScroll: true }); } catch {}
    }

    setTimeout(() => {
      isAnimating = false;
    }, 300);
  }

  function closeFAB() {
    console.log('🔧 Fechando FAB...');

    // Animar saída dos botões
    actionsContainer.style.transition = 'all 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
    actionsContainer.style.opacity = '0';
    actionsContainer.style.transform = 'translateY(20px)';
    actionsContainer.style.pointerEvents = 'none';

    // Rotacionar botão principal de volta
    mainButton.querySelector('.fab-main-icon')?.style.setProperty('transform','rotate(0deg)');

    isOpen = false;
    mainButton.setAttribute('aria-expanded', 'false');

    setTimeout(() => {
      actionsContainer.style.display = 'none';
      actionsContainer.style.visibility = 'hidden';
      isAnimating = false;
    }, 300);
  }

  // Função para limpar event listeners
  function cleanup() {
    console.log('🧹 Limpando event listeners do FAB...');
    eventListeners.forEach(({ element, type, handler }) => {
      try {
        element.removeEventListener(type, handler);
      } catch (error) {
        console.warn('⚠️ Erro ao remover event listener:', error);
      }
    });
    eventListeners = [];

    // Resetar estado
    isOpen = false;
    isAnimating = false;

    console.log('✅ Event listeners do FAB limpos');
  }

  // Expor função de limpeza
  fabContainer.cleanup = cleanup;
  fabContainer.fabInstance = fabInstance;

  return fabContainer;
}

// ===== FUNÇÕES AUXILIARES =====

function adjustColor(color, amount) {
  // Se for uma variável CSS, retornar a variável secundária correspondente
  if (color.startsWith('var(--primary-color)')) {
    return 'var(--secondary-color)';
  } else if (color.startsWith('var(--secondary-color)')) {
    return 'var(--primary-color)';
  } else if (color.startsWith('var(--success-color)')) {
    // Para a cor de sucesso, escurecemos um pouco
    return 'var(--success-color)';
  } else if (color.startsWith('var(')) {
    // Para outras variáveis, retornamos a mesma
    return color;
  }

  // Para cores hexadecimais, usamos o método original
  const hex = color.replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(hex.substr(0, 2), 16) + amount));
  const g = Math.max(0, Math.min(255, parseInt(hex.substr(2, 2), 16) + amount));
  const b = Math.max(0, Math.min(255, parseInt(hex.substr(4, 2), 16) + amount));
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

// ===== HANDLERS PARA AS AÇÕES =====

function handleTransactionClick(tipo = 'despesa') {
  console.log('🔧 Executando ação: Adicionar', tipo);

  if (typeof window.showAddTransactionModal === 'function') {
    try {
      window.showAddTransactionModal({ tipo });
      return true; // Indica sucesso
    } catch (error) {
      console.error('❌ Erro ao executar showAddTransactionModal:', error);
      showError('Erro ao abrir modal de transação');
      return false;
    }
  } else {
    console.warn('⚠️ Função showAddTransactionModal não disponível');
    showError('Modal de transação não disponível. Tente recarregar a página.');
    return false;
  }
}

async function handleFotoPdfClick() {
  try {
    const mod = await import('../../features/importacao/fotoComprovante.js');
    await mod.abrirDespesaPorFoto();
    return true;
  } catch (e) { showError(e?.message || 'Não consegui abrir a foto ou o PDF. Tente de novo.'); return false; }
}

async function handleColarWhatsappClick() {
  try {
    const mod = await import('../../features/importacao/fotoComprovante.js');
    await mod.abrirDespesaPorFotoColada();
    return true;
  } catch (e) { showError(e?.message || 'Não consegui colar. Copie a foto no WhatsApp e tente de novo.'); return false; }
}

async function handleExtratoClick() {
  try {
    const mod = await import('../../features/importacao/extratoImport.js');
    await mod.abrirImportacaoExtrato();
    return true;
  } catch (e) { showError(e?.message || 'Não consegui abrir a importação do extrato. Tente de novo.'); return false; }
}

function handleRecorrenteClick() {
  console.log('🔧 Executando ação: Nova Recorrente');

  // Verificar se a função está disponível
  if (typeof window.showAddRecorrenteModal === 'function') {
    console.log('✅ Função showAddRecorrenteModal encontrada');
    try {
      window.showAddRecorrenteModal();
      return true; // Indica sucesso
    } catch (error) {
      console.error('❌ Erro ao executar showAddRecorrenteModal:', error);
      showError('Erro ao abrir modal de recorrente');
      return false;
    }
  } else {
    console.warn('⚠️ Função showAddRecorrenteModal não disponível');
    showError('Modal de recorrente não disponível. Tente recarregar a página.');
    return false;
  }
}

async function handleIaTextoClick() {
  try {
    const mod = await import('../../features/ia-local/iaUi.js');
    await mod.abrirLancamentoPorTexto();
    return true;
  } catch (e) { showError(e?.message || 'Não consegui abrir o lançamento por texto.'); return false; }
}

function handleVoiceClick() {
  console.log('🔧 Executando ação: Voz');

  // Verificar se a função está disponível; caso não esteja, carregar dinamicamente o serviço de voz
  const invoke = async () => {
    if (typeof window.openVoiceModal === 'function') {
      console.log('✅ Função openVoiceModal encontrada');
      await window.openVoiceModal();
      return true;
    }
    // Tentar carregar do novo serviço de voz
    try {
      console.log('ℹ️ Carregando serviço de voz sob demanda...');
      const mod = await import('@features/voice/VoiceService.js');
      if (typeof mod.openVoiceModal === 'function') {
        // Cachear globalmente para próximas chamadas
        window.openVoiceModal = mod.openVoiceModal;
        await mod.openVoiceModal();
        return true;
      }
    } catch (e) {
      console.warn('⚠️ Falha ao carregar VoiceService:', e);
    }
    // Tentativa alternativa: VoiceSystem legado
    try {
      const vs = await import('./VoiceSystem.js');
      if (typeof window.openVoiceModal === 'function') {
        await window.openVoiceModal();
        return true;
      }
      if (vs && typeof vs.VoiceSystem === 'function') {
        // Inicializar e abrir rapidamente
        const sys = new vs.VoiceSystem();
        await sys.start('transaction');
        return true;
      }
    } catch {}
    return false;
  };

  return invoke().then((ok) => {
    if (!ok) {
      console.warn('⚠️ Função openVoiceModal não disponível');
      showError('Funcionalidade de voz não disponível. Tente recarregar a página.');
    }
    return ok;
  }).catch((error) => {
    console.error('❌ Erro ao abrir modal de voz:', error);
    showError('Erro ao abrir modal de voz');
    return false;
  });
}

function showError(message) {
  console.error('❌ Erro no FAB:', message);

  // Tentar usar Snackbar primeiro
  if (window.Snackbar && typeof window.Snackbar.show === 'function') {
    try {
      window.Snackbar.show(message, 'error');
      return;
    } catch (error) {
      console.warn('⚠️ Erro ao usar Snackbar:', error);
    }
  }

  // Fallback para o modal bonito do app
  if (typeof window.servoAlert === 'function') {
    window.servoAlert({ title: 'Algo não deu certo', variant: 'error', message });
  } else {
    console.error('Nenhum sistema de notificação disponível');
  }
}

// ===== FUNÇÕES GLOBAIS PARA CONTROLE EXTERNO =====

let currentFAB = null;

window.toggleFAB = function() {
  const fabContainer = document.getElementById('fab-container-main');
  if (fabContainer) {
    const mainButton = fabContainer.querySelector('#fab-main');
    if (mainButton) {
      mainButton.click();
    }
  }
};

window.closeFAB = function() {
  const mainButton = document.querySelector('#fab-container-main #fab-main');
  if (mainButton && mainButton.getAttribute('aria-expanded') === 'true') mainButton.click();
};

window.openFAB = function() {
  const mainButton = document.querySelector('#fab-container-main #fab-main');
  if (mainButton && mainButton.getAttribute('aria-expanded') !== 'true') mainButton.click();
};

window.cleanupFAB = function() {
  if (currentFAB && currentFAB.cleanup) {
    currentFAB.cleanup();
    currentFAB = null;
  }
};

// Função para verificar estado do FAB
window.checkFABState = function() {
  const fabContainer = document.getElementById('fab-container-main');
  const fabActions = document.getElementById('fab-actions');
  const fabMain = document.getElementById('fab-main');

  console.log('🔍 Estado do FAB:');
  console.log('  - Container:', !!fabContainer);
  console.log('  - Actions:', !!fabActions);
  console.log('  - Main button:', !!fabMain);

  if (fabContainer && fabActions && fabMain) {
    const actionsDisplay = fabActions.style.display;
    const mainTransform = fabMain.style.transform;
    console.log('  - Actions display:', actionsDisplay);
    console.log('  - Main transform:', mainTransform);
  }

  return { fabContainer, fabActions, fabMain };
};
