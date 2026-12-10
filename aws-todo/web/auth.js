import { AwsClient } from 'aws4fetch';

const KEY = 'little-things-session-v1';
let config, session, challenge, credentials, refreshPromise;

export async function configure() {
  const response = await fetch('/config.json', { cache: 'no-store' });
  if (!response.ok) throw new Error('暂时无法加载应用配置，请刷新重试。');
  config = await response.json();
  try { session = JSON.parse(sessionStorage.getItem(KEY)); } catch { sessionStorage.removeItem(KEY); }
  if (config.local) session = { username: '本地预览', expiresAt: Infinity };
  return config;
}

async function service(operation, body, identity = false) {
  const prefix = identity ? 'cognito-identity' : 'cognito-idp';
  const target = identity ? 'AWSCognitoIdentityService' : 'AWSCognitoIdentityProviderService';
  const response = await fetch(`https://${prefix}.${config.region}.amazonaws.com/`, {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `${target}.${operation}` },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) {
    const type = (data.__type || '').split('#').at(-1);
    const messages = { NotAuthorizedException: '用户名或密码不正确，或登录已失效。', UserNotFoundException: '用户名或密码不正确。', InvalidPasswordException: '密码需至少 12 位，并包含大小写字母、数字和符号。', PasswordHistoryPolicyViolationException: '请使用一个不同的新密码。', TooManyRequestsException: '尝试次数较多，请稍后再试。', LimitExceededException: '尝试次数较多，请稍后再试。', UserNotConfirmedException: '此用户尚未启用，请联系维护者。' };
    throw new Error(messages[type] || '登录服务暂时不可用，请稍后重试。');
  }
  return data;
}

function remember(result, username) {
  session = { ...result, username, expiresAt: Date.now() + result.ExpiresIn * 1000 };
  sessionStorage.setItem(KEY, JSON.stringify(session));
  credentials = undefined;
}

export function isSignedIn() { return !!session; }
export function needsPassword() { return !!challenge; }

export async function signIn(username, password) {
  const result = await service('InitiateAuth', { ClientId: config.clientId, AuthFlow: 'USER_PASSWORD_AUTH', AuthParameters: { USERNAME: username, PASSWORD: password } });
  if (result.ChallengeName === 'NEW_PASSWORD_REQUIRED') {
    challenge = { Session: result.Session, username: result.ChallengeParameters?.USER_ID_FOR_SRP || username };
    return false;
  }
  if (!result.AuthenticationResult) throw new Error('此用户需要额外验证，请联系维护者。');
  remember(result.AuthenticationResult, username);
  challenge = undefined;
  return true;
}

export async function setPassword(password) {
  const result = await service('RespondToAuthChallenge', { ClientId: config.clientId, ChallengeName: 'NEW_PASSWORD_REQUIRED', Session: challenge.Session, ChallengeResponses: { USERNAME: challenge.username, NEW_PASSWORD: password } });
  if (!result.AuthenticationResult) throw new Error('无法完成密码设置，请重新登录。');
  remember(result.AuthenticationResult, challenge.username);
  challenge = undefined;
}

async function validSession() {
  if (!session) throw new Error('请先登录。');
  if (session.expiresAt > Date.now() + 60000) return;
  if (!refreshPromise) {
    refreshPromise = service('InitiateAuth', { ClientId: config.clientId, AuthFlow: 'REFRESH_TOKEN_AUTH', AuthParameters: { REFRESH_TOKEN: session.RefreshToken } })
      .then(result => remember({ ...result.AuthenticationResult, RefreshToken: result.AuthenticationResult.RefreshToken || session.RefreshToken }, session.username))
      .catch(error => { clearSession(); throw error; })
      .finally(() => { refreshPromise = undefined; });
  }
  await refreshPromise;
}

async function temporaryCredentials() {
  await validSession();
  if (credentials && credentials.Expiration * 1000 > Date.now() + 60000) return credentials;
  const logins = { [`cognito-idp.${config.region}.amazonaws.com/${config.userPoolId}`]: session.IdToken };
  const identity = await service('GetId', { IdentityPoolId: config.identityPoolId, Logins: logins }, true);
  const result = await service('GetCredentialsForIdentity', { IdentityId: identity.IdentityId, Logins: logins }, true);
  credentials = result.Credentials;
  return credentials;
}

export async function request(path, options = {}) {
  const init = { method: options.method || 'GET', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000) };
  if (options.body) init.body = JSON.stringify(options.body);
  let response;
  if (config.local) {
    response = await fetch(path, init);
  } else {
    const creds = await temporaryCredentials();
    init.headers['X-App-Access-Token'] = session.AccessToken;
    const client = new AwsClient({ accessKeyId: creds.AccessKeyId, secretAccessKey: creds.SecretKey, sessionToken: creds.SessionToken, service: 'lambda', region: config.region, retries: 0 });
    const signed = await client.sign(config.apiUrl + path, init);
    response = await fetch(signed);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) clearSession();
    const fallback = response.status === 429 ? '应用触发了使用保护，暂时无法操作。数据仍然保留。' : '暂时无法保存，请稍后重试。';
    const error = new Error(data.message || fallback);
    error.status = response.status;
    error.code = data.code;
    throw error;
  }
  return data;
}

function clearSession() { session = undefined; credentials = undefined; challenge = undefined; sessionStorage.removeItem(KEY); }
export async function signOut() {
  const refreshToken = session?.RefreshToken;
  clearSession();
  if (refreshToken && !config.local) await service('RevokeToken', { ClientId: config.clientId, Token: refreshToken });
}
