export function isPermissionDenied(error) {
  return error?.code === 'permission-denied' || /missing or insufficient permissions/i.test(error?.message || '');
}

export function mensagemErroAcesso(error, contexto = 'carregar os dados') {
  if (isPermissionDenied(error)) {
    return `Você não tem acesso para ${contexto}. Confira se entrou com a conta Google certa ou peça um novo convite e tente de novo.`;
  }
  if (error?.code === 'unavailable' || /network|offline/i.test(error?.message || '')) {
    return `Não foi possível ${contexto} agora por falha de conexão. Tente de novo.`;
  }
  return `Não foi possível ${contexto}. Tente de novo.`;
}

export function erroAcesso(error, contexto) {
  const wrapped = new Error(mensagemErroAcesso(error, contexto));
  wrapped.code = error?.code;
  wrapped.cause = error;
  return wrapped;
}
