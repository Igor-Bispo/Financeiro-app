// Card herói + folha de detalhe do Saldo Livre Real no Dashboard.
// Só apresentação: quem calcula é saldoLivre.js (puro e testável) e
// nada aqui grava lançamento — a simulação é só uma conta na tela.
import { simularGasto, parseValor } from './saldoLivre.js';

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]
));

export const fmtBRL = (n) => Number(n || 0).toLocaleString('pt-BR', {
  style: 'currency', currency: 'BRL',
});

const ROTULO_SEMAFORO = {
  verde: '🟢 Folga no mês',
  amarelo: '🟡 Atenção no mês',
  vermelho: '🔴 Mês estourado',
};

function fraseHeroi(r) {
  if (!r.temDados) return 'Sem lançamentos neste mês ainda';
  if (r.livre < 0) return `Faltam ${fmtBRL(Math.abs(r.livre))} para fechar o mês`;
  if (r.livre === 0) return 'Mês no zero a zero: nada livre para gastar';
  return r.ehMesCorrente
    ? `Você pode gastar ${fmtBRL(r.livre)} hoje`
    : r.ehMesPassado
      ? `Sobrou livre ${fmtBRL(r.livre)} neste mês`
      : `Livre previsto de ${fmtBRL(r.livre)} neste mês`;
}

function barrasLinhaDoTempo(r) {
  const dias = r.linhaDoTempo || [];
  if (!dias.length) return '';
  const valores = dias.map((d) => d.saldoProjetado);
  const max = Math.max(...valores, 0);
  const min = Math.min(...valores, 0);
  const amplitude = Math.max(1, max - min);
  const barras = dias.map((d) => {
    const altura = 18 + ((d.saldoProjetado - min) / amplitude) * 82;
    const classe = d.saldoProjetado < 0 ? 'sl-barra--negativa'
      : r.diaDoAperto && d.dia === r.diaDoAperto.dia ? 'sl-barra--aperto' : '';
    return `<span class="sl-barra ${classe}" style="height:${altura.toFixed(0)}%" title="Dia ${d.dia}: ${esc(fmtBRL(d.saldoProjetado))}"></span>`;
  }).join('');
  const primeiro = dias[0].dia;
  const ultimo = dias[dias.length - 1].dia;
  return `
    <div class="sl-linha" role="img" aria-label="Saldo projetado dia a dia, do dia ${primeiro} ao dia ${ultimo}. Menor saldo no dia ${r.diaDoAperto?.dia ?? ultimo}: ${esc(fmtBRL(r.diaDoAperto?.saldoProjetado ?? 0))}.">${barras}</div>
    <div class="sl-linha-rotulos"><span>dia ${primeiro}</span><span>dia ${ultimo}</span></div>`;
}

function textoAperto(r) {
  const a = r.diaDoAperto;
  if (!a) return '';
  // Sem conta futura o "aperto" é só o saldo de hoje repetido: não
  // inventa um dia de aperto que não existe.
  const temFuturo = (r.reservas?.length || 0) + (r.entradasFuturas?.length || 0) > 0;
  if (!temFuturo) return '';
  const cai = (a.itens || []).map((i) =>
    `${esc(i.nome)} ${i.sinal < 0 ? '−' : '+'} ${esc(fmtBRL(i.valor))}`).join(' · ');
  // Já negativo hoje: o dia mais baixo é "ponto mais baixo", não um
  // aperto futuro. Positivo o mês todo: é só o menor saldo projetado.
  const rotulo = a.saldoProjetado >= 0
    ? 'Menor saldo projetado'
    : r.saldoBase < 0 ? 'Ponto mais baixo do mês' : 'Dia do aperto';
  return `<p class="sl-aperto">📉 <strong>${rotulo}: dia ${a.dia}</strong> — saldo projetado de <strong>${esc(fmtBRL(a.saldoProjetado))}</strong>${cai ? `<br><span>Cai nesse dia: ${cai}</span>` : '<br><span>Nenhuma conta nova nesse dia; é o ponto mais baixo do mês.</span>'}</p>`;
}

function subHeroi(r) {
  if (!r.temDados) return 'Lance receita e despesas para ver quanto está livre de verdade';
  if (r.livre < 0) {
    return `Sem margem para gastar: recuperar ≈ ${fmtBRL(Math.abs(r.livrePorDia))}/dia até o fim do mês · toque para ver a conta`;
  }
  if (r.livre === 0) return 'Contas reservadas fecham o mês no zero · toque para ver a conta';
  return `≈ ${fmtBRL(r.livrePorDia)}/dia até o fim do mês · toque para ver a conta`;
}

