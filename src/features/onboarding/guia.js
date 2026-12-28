import '../../css/guia.css';
// Guia "Aprender a usar" (2026-12-27): passo a passo de tudo que o
// app já faz, aberto de Configurações e das boas-vindas.
const TOPICOS = [
  ['🚀 Primeiro acesso', [
    'Entre com sua conta Google, escolhendo a conta na tela do Google.',
    'Se você ainda não tinha orçamento, o app cria sozinho o “Orçamento Principal”. Não precisa criar nada para começar.',
    'Seus dados são só seus: só vê seu orçamento quem você convidar e aprovar.',
  ]],
  ['➕ Lançar despesa ou receita', [
    'Toque no botão + (pode arrastar ele para onde quiser na tela).',
    'Escolha Despesa ou Receita e preencha valor, descrição, categoria e data. Confira e salve.',
    'Ou toque em “Falar ou escrever”: fale ou escreva “gastei 50 no mercado ontem no Pix”, confira a prévia tocando nos campos para corrigir e salve ali mesmo. Errou depois? No aviso aparece Desfazer.',
    'Na prévia dá para corrigir falando ou escrevendo: “não foi 60”, “troca para ontem”, “no Pix”, “em 3x”. “Mais detalhes” abre o formulário completo.',
    'Errou um lançamento salvo? Na aba Transações, toque nele para editar ou excluir.',
  ]],
  ['📷 Foto, PDF ou colar do WhatsApp', [
    'Toque no + e escolha “Adicionar foto/PDF” ou “Colar do WhatsApp”.',
    'O app lê o comprovante no seu aparelho e monta a prévia.',
    'Confira valor, descrição e categoria. Nada salva antes de você confirmar.',
    'Na prévia, escolha À vista, Parcelada ou Recorrente.',
  ]],
  ['💳 À vista, parcelada ou recorrente', [
    'À vista: um lançamento só, na data escolhida.',
    'Parcelada: informe em quantas vezes e se o valor é o total ou o de cada parcela. O app lança mês a mês e acaba na última parcela.',
    'Recorrente: ligue o botão “Recorrente ativa” para contas que se repetem todo mês, como aluguel e assinaturas. Não tem quantidade nem data para acabar.',
    'Para parar uma recorrente, abra a aba Compromissos e toque em desativar: ela para nos próximos meses e o histórico continua.',
    'Na aba Compromissos você vê os cartões no topo e, abaixo, as recorrentes, as parcelas do cartão e o total a pagar no mês.',
  ]],
  ['🗂️ Categorias', [
    'Na aba Categorias, crie categorias do seu jeito, como Mercado, Transporte e Lazer.',
    'Cada lançamento fica numa categoria, e o app aprende as que você mais usa.',
    'Editar ou excluir categoria fica na própria aba Categorias.',
  ]],
  ['💚 Saldo Livre Real: posso gastar hoje?', [
    'Na aba Análise, o Saldo Livre Real mostra completo quanto você pode gastar hoje já reservando o que ainda vai vencer no mês: recorrentes ativas ainda não lançadas, parcelas, vencimentos lançados e a meta de guardar do mês (meta com prazo).',
    'É o livre do orçamento deste mês, não o saldo do banco. Sem entrada futura lançada, o card avisa que não está contando entradas futuras.',
    'A linha do tempo mostra o saldo projetado dia a dia e o dia do aperto: o dia de menor saldo e o que cai nele.',
    'Toque no número para abrir a conta item por item: saldo até hoje, mais entradas futuras, menos reservas, igual ao livre. Recorrente ou parcela já lançada não reserva em dobro.',
    'Em “E se eu gastar?”, digite o valor da compra: o app mostra o novo livre, o novo valor por dia e se estoura o mês ou aperta no caminho, sem salvar nada.',
    'Semáforo: verde é folga, amarelo é atenção (sobra pouco ou aperta no caminho) e vermelho é mês estourado.',
    'Se o mês já está negativo, o card não diz que você pode gastar: ele mostra quanto falta para fechar o mês e quanto recuperar por dia. Nesse caso a meta de guardar pausa neste mês (guardar é escolha, não conta obrigatória), para não piorar o buraco.',
  ]],
  ['💳 Fatura sob controle: cartões e limite livre', [
    'Cadastre cada cartão em Configurações → Cartões: nome, limite, dia de fechamento e dia de vencimento. Dá para editar e excluir depois.',
    'Cartões e metas são sincronizados por orçamento: quem compartilha o orçamento vê os mesmos cartões, as mesmas metas e o mesmo Saldo Livre.',
    'Ao lançar uma despesa, escolha a forma de pagamento e, no crédito, qual cartão. Compra à vista no cartão entra na fatura desse cartão; parcelada já nasce no crédito.',
    'Saldo Livre e Fatura ficam só na aba Análise. Na aba Compromissos, os cartões ficam no topo, com recorrentes e parcelas abaixo.',
    'Fatura atual é o que cai no ciclo aberto: compras desde o fechamento anterior até o próximo fechamento. Compra até o dia do fechamento (inclusive) entra nela; no dia seguinte já é da próxima fatura.',
    'Limite livre real é o limite menos a fatura atual e menos todas as parcelas futuras já lançadas. Se ficar negativo, o comprometido passou do limite.',
    'Melhor dia de comprar é o dia logo após o fechamento: a compra cai na próxima fatura e ganha o ciclo inteiro até vencer. Em Compromissos, simule um valor em “Comprar hoje cai onde?” para ver em qual fatura cai e quantos dias ganha esperando.',
    'O app avisa quando a fatura está para fechar (fecha hoje, amanhã ou em N dias).',
    'Atenção ao estimado: lançamento antigo sem cartão escolhido entra como comprometido estimado, rotulado na tela. Nada aqui cria lançamento nem mexe no seu saldo: é só leitura do que já existe.',
  ]],
  ['📊 Dashboard, análise e metas', [
    'O Dashboard mostra o essencial do mês: entrou, saiu, sobrou, metas e atividade recente.',
    'A aba Análise mostra o Saldo Livre completo, a Fatura sob controle completa e para onde o dinheiro foi, por categoria.',
    'Metas ficam no Dashboard e em Transações: crie uma meta, guarde valores e acompanhe a barra encher.',
  ]],
  ['🔎 Transações: buscar e exportar', [
    'Na aba Transações, use a busca para achar qualquer lançamento, de qualquer mês.',
    'O botão Exportar gera CSV, Excel, PDF ou backup dos seus dados.',
    'Para voltar um backup, use Configurações → Aplicativo → Restaurar backup: o app mostra antes o que vai entrar, pede confirmação, não apaga nada, não duplica o que já existe e não importa membros de outro orçamento.',
    'Guarde o arquivo exportado em lugar seguro: ele tem seus dados financeiros.',
  ]],
  ['🔔 Notificações', [
    'Na aba Notificações chegam os avisos do orçamento compartilhado: lançamento novo, convite e pedido de acesso.',
    'Em Configurações → Notificações você ativa os avisos neste aparelho.',
  ]],
  ['👥 Orçamentos: criar, compartilhar e entrar', [
    'Em Configurações → Orçamentos você cria outro orçamento, renomeia e troca entre eles.',
    'Para compartilhar, convide pelo e-mail da pessoa. Ela aceita o convite e entra.',
    'Também dá para passar o ID do orçamento: a pessoa cola o ID e isso gera um pedido de acesso. Só entra depois que o dono aprovar.',
    'Quem participa vê e lança no mesmo orçamento, e todo mundo é avisado.',
  ]],
  ['🧹 Resetar ou excluir orçamento', [
    'Só o dono do orçamento pode resetar do zero ou excluir, em Configurações → Orçamentos.',
    'O app pede confirmação e o nome do orçamento antes, para ninguém apagar sem querer.',
    'Resetar apaga lançamentos, categorias, recorrentes, metas e cartões, mas mantém o orçamento e as pessoas.',
  ]],
  ['🔐 Biometria e tema', [
    'Em Configurações → Segurança, ative a biometria: depois de 1 minuto sem usar, o app pede Face ID ou digital.',
    'O login continua sendo o Google; a biometria só destrava o aparelho.',
    'Em Configurações → Aparência, escolha tema Claro, Escuro ou Automático (acompanha o celular).',
  ]],
  ['🤖 IA local: o que ela faz', [
    'A interpretação da frase e o aprendizado rodam neste aparelho, grátis e sem baixar modelo pesado. O ditado por voz (microfone do navegador ou do teclado) segue as regras do aparelho/sistema.',
    'No botão + tem “Falar ou escrever”: fale ou escreva, confira a prévia editável (tipo, valor, descrição, data, categoria, pagamento/cartão e à vista/parcelada/recorrente) e salve ali, com Desfazer no aviso.',
    'Ao lançar, ela mostra até 3 sugestões de categoria com o motivo. Se você corrigir, ela aprende neste aparelho; dá para apagar o aprendizado em Configurações → IA local.',
    'Na aba Análise, o resumo tem no máximo 3 linhas. Lançamento suspeito é tocável: Corrigir abre o lançamento, Está correto e Ignorar neste mês dispensam o aviso.',
    'Na foto/PDF, ela confere o comprovante lido e avisa se o valor parece saldo/limite ou duplicado.',
    'Na Análise dá para perguntar sobre o app nas perguntas rápidas ou escrevendo, e abrir o tópico exato deste guia.',
    'Em Configurações → IA local: liga/desliga geral, liga/desliga da voz, o que a IA guarda neste aparelho e apagar aprendizado. Desligada, ela some do botão + e da Análise; o manual continua igual.',
  ]],
  ['🛡️ Suporte Grupo Servo', [
    'No fim de Configurações ficam os contatos do Grupo Servo: suporte no WhatsApp (71) 99200-3106, Instagram @servotechservicos e o site servotechservicos.com.br.',
    'Travou em alguma tela? Chame no WhatsApp que a gente ajuda.',
  ]],
];

