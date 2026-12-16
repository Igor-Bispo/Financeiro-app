// Biometria (Face ID / digital) do Servo Finanças — desbloqueio LOCAL.
//
// Como funciona de verdade:
// - O login continua sendo o Google (Firebase Auth). A biometria NÃO cria
//   sessão nova nem substitui o Google: ela é uma trava local do aparelho.
// - Depois de entrar com Google, o usuário ativa em Configurações →
//   Segurança. Isso registra uma credencial WebAuthn da plataforma
//   (passkey do Face ID/digital) ligada à conta e a este domínio.
// - Ao abrir o app de novo (ou voltar depois de um tempo em segundo
//   plano), com a sessão Google ainda válida neste aparelho, o app pede
//   Face ID/digital para desbloquear a tela.
// - Se a sessão Google acabou (saiu da conta, expirou, outro aparelho),
//   a biometria sozinha não entra: é preciso entrar com Google uma vez.
//
// Antes desta versão o botão era fachada: este módulo nunca era importado
// pelo app (nenhum clique era ligado), o rawId era salvo vazio
// (Array.from(ArrayBuffer)) e o "login" simulava um usuário sem verificar
// nada no Firebase. Nada disso existe mais aqui.

export const BIOMETRIC_STORAGE_KEY = 'servo-biometric-v1';
const LEGACY_KEYS = ['biometric_credentials', 'biometric_user_info'];

function storage() {
  try { return window.localStorage; } catch { return null; }
}