export function saldoLivreCardHtml(r, nomeMes = '') {
  const avisoEntrada = r.temReceitaFutura
    ? `Contando ${fmtBRL(r.totalEntradasFuturas)} de entradas futuras já lançadas/previstas.`
    : 'Sem contar entradas futuras — nenhuma lançada até o fim do mês.';
  return `
  <div class="mb-8 dash-summary-wrap">
    <section class="sl-card sl-card--${r.semaforo}" aria-label="Saldo Livre Real">
      <div class="sl-topo">
        <span class="sl-titulo">💚 Saldo Livre Real${nomeMes ? ` · ${esc(nomeMes)}` : ''}</span>
        <span class="sl-semaforo">${ROTULO_SEMAFORO[r.semaforo] || ''}</span>
      </div>
      <button type="button" class="sl-heroi" id="sl-ver-conta" aria-label="Ver a conta do Saldo Livre Real item por item">
        <span class="sl-heroi-frase">${esc(fraseHeroi(r))}</span>
        <span class="sl-heroi-sub">${esc(subHeroi(r))}</span>
      </button>
      ${barrasLinhaDoTempo(r)}
      ${textoAperto(r)}
      <p class="sl-aviso">Livre <strong>do orçamento deste mês</strong>, não é saldo do banco. ${esc(avisoEntrada)}</p>
      <button type="button" class="sl-simular-btn" id="sl-simular">🤔 E se eu gastar?</button>
    </section>
  </div>`;
}

function linhaConta(nome, detalhe, valor, sinal) {
  return `<li class="sl-conta-linha">
    <span class="sl-conta-nome">${esc(nome)}${detalhe ? `<small>${esc(detalhe)}</small>` : ''}</span>
    <span class="sl-conta-valor">${sinal} ${esc(fmtBRL(valor))}</span>
  </li>`;
}

function contaHtml(r) {
  const entradas = r.entradasFuturas.map((e) =>
    linhaConta(e.nome, `dia ${e.dia} · ${e.detalhe}`, e.valor, '+')).join('');
  const reservas = r.reservas.map((x) =>
    linhaConta(x.nome, `dia ${x.dia} · ${x.detalhe}`, x.valor, '−')).join('');
  const metasSem = r.metasSemReserva?.length
    ? `<p class="sl-folha-nota">Meta sem prazo não entra na reserva (não tem valor mensal definido): ${r.metasSemReserva.map(esc).join(', ')}. Coloque um prazo na meta para ela reservar todo mês.</p>`
    : '';
  return `
    <ul class="sl-conta">
      ${linhaConta('Saldo do mês até hoje',
    `entrou ${fmtBRL(r.receitasAteHoje)} · saiu ${fmtBRL(r.despesasAteHoje)}`,
    Math.abs(r.saldoBase), r.saldoBase < 0 ? '−' : '')}
      ${entradas || linhaConta('Entradas futuras', 'nenhuma lançada até o fim do mês', 0, '+')}
      ${reservas || linhaConta('Reservas', 'nenhuma conta futura reservada', 0, '−')}
      <li class="sl-conta-linha sl-conta-total">
        <span class="sl-conta-nome">Livre de verdade<small>${r.livre < 0
    ? `negativo: recuperar ≈ ${esc(fmtBRL(Math.abs(r.livrePorDia)))}/dia até o fim do mês`
    : `≈ ${esc(fmtBRL(r.livrePorDia))}/dia até o fim do mês`}</small></span>
        <span class="sl-conta-valor">${esc(fmtBRL(r.livre))}</span>
      </li>
    </ul>
    ${metasSem}
    ${(r.metasPausadas || []).map((mp) => `<p class="sl-folha-nota">Meta ${esc(mp.nome)} pausada neste mês (${esc(mp.motivo)}): guardar é escolha, não conta obrigatória, então ela não piora o mês já negativo.</p>`).join('')}
    <p class="sl-folha-nota">Conta feita só com o que já está no orçamento deste mês: recorrente ou parcela já lançada não reserva em dobro. Não é saldo do banco.</p>`;
}

