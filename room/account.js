async function loadSession() {
  if (typeof window === 'undefined') return {scope:'preview'};
  try {
    const response = await fetch('/api/session', {cache:'no-store'});
    if (response.status === 401) {
      // Re-enter through the server so the selected room survives authentication.
      location.replace('/studio' + location.search);
      return new Promise(() => {});
    }
    if (!response.ok) throw Error('Session unavailable');
    const session = await response.json();
    if (session.scope === 'owner' || session.scope === 'preview' || /^[a-f0-9]{64}$/.test(session.scope)) return session;
  } catch {}
  // A tab from an earlier release may still hold the wardrobe page after sign-out.
  const message = document.createElement('main');
  const title = document.createElement('h1');
  const link = document.createElement('a');
  title.textContent = '계정 연결을 확인하지 못했어요';
  link.href = location.href;
  link.target = '_top';
  link.textContent = '다시 연결';
  message.append(title,link);
  document.body.replaceChildren(message);
  throw Error('로그인 정보를 확인할 수 없어요.');
}
const {scope,provider,wardrobeId} = await loadSession();
export const wardrobeAccount=scope==='preview'?null:wardrobeId;
export const canUseOwnerAI = scope === 'owner';
export const signOutPath = provider === 'naver'
  ? '/auth/signout' : '/signout-with-chatgpt?return_to=%2F';

// The private site's existing wardrobe belongs to the owner on this browser.
export function accountKey(name) {
  return canUseOwnerAI ? name : name + ':' + scope;
}

if (scope !== 'preview' && typeof window !== 'undefined') {
  const conceal = () => { document.documentElement.style.visibility = 'hidden'; };
  window.addEventListener('pagehide', conceal);
  window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return conceal();
    try {
      const response = await fetch('/api/session', {cache:'no-store'});
      const session=response.ok?await response.json():null;
      if (session?.scope === scope && session.wardrobeId===wardrobeAccount) {
        if (!document.hidden) document.documentElement.style.visibility = '';
        return;
      }
    } catch {}
    location.reload();
  });
}
