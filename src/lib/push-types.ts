/**
 * 'install': iPhone/iPad Safari – Web Push only works after "Zum Home-Bildschirm" (web app only).
 * 'unsupported': this browser cannot receive push notifications at all (web app only).
 */
export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'install' | 'unsupported';

export type RegisterResult =
  | { ok: true; token: string }
  | {
      ok: false;
      reason: 'denied' | 'simulator' | 'no-project-id' | 'install' | 'unsupported' | 'error';
      message: string;
    };
