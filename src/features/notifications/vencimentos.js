// Aviso de vencimento: contas que vencem hoje ou nos próximos dias
export function contasVencendo(transacoes, dias = 3, hoje = new Date()) {
  const inicio = new Date(hoje); inicio.setHours(0,0,0,0);
  const limite = new Date(inicio); limite.setDate(limite.getDate() + dias);
  return (transacoes || []).filter(t => {
    if (!t || t.pago || t.status === 'pago') return false;
    const v = t.vencimento || t.dataVencimento || t.data;
    if (!v) return false;
    const d = v.toDate ? v.toDate() : new Date(v);
    return d >= inicio && d <= limite;
  }).sort((a,b)=>new Date(a.vencimento||a.data)-new Date(b.vencimento||b.data));
}
export function textoAviso(contas) {
  if (!contas.length) return null;
  const total = contas.reduce((s,c)=>s+Number(c.valor||0),0);
  return `${contas.length} conta(s) vencendo, total R$ ${total.toFixed(2).replace('.',',')}`;
}
