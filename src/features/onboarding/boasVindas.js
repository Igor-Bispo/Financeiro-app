import '../../css/boas-vindas.css';
// Boas-vindas do primeiro acesso (2026-12-27).
// Só aparece quando o "Orçamento Principal" acabou de ser criado
// automaticamente para um usuário novo (flag pendente gravada em
// selectDefaultBudget). Usuário antigo, que já tinha orçamento,
// nunca recebe a flag e nunca vê esta tela.
import { eventBus } from '@core/events/eventBus.js';

const PENDENTE = 'servo-boas-vindas-pendente:';
const VISTA = 'servo-boas-vindas-vista:';

export function marcarBoasVindasPendente(uid) {
  try {
    if (!uid) return;
    if (localStorage.getItem(VISTA + uid)) return;
    localStorage.setItem(PENDENTE + uid, '1');
  } catch {}
}

function uidAtual() {
  try {
    return window.appState?.currentUser?.uid || window.appState?.user?.uid || null;
  } catch { return null; }
}

let mostrando = false;

export function mostrarBoasVindasSePendente() {
  try {
    if (mostrando || document.getElementById('boas-vindas-overlay')) return false;
    const uid = uidAtual();
    if (!uid) return false;
    if (!localStorage.getItem(PENDENTE + uid)) return false;
    if (localStorage.getItem(VISTA + uid)) {
      localStorage.removeItem(PENDENTE + uid);
      return false;
    }
    // Só com o app logado e orçamento na tela; nunca sobre o login.
    if (!window.appState?.currentBudget) return false;

    mostrando = true;
    const overlay = document.createElement('div');
    overlay.id = 'boas-vindas-overlay';
    overlay.className = 'boas-vindas-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'boas-vindas-titulo');
    overlay.innerHTML = `
      <div class="boas-vindas-card">
        <div class="boas-vindas-escudo" aria-hidden="true">🛡️</div>
        <h2 id="boas-vindas-titulo">Bem-vindo ao Servo Finanças!</h2>
        <p class="boas-vindas-lead">Seu orçamento já está pronto: criamos o
          <strong>Orçamento Principal</strong> para você começar agora.</p>
        <ul class="boas-vindas-lista">
          <li><span aria-hidden="true">➕</span><span>Toque no botão <strong>+</strong> para lançar despesas e receitas.</span></li>
          <li><span aria-hidden="true">⚙️</span><span>Em <strong>Configurações → Orçamentos</strong> você pode renomear, criar outro orçamento ou compartilhar com quem quiser.</span></li>
          <li><span aria-hidden="true">🔒</span><span>Seus dados são só seus: só vê o orçamento quem você convidar e aprovar.</span></li>
        </ul>
        <button type="button" class="boas-vindas-comecar" id="boas-vindas-comecar">Começar</button>
        <button type="button" class="boas-vindas-orcamentos" id="boas-vindas-orcamentos">Ver meus orçamentos</button>
        <button type="button" class="boas-vindas-orcamentos" id="boas-vindas-guia">📚 Aprender a usar, passo a passo</button>
      </div>`;

    const fechar = (irParaOrcamentos) => {
      try {
        localStorage.setItem(VISTA + uid, '1');
        localStorage.removeItem(PENDENTE + uid);
      } catch {}
      overlay.remove();
      mostrando = false;
      if (irParaOrcamentos) {
        try { window.location.hash = '#/settings'; } catch {}
      }
    };
    overlay.querySelector('#boas-vindas-comecar')?.addEventListener('click', () => fechar(false));
    overlay.querySelector('#boas-vindas-orcamentos')?.addEventListener('click', () => fechar(true));
    overlay.querySelector('#boas-vindas-guia')?.addEventListener('click', async () => {
      fechar(false);
      try {
        const { abrirGuia } = await import('./guia.js');
        abrirGuia();
      } catch {}
    });
    document.body.appendChild(overlay);
    overlay.querySelector('#boas-vindas-comecar')?.focus?.();
    return true;
  } catch {
    mostrando = false;
    return false;
  }
}

export function installBoasVindas() {
  try {
    eventBus.on('app:ready', () => {
      // Pequena espera para o dashboard terminar de montar atrás.
      setTimeout(() => mostrarBoasVindasSePendente(), 600);
    });
  } catch {}
}