export function abrirGuia(topicoTitulo) {
  const aberto = document.getElementById('guia-overlay');
  if (aberto) return aberto; // não empilha guia
  const overlay = document.createElement('div');
  overlay.id = 'guia-overlay';
  overlay.className = 'guia-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'guia-titulo');
  overlay.innerHTML = `
    <div class="guia-card">
      <div class="guia-topo">
        <h2 id="guia-titulo">📚 Aprender a usar</h2>
        <button type="button" class="guia-fechar" id="guia-fechar" aria-label="Fechar guia">✕</button>
      </div>
      <p class="guia-lead">Toque num assunto e siga o passo a passo. Pode voltar aqui quando quiser, em Configurações.</p>
      ${TOPICOS.map(([titulo, passos], i) => `
        <details class="guia-topico" ${i === 0 ? 'open' : ''}>
          <summary>${titulo}</summary>
          <ol>${passos.map((p) => `<li>${p}</li>`).join('')}</ol>
        </details>`).join('')}
      <button type="button" class="guia-voltar" id="guia-voltar">Voltar</button>
    </div>`;
  const focoAnterior = document.activeElement;
  const fechar = () => {
    document.removeEventListener('keydown', onKeyGuia, true);
    overlay.remove();
    try { focoAnterior?.focus?.(); } catch {}
  };
  const onKeyGuia = (e) => { if (e.key === 'Escape' && !document.querySelector('[data-servo-confirm]')) { e.preventDefault(); fechar(); } };
  document.addEventListener('keydown', onKeyGuia, true);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) fechar(); });
  overlay.querySelector('#guia-fechar')?.addEventListener('click', fechar);
  overlay.querySelector('#guia-voltar')?.addEventListener('click', fechar);
  document.body.appendChild(overlay);
  try { overlay.querySelector('#guia-fechar')?.focus(); } catch {}
  overlay.querySelector('.guia-card')?.scrollTo?.(0, 0);
  if (topicoTitulo) {
    const alvo = [...overlay.querySelectorAll('.guia-topico')]
      .find((d) => d.querySelector('summary')?.textContent?.trim() === topicoTitulo);
    if (alvo) {
      overlay.querySelectorAll('.guia-topico').forEach((d) => { d.open = d === alvo; });
      setTimeout(() => alvo.scrollIntoView({ block: 'start' }), 60);
    }
  }
  return overlay;
}
