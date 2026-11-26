/**
 * 「新用户现在能不能注册」的统一口径。
 */
const PASSWORD = '账号密码';

export const signupProbeUrl = (site) => site.signupProbeUrl ?? site.signupUrl;

export function signupRoute(snap) {
  const open = snap?.registerOpen;
  const oauth = (snap?.loginMethods ?? []).filter((m) => m !== PASSWORD);

  if (open === false) {
    return {
      state: 'closed',
      short: '暂停注册',
      note: '站点接口自报已关闭新用户注册，老用户不受影响。',
      oauth,
    };
  }

  if (open === true && snap?.passwordRegister === false && oauth.length) {
    return {
      state: 'oauth',
      short: `仅 ${oauth.join(' / ')} 注册`,
      note: `站点已关闭邮箱密码注册，需使用 ${oauth.join(' / ')} 授权登录。`,
      oauth,
    };
  }

  if (open === true) return { state: 'open', short: '开放注册', note: null, oauth };
  return { state: 'unknown', short: null, note: null, oauth };
}

export const acceptsNew = (snap) => signupRoute(snap).state !== 'closed';
