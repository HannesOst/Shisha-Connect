// Shared helpers for the edge functions: Supabase admin client, German date texts and push delivery
// through the Expo Push Service (native app → APNs / FCM) and Web Push (web app / PWA, incl. iPhone home screen).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

export const TIMEZONE = Deno.env.get('APP_TIMEZONE') ?? 'Europe/Zurich';

export function adminClient(): SupabaseClient {
  // SUPABASE_SERVICE_ROLE_KEY is provided automatically; SERVICE_ROLE_KEY can be set manually as a fallback.
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SERVICE_ROLE_KEY');
  return createClient(Deno.env.get('SUPABASE_URL')!, key!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// The web app calls the functions from the browser, so responses need CORS headers.
export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

export function preflight(): Response {
  return new Response('ok', { headers: CORS_HEADERS });
}

type VapidKeys = { publicKey: string; privateKey: string };
let vapidCache: VapidKeys | null = null;

/** VAPID keys for Web Push: generated once on first use and kept in app_config. */
export async function getVapidKeys(admin: SupabaseClient): Promise<VapidKeys> {
  if (vapidCache) return vapidCache;
  const read = async () => {
    const { data, error } = await admin
      .from('app_config')
      .select('key, value')
      .in('key', ['vapid_public_key', 'vapid_private_key']);
    if (error) throw error;
    const map = new Map((data ?? []).map((row) => [row.key as string, row.value as string]));
    const publicKey = map.get('vapid_public_key');
    const privateKey = map.get('vapid_private_key');
    return publicKey && privateKey ? { publicKey, privateKey } : null;
  };
  let keys = await read();
  if (!keys) {
    const generated = webpush.generateVAPIDKeys();
    // ignoreDuplicates: if two calls race, the first stored pair wins and both read it back.
    await admin.from('app_config').upsert(
      [
        { key: 'vapid_public_key', value: generated.publicKey },
        { key: 'vapid_private_key', value: generated.privateKey },
      ],
      { onConflict: 'key', ignoreDuplicates: true },
    );
    keys = await read();
  }
  if (!keys) throw new Error('VAPID keys could not be stored');
  vapidCache = keys;
  return keys;
}

let scheduleEnsured = false;

/** Makes sure the reminder job exists (pg_cron); harmless if it already does. */
export async function ensureReminderSchedule(admin: SupabaseClient): Promise<void> {
  if (scheduleEnsured) return;
  const { data, error } = await admin.rpc('ensure_reminder_schedule', {
    p_project_url: Deno.env.get('SUPABASE_URL'),
  });
  if (error) {
    console.warn('Reminder schedule not set up', error.message);
    return;
  }
  if (data === false) console.warn('pg_cron / pg_net not enabled – reminders are off');
  scheduleEnsured = true;
}

function dayKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat('de-CH', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

/** "Heute um 20:00 Uhr", "Morgen um 21:30 Uhr", "am Fr., 17.10. um 20:00 Uhr" (lower case inside a sentence) */
export function formatWhen(iso: string, midSentence = false): string {
  const text = formatWhenCapitalized(iso);
  return midSentence ? text.charAt(0).toLowerCase() + text.slice(1) : text;
}

function formatWhenCapitalized(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const time = `${formatTime(iso)} Uhr`;
  if (dayKey(date) === dayKey(now)) return `Heute um ${time}`;
  if (dayKey(date) === dayKey(tomorrow)) return `Morgen um ${time}`;
  const day = new Intl.DateTimeFormat('de-CH', {
    timeZone: TIMEZONE,
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(date);
  return `am ${day} um ${time}`;
}

export type PushMessage = {
  userId: string;
  title: string;
  body: string;
  meetupId: string | null;
};

const EXPO_PUSH_URL = Deno.env.get('EXPO_PUSH_URL') ?? 'https://exp.host/--/api/v2/push/send';

/**
 * Sends push notifications to all devices of the given users that have notifications enabled.
 * Tokens Expo reports as no longer registered are removed.
 */
export async function sendPush(admin: SupabaseClient, messages: PushMessage[]): Promise<number> {
  const userIds = [...new Set(messages.map((m) => m.userId))];
  if (userIds.length === 0) return 0;

  const { data: profiles, error: profileError } = await admin
    .from('profiles')
    .select('id, notifications_enabled')
    .in('id', userIds);
  if (profileError) throw profileError;
  const enabled = new Set((profiles ?? []).filter((p) => p.notifications_enabled).map((p) => p.id));

  const { data: tokens, error: tokenError } = await admin
    .from('push_tokens')
    .select('token, user_id, platform')
    .in('user_id', [...enabled]);
  if (tokenError) throw tokenError;

  const expoOutgoing: { token: string; payload: Record<string, unknown> }[] = [];
  const webOutgoing: { token: string; payload: string }[] = [];
  for (const message of messages) {
    if (!enabled.has(message.userId)) continue;
    const url = message.meetupId ? `/meetup/${message.meetupId}` : '/notifications';
    for (const t of tokens ?? []) {
      if (t.user_id !== message.userId) continue;
      if (t.platform === 'web') {
        webOutgoing.push({
          token: t.token,
          payload: JSON.stringify({ title: message.title, body: message.body, url, tag: message.meetupId ?? 'shisha' }),
        });
      } else {
        expoOutgoing.push({
          token: t.token,
          payload: {
            to: t.token,
            title: message.title,
            body: message.body,
            sound: 'default',
            priority: 'high',
            channelId: 'meetups',
            data: message.meetupId ? { meetupId: message.meetupId, url } : { url },
          },
        });
      }
    }
  }

  let sent = 0;
  const staleTokens: string[] = [];

  // Native app (iOS / Android) via Expo.
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  for (let i = 0; i < expoOutgoing.length; i += 100) {
    const chunk = expoOutgoing.slice(i, i + 100);
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers,
      body: JSON.stringify(chunk.map((c) => c.payload)),
    });
    if (!response.ok) {
      console.error('Expo push failed', response.status, await response.text());
      continue;
    }
    const result = await response.json();
    const tickets: { status: string; details?: { error?: string }; message?: string }[] = result.data ?? [];
    tickets.forEach((ticket, index) => {
      if (ticket.status === 'ok') {
        sent++;
      } else {
        console.error('Push ticket error', ticket.message, ticket.details);
        if (ticket.details?.error === 'DeviceNotRegistered') staleTokens.push(chunk[index].token);
      }
    });
  }

  // Web app / PWA via Web Push (Apple, Google, Mozilla push services).
  if (webOutgoing.length > 0) {
    const vapid = await getVapidKeys(admin);
    const subject = Deno.env.get('VAPID_SUBJECT') ?? 'mailto:noreply@shisha-connect.app';
    const results = await Promise.all(
      webOutgoing.map(async (item) => {
        try {
          const subscription = JSON.parse(item.token);
          await webpush.sendNotification(subscription, item.payload, {
            vapidDetails: { subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
            TTL: 6 * 60 * 60,
            urgency: 'high',
          });
          return true;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          console.error('Web push failed', status, (error as Error).message);
          // 404/410: the browser unsubscribed or the app was removed from the home screen.
          if (status === 404 || status === 410) staleTokens.push(item.token);
          return false;
        }
      }),
    );
    sent += results.filter(Boolean).length;
  }

  if (staleTokens.length > 0) {
    await admin.from('push_tokens').delete().in('token', staleTokens);
  }
  return sent;
}
