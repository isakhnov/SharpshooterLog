// A Google access token for Drive. On Android, Google's own sign-in (through the SocialLogin plugin);
// in a browser, Google's web token flow. Tokens last about an hour; a new one is fetched when needed.
import { DRIVE_SCOPE, GOOGLE_WEB_CLIENT_ID } from '../config';
import { NATIVE } from '../lib/native';

const KEY = 'sharpshooterlog.google';
interface Saved {
  token: string;
  expiresAt: number;
}

export const configured = () => !!GOOGLE_WEB_CLIENT_ID;

const load = (): Saved | null => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    return null;
  }
};
const save = (s: Saved | null) => {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  } catch {
    /* no storage: the token just isn't kept */
  }
};

/** Signed in on this device (we hold or can renew a token without asking). */
export const signedIn = () => localStorage.getItem(KEY + '.on') === '1';
const setOn = (on: boolean) => (on ? localStorage.setItem(KEY + '.on', '1') : localStorage.removeItem(KEY + '.on'));

export class NeedsSignIn extends Error {
  constructor(why = 'Sign in to Google again to sync') {
    super(why);
  }
}

// ---- Android -------------------------------------------------------------------------------
let nativeReady: Promise<typeof import('@capgo/capacitor-social-login').SocialLogin> | null = null;
const social = () =>
  (nativeReady ??= (async () => {
    const { SocialLogin } = await import('@capgo/capacitor-social-login');
    await SocialLogin.initialize({ google: { webClientId: GOOGLE_WEB_CLIENT_ID } });
    return SocialLogin;
  })());

async function nativeToken(interactive: boolean): Promise<Saved> {
  const SL = await social();
  if (!interactive) {
    // Google keeps the grant; asking again gives a fresh token without a screen.
    const r = await SL.getAuthorizationCode({ provider: 'google' }).catch(() => null);
    if (r?.accessToken) return { token: r.accessToken, expiresAt: Date.now() + 50 * 60_000 };
    throw new NeedsSignIn();
  }
  const res = await SL.login({ provider: 'google', options: { scopes: [DRIVE_SCOPE] } });
  const r = res.result as { accessToken?: { token?: string; expires?: string } | null };
  const token = r.accessToken?.token;
  if (!token) throw new Error('Google signed you in but gave no Drive permission. Try again and allow Drive access.');
  return { token, expiresAt: Date.now() + 50 * 60_000 };
}

// ---- Browser -------------------------------------------------------------------------------
interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken(o?: { prompt?: string }): void;
}
type GIS = { accounts: { oauth2: { initTokenClient(c: object): TokenClient; revoke(t: string, cb?: () => void): void } } };
let gis: Promise<GIS> | null = null;
const loadGis = () =>
  (gis ??= new Promise((ok, fail) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => ok((window as unknown as { google: GIS }).google);
    s.onerror = () => {
      gis = null;
      fail(new Error("Couldn't reach Google sign-in"));
    };
    document.head.appendChild(s);
  }));

async function webToken(interactive: boolean): Promise<Saved> {
  // A browser only opens Google's window from a tap, so without one we can only use a token we hold.
  if (!interactive) throw new NeedsSignIn();
  const g = await loadGis();
  return new Promise((ok, fail) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_WEB_CLIENT_ID,
      scope: DRIVE_SCOPE,
      callback: (r: TokenResponse) =>
        r.access_token ? ok({ token: r.access_token, expiresAt: Date.now() + ((r.expires_in ?? 3600) - 120) * 1000 }) : fail(new Error(r.error_description ?? r.error ?? 'Google sign-in failed')),
      error_callback: (e: { message?: string; type?: string }) => fail(new Error(e.type === 'popup_closed' ? 'Sign-in window closed' : (e.message ?? 'Google sign-in failed'))),
    });
    client.requestAccessToken({ prompt: signedIn() ? '' : 'consent' });
  });
}

// ---- Both ----------------------------------------------------------------------------------
/** A valid token. interactive: may show Google's screens (only from a tap). */
export async function token(interactive = false, fresh = false): Promise<string> {
  if (!configured()) throw new Error('Google sign-in is not set up in this build');
  const s = load();
  if (!fresh && s && s.expiresAt > Date.now()) return s.token;
  if (!interactive && !signedIn()) throw new NeedsSignIn('Not signed in');
  const got = NATIVE ? await nativeToken(interactive) : await webToken(interactive);
  save(got);
  setOn(true);
  return got.token;
}

export async function signOut() {
  const s = load();
  save(null);
  setOn(false);
  if (NATIVE) await (await social()).logout({ provider: 'google' }).catch(() => undefined);
  else if (s) (await loadGis().catch(() => null))?.accounts.oauth2.revoke(s.token);
}
