import { describe, it, expect } from 'vitest';
import { isPermissionDenied, mensagemErroAcesso } from '../src/core/errors/accessError.js';

describe('mensagemErroAcesso', () => {
  it('traduz permission-denied sem expor erro cru em inglês', () => {
    const error = { code: 'permission-denied', message: 'Missing or insufficient permissions.' };
    expect(isPermissionDenied(error)).toBe(true);
    expect(mensagemErroAcesso(error, 'carregar seus orçamentos')).toContain('Você não tem acesso');
    expect(mensagemErroAcesso(error, 'carregar seus orçamentos')).not.toContain('Missing');
  });
});
