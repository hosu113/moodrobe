import {Auth, customFetch} from '@auth/core';
import {getToken} from '@auth/core/jwt';
import Naver from '@auth/core/providers/naver';

const sessionCookie = '__Host-moodrobe-naver';
export function configured(env) {
  return Boolean(env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET && env.MOODROBE_AUTH_SECRET?.length >= 32);
}

export async function subject(request, env) {
  const cookie = request.headers.get('cookie') || '';
  if (!configured(env) || !cookie.includes(sessionCookie)) return null;
  const token = await getToken({
    req: {headers: new Headers({cookie})}, secret: env.MOODROBE_AUTH_SECRET,
    cookieName: sessionCookie, secureCookie: true
  });
  return token?.provider === 'naver' && typeof token.sub === 'string' ? token.sub : null;
}

export function handle(request, env) {
  const state = new URL(request.url).searchParams.get('state');
  return Auth(request, {
    providers: [Naver({
      clientId: env.NAVER_CLIENT_ID, clientSecret: env.NAVER_CLIENT_SECRET, checks: ['state'],
      client: {token_endpoint_auth_method: 'client_secret_post'},
      [customFetch](url, options) {
        // Auth.js validates the state cookie before exchanging the authorization code.
        if (String(url) === 'https://nid.naver.com/oauth2.0/token' && state) options.body.set('state', state);
        return fetch(url, options);
      },
      profile(data) {
        if (data.resultcode !== '00' || typeof data.response?.id !== 'string' || !data.response.id) throw Error('Invalid Naver profile');
        return {id: data.response.id};
      }
    })],
    basePath: '/auth', trustHost: true, useSecureCookies: true, secret: env.MOODROBE_AUTH_SECRET,
    cookies: {sessionToken: {name: sessionCookie, options: {httpOnly: true, secure: true, sameSite: 'lax', path: '/'}}},
    session: {strategy: 'jwt', maxAge: 7 * 24 * 60 * 60},
    callbacks: {
      jwt({token, account}) {
        return account ? {provider: account.provider, sub: account.providerAccountId} : token;
      },
      redirect({baseUrl}) { return baseUrl + '/'; }
    },
    theme: {brandColor: '#524bad'},
    logger: {error(error) { console.error('Naver authentication:', error.type || 'AuthError'); }}
  });
}