export function abrirFolhaSaldoLivre(r, { focarSimulacao = false } = {}) {
  document.getElementById('sl-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'sl-overlay';
  overlay.className = 'sl-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'sl-folha-titulo');
  overlay.innerHTML = `
    <div class="sl-folha">
      <div class="sl-folha-topo">
        <h2 id="sl-folha-titulo">💚 Saldo Livre Real</h2>
        <button type="button" class="sl-fechar" id="sl-fechar" aria-label="Fechar">✕</button>
      </div>
      <p class="sl-folha-frase">${esc(fraseHeroi(r))}</p>
      ${contaHtml(r)}
      ${textoAperto(r)}
      <div class="sl-simulacao">
        <h3>🤔 E se eu gastar?</h3>
        <label class="sl-sim-rotulo" for="sl-sim-valor">Valor da compra de hoje (R$)</label>
        <div class="sl-sim-linha">
          <input id="sl-sim-valor" class="sl-sim-input" type="text" inputmode="decimal"
            autocomplete="off" placeholder="0,00" aria-label="Valor da compra para simular">
          <button type="button" class="sl-sim-btn" id="sl-sim-btn">Simular</button>
        </div>
        <div id="sl-sim-resultado" class="sl-sim-resultado" aria-live="polite"></div>
        <p class="sl-folha-nota">A simulação não salva nada: é só a conta, para decidir antes de gastar.</p>
      </div>
      <button type="button" class="sl-voltar" id="sl-voltar">Voltar</button>
    </div>`;
  const fechar = () => {
    overlay.remove();
    document.removeEventListener('keydown', aoTeclar);
  };
  const aoTeclar = (e) => { if (e.key === 'Escape') fechar(); };
  document.addEventListener('keydown', aoTeclar);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) fechar(); });
  overlay.querySelector('#sl-fechar')?.addEventListener('click', fechar);
  overlay.querySelector('#sl-voltar')?.addEventListener('click', fechar);

  const input = overlay.querySelector('#sl-sim-valor');
  const resultado = overlay.querySelector('#sl-sim-resultado');
  const simular = () => {
    const valor = parseValor(input?.value);
    if (!(valor > 0)) {
      resultado.innerHTML = '<p>Digite um valor maior que zero para simular.</p>';
      return;
    }
    const s = simularGasto(r, valor);
    const veredito = r.livre < 0
      ? `🔴 <strong>O mês já está negativo:</strong> faltam ${esc(fmtBRL(Math.abs(r.livre)))} antes dessa compra; gastando, faltariam ${esc(fmtBRL(Math.abs(s.novoLivre)))}.`
      : s.estoura
        ? `🔴 <strong>Estoura o mês:</strong> faltariam ${esc(fmtBRL(Math.abs(s.novoLivre)))} para fechar as contas reservadas.`
      : s.ficaNegativoNoCaminho
        ? `🟡 <strong>Fecha o mês, mas aperta no caminho:</strong> no dia ${s.diaDoAperto} o saldo projetado fica ${esc(fmtBRL(s.novoAperto))}.`
        : '🟢 <strong>Cabe:</strong> o mês continua fechando com as reservas pagas.';
    resultado.innerHTML = `
      <p>${veredito}</p>
      <p>Gastando ${esc(fmtBRL(s.valor))} hoje, o livre cai para <strong>${esc(fmtBRL(s.novoLivre))}</strong>
      (${s.novoLivre < 0 ? `recuperar ≈ ${esc(fmtBRL(Math.abs(s.novoLivrePorDia)))}/dia` : `≈ ${esc(fmtBRL(s.novoLivrePorDia))}/dia`}). Ponto mais baixo: dia ${s.diaDoAperto ?? '—'},
      saldo projetado de <strong>${esc(fmtBRL(s.novoAperto))}</strong>.</p>`;
  };
  overlay.querySelector('#sl-sim-btn')?.addEventListener('click', simular);
  input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') simular(); });
  input?.addEventListener('input', () => { if (parseValor(input.value) > 0) simular(); });

  document.body.appendChild(overlay);
  overlay.querySelector('.sl-folha')?.scrollTo?.(0, 0);
  if (focarSimulacao) setTimeout(() => input?.focus(), 60);
}

export function setupSaldoLivre(container, r) {
  container?.querySelector('#sl-ver-conta')
    ?.addEventListener('click', () => abrirFolhaSaldoLivre(r));
  container?.querySelector('#sl-simular')
    ?.addEventListener('click', () => abrirFolhaSaldoLivre(r, { focarSimulacao: true }));
}
