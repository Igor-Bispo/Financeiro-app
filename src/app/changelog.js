// Changelog simples para exibir no modal de "O que mudou"
// Adicione entradas conforme releases forem saindo
export const CHANGELOG = {
  '4.2.8': {
    date: '2025-09-08',
    title: '4.2.8 â€” Atualização instantânea e Recorrentes',
    items: [
      'PWA: â€œVerificar atualizaçÃµesâ€ aplica imediatamente a nova versão (skipWaiting + recarregamento seguro) e caches limitados Ã  versão atual',
      'Service Worker: escopo de cache restrito Ã  versão corrente para evitar conteúdo desatualizado após deploy',
      'Recorrentes (1 parcela): ao efetivar, cria transação no mês correto (dia ajustado) e conta nas métricas do mês mesmo inativa após aplicar',
      'Listas de Recorrentes: itens com início futuro não aparecem em meses anteriores',
      'Fidelidade do mês selecionado em painéis/listas unificada pelo estado global do período'
    ]
  },
  '4.2.7': {
    date: '2025-09-05',
    title: '4.2.7 â€” Categorias e PWA',
    items: [
      'Categorias: Card â€œControle de Categoriasâ€ agora mostra totais agregados â€” Despesas (Limite, Gasto do mês, Saldo) e Receitas (Meta, Recebido do mês, Saldo)',
      'Categorias: Destaque visual para Saldo negativo (badge â€œnegativoâ€ + cor do valor)',
      'ConfiguraçÃµes: â€œO que mudouâ€ exibe no mÃ¡ximo as 5 últimas alteraçÃµes desta versão',
      'PWA: melhorias na barra de atualização (fechamento confiÃ¡vel, botão Detalhes, auto-hide e ocultar ao navegar)',
      'PWA: atualização forçada para testes; Service Worker v4.2.7'
    ]
  },
  '4.2.3': {
    date: '2025-09-04',
    title: '4.2.3 â€” AtualizaçÃµes PWA e Ajustes',
    items: [
      'Atualização PWA sem hard refresh: banner â€œNova versão disponívelâ€ com açÃµes Atualizar/Detalhes',
      'Indicador (ponto) na aba ConfiguraçÃµes quando hÃ¡ atualização disponível',
      'Checagens automÃ¡ticas de atualização (intervalo e ao recuperar foco da aba)',
      'Aplicação automÃ¡tica segura quando a aba estÃ¡ oculta ou após inatividade (~60s)',
      'Data de â€œÃšltima Atualizaçãoâ€ agora dinâmica (mês/ano atuais)',
      'Service Worker versão v4.2.3 para forçar atualização dos clientes'
    ]
  },
  '4.2.2': {
    date: '2025-08-20',
    title: '4.2.2 â€” Estabilidade e UX',
    items: [
      'Melhorias na estabilidade do Service Worker e limpeza de caches antigos',
      'Aprimoramentos de Snackbar e feedbacks de UI'
    ]
  }
};

export function getChangeLog(version) {
  return CHANGELOG[version] || null;
}

export function getLatestChangeLog() {
  const versions = Object.keys(CHANGELOG);
  // Ordena versÃµes semântico simples (assume mesmo major/minor, compara patch)
  versions.sort((a, b) => {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const da = pa[i] || 0;
      const db = pb[i] || 0;
      if (da !== db) return db - da;
    }
    return 0;
  });
  return CHANGELOG[versions[0]];
}