export function bufferToBase64Url(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBuffer(value) {
  const base64 = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// O navegador/aparelho tem biometria de plataforma utilizável aqui?
// Não exigir conditional mediation (era o que escondia o botão no iPhone):
// basta WebAuthn + autenticador da plataforma com verificação do usuário.
export async function biometricSupport(env = {}) {
  const win = env.window || (typeof window !== 'undefined' ? window : null);
  const nav = env.navigator || (typeof navigator !== 'undefined' ? navigator : null);
  if (!win || !nav || !win.PublicKeyCredential || !nav.credentials
      || typeof nav.credentials.create !== 'function'
      || typeof nav.credentials.get !== 'function') {
    return { supported: false, reason: 'sem-webauthn' };
  }
  if (win.isSecureContext === false) return { supported: false, reason: 'sem-https' };
  try {
    if (typeof win.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function') {
      const available = await win.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (!available) return { supported: false, reason: 'sem-biometria-aparelho' };
    }
  } catch {
    return { supported: false, reason: 'erro-ao-verificar' };
  }
  return { supported: true, reason: 'ok' };
}

export function loadBiometricConfig() {
  try {
    const raw = storage()?.getItem(BIOMETRIC_STORAGE_KEY);
    if (!raw) return null;
    const config = JSON.parse(raw);
    if (!config || config.enabled !== true || !config.uid || !config.credentialId) return null;
    return config;
  } catch { return null; }
}

export function isBiometricEnabledFor(uid) {
  const config = loadBiometricConfig();
  return !!config && !!uid && config.uid === uid;
}

export function removeBiometricConfig() {
  try {
    storage()?.removeItem(BIOMETRIC_STORAGE_KEY);
    LEGACY_KEYS.forEach((key) => { try { storage()?.removeItem(key); } catch {} });
  } catch {}
}

function randomChallenge() {
  const challenge = new Uint8Array(32);
  window.crypto.getRandomValues(challenge);
  return challenge;
}

function biometricError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

export function biometricErrorMessagePT(error) {
  const name = error?.name || '';
  const code = error?.code || '';
  if (code === 'biometria-nao-configurada') {
    return 'A biometria ainda não foi ativada neste aparelho. Entre com Google e ative em Configurações → Segurança → Ativar biometria.';
  }
  if (code === 'biometria-sem-sessao') {
    return 'Sua sessão Google não está ativa neste aparelho, então a biometria sozinha não entra. Entre com Google uma vez; depois o Face ID/digital desbloqueia o app.';
  }
  if (code === 'biometria-outra-conta') {
    return 'A biometria deste aparelho foi ativada para outra conta. Entre com Google e ative de novo em Configurações → Segurança.';
  }
  if (code === 'biometria-nao-suportada') {
    return 'Este navegador não oferece Face ID/digital para o app. Abra o Servo Finanças no Safari e ative em Configurações → Segurança.';
  }
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return 'Biometria cancelada ou não reconhecida. Toque de novo ou entre com Google.';
  }
  if (name === 'InvalidStateError') {
    return 'Esta biometria já está registrada neste aparelho. Desative e ative de novo em Configurações → Segurança.';
  }
  if (name === 'NotSupportedError' || name === 'SecurityError') {
    return 'Este navegador não permitiu usar a biometria aqui. Abra o Servo Finanças no Safari e tente de novo.';
  }
  return error?.message || 'Não foi possível usar a biometria agora. Entre com Google.';
}

// Ativar: exige usuário Google logado. Registra a credencial da plataforma
// (Face ID/digital) e guarda só o ID da credencial + conta, neste aparelho.
export async function registerBiometric(user) {
  if (!user?.uid) {
    throw biometricError('biometria-sem-sessao', biometricErrorMessagePT({ code: 'biometria-sem-sessao' }));
  }
  const support = await biometricSupport();
  if (!support.supported) {
    throw biometricError('biometria-nao-suportada', biometricErrorMessagePT({ code: 'biometria-nao-suportada' }));
  }
  const existing = loadBiometricConfig();
  const credential = await navigator.credentials.create({
    publicKey: {
      challenge: randomChallenge(),
      rp: { name: 'Servo Finanças', id: window.location.hostname },
      user: {
        id: new TextEncoder().encode(String(user.uid).slice(0, 64)),
        name: user.email || user.uid,
        displayName: user.displayName || user.email || 'Servo Finanças',
      },
      pubKeyCredParams: [
        { type: 'public-key', alg: -7 }, // ES256
        { type: 'public-key', alg: -257 }, // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'preferred',
        userVerification: 'required',
      },
      excludeCredentials: existing?.credentialId
        ? [{ type: 'public-key', id: base64UrlToBuffer(existing.credentialId), transports: ['internal'] }]
        : [],
      timeout: 60000,
      attestation: 'none',
    },
  });
  if (!credential?.rawId) throw biometricError('biometria-falhou', 'O aparelho não concluiu o cadastro da biometria. Tente de novo.');
  const config = {
    version: 1,
    enabled: true,
    uid: user.uid,
    email: user.email || null,
    displayName: user.displayName || null,
    credentialId: bufferToBase64Url(credential.rawId),
    rpId: window.location.hostname,
    createdAt: new Date().toISOString(),
  };
  storage()?.setItem(BIOMETRIC_STORAGE_KEY, JSON.stringify(config));
  LEGACY_KEYS.forEach((key) => { try { storage()?.removeItem(key); } catch {} });
  return config;
}

// Desbloquear: pede Face ID/digital e confere a resposta do autenticador
// (credencial certa, desafio certo, origem certa e verificação do usuário
// feita). Só desbloqueia a sessão Google que já existe neste aparelho.
export async function authenticateBiometric(user) {
  const config = loadBiometricConfig();
  if (!config) {
    throw biometricError('biometria-nao-configurada', biometricErrorMessagePT({ code: 'biometria-nao-configurada' }));
  }
  if (!user?.uid) {
    throw biometricError('biometria-sem-sessao', biometricErrorMessagePT({ code: 'biometria-sem-sessao' }));
  }
  if (config.uid !== user.uid) {
    throw biometricError('biometria-outra-conta', biometricErrorMessagePT({ code: 'biometria-outra-conta' }));
  }
  const support = await biometricSupport();
  if (!support.supported) {
    throw biometricError('biometria-nao-suportada', biometricErrorMessagePT({ code: 'biometria-nao-suportada' }));
  }
  const challenge = randomChallenge();
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: [{
        type: 'public-key',
        id: base64UrlToBuffer(config.credentialId),
        transports: ['internal'],
      }],
      userVerification: 'required',
      timeout: 60000,
    },
  });
  if (!assertion?.response) throw biometricError('biometria-falhou', 'O aparelho não concluiu a biometria. Tente de novo ou entre com Google.');
  if (bufferToBase64Url(assertion.rawId) !== config.credentialId) {
    throw biometricError('biometria-falhou', 'A biometria respondida não é a cadastrada neste aparelho. Entre com Google.');
  }
  let clientData = null;
  try {
    clientData = JSON.parse(new TextDecoder().decode(assertion.response.clientDataJSON));
  } catch { /* tratado abaixo */ }
  if (!clientData || clientData.type !== 'webauthn.get'
      || clientData.challenge !== bufferToBase64Url(challenge)
      || clientData.origin !== window.location.origin) {
    throw biometricError('biometria-falhou', 'A resposta da biometria não conferiu. Entre com Google.');
  }
  const authData = new Uint8Array(assertion.response.authenticatorData || []);
  const flags = authData.length > 32 ? authData[32] : 0;
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    throw biometricError('biometria-falhou', 'O aparelho não confirmou o Face ID/digital. Tente de novo ou entre com Google.');
  }
  return { success: true, uid: user.uid };
}
