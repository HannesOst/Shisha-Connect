// Web app (PWA) variant of push.ts: real Web Push via a service worker.
// On iPhone/iPad this works from iOS 16.4 once the app was added to the home screen.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PushPermission, RegisterResult } from './push-types';
import { supabase } from './supabase';

export type { PushPermission, RegisterResult } from './push-types';

const TOKEN_KEY = 'shisha.pushToken';

export function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function isIos(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** iPhone/iPad in Safari: Web Push needs the app on the home screen first. */
export function needsHomeScreenInstall(): boolean {
  return isIos() && !isStandalone();
}

function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export async function ensureAndroidChannel(): Promise<void> {
  // Not needed on the web.
}

export async function getPushPermission(): Promise<PushPermission> {
  if (!pushSupported()) return needsHomeScreenInstall() ? 'install' : 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'undetermined';
}

function base64UrlToBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function vapidPublicKey(): Promise<string> {
  const { data, error } = await supabase.functions.invoke('notify', { body: { config: true } });
  if (error) throw new Error(error.message);
  return (data as { vapidPublicKey: string }).vapidPublicKey;
}

/** Same contract as the native version: asks (if allowed to), subscribes and stores the subscription. */
export async function registerForPush(ask: boolean): Promise<RegisterResult> {
  const permission = await getPushPermission();
  if (permission === 'install') {
    return {
      ok: false,
      reason: 'install',
      message: 'Füge Shisha Connect zuerst über „Teilen → Zum Home-Bildschirm“ hinzu und öffne die App von dort.',
    };
  }
  if (permission === 'unsupported') {
    return { ok: false, reason: 'unsupported', message: 'Dieser Browser kann keine Push-Nachrichten empfangen.' };
  }
  try {
    let status: NotificationPermission = Notification.permission;
    if (status === 'default' && ask) status = await Notification.requestPermission();
    if (status !== 'granted') {
      return { ok: false, reason: 'denied', message: 'Benachrichtigungen sind nicht erlaubt.' };
    }
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: base64UrlToBytes(await vapidPublicKey()),
      });
    }
    const token = JSON.stringify(subscription);
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: 'web' });
    if (error) throw new Error(error.message);
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return { ok: true, token };
  } catch (error) {
    return { ok: false, reason: 'error', message: error instanceof Error ? error.message : String(error) };
  }
}

/** Called before sign out so this browser stops receiving the user's notifications. */
export async function unregisterPushToken(): Promise<void> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (token) {
    await supabase.from('push_tokens').delete().eq('token', token);
    await AsyncStorage.removeItem(TOKEN_KEY);
  }
  const registration = await navigator.serviceWorker?.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  await subscription?.unsubscribe();
}
