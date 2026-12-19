import type { Session } from "@supabase/supabase-js";
import { getPref, removePref, setPref } from "@/platform/prefs";

// Google Drive access for sync. Signing in with Google (through Supabase) also
// asks for the drive.file scope, which lets Notemax see only the files it made.
// Google then hands over a refresh token once. It stays on this device, and a
// small Supabase function (supabase/functions/google-token) trades it for
// short-lived access tokens, so the Google client secret is never on a device.

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const REFRESH_PREF = "googleRefreshToken";
// The short-lived token is kept too, so a restart within the hour skips asking
// Supabase for a new one before its first Drive request. It opens less than
// the refresh token beside it, and neither is among the settings that sync.
const ACCESS_PREF = "googleAccessToken";

type Access = { token: string; expires: number };

function savedAccess(): Access | null {
  try {
    const value = JSON.parse(getPref(ACCESS_PREF) ?? "null") as Access | null;
    return value && typeof value.token === "string" && typeof value.expires === "number" ? value : null;
  } catch {
    return null;
  }
}

let access: Access | null = savedAccess();

function keepAccess(next: Access) {
  access = next;
  setPref(ACCESS_PREF, JSON.stringify(next));
}

/** Keeps the Google tokens from a session that just signed in. Later sessions do not carry them. */
export function rememberGoogleTokens(session: Session | null | undefined) {
  if (!session?.provider_token) return;
  keepAccess({ token: session.provider_token, expires: Date.now() + 50 * 60_000 });
  if (session.provider_refresh_token) setPref(REFRESH_PREF, session.provider_refresh_token);
}

export const hasDriveAccess = () => getPref(REFRESH_PREF) !== null;

export function forgetDriveAccess() {
  access = null;
  removePref(REFRESH_PREF);
  removePref(ACCESS_PREF);
}

export class NeedsSignIn extends Error {
  constructor() {
    super("Sign in with Google again to give Notemax access to Google Drive.");
  }
}

// The refresh in flight, so requests running side by side ask Supabase once.
let refreshing: Promise<string> | null = null;

/** An access token for Drive, fetching a new one when the last is about to run out. */
export async function driveToken(force = false): Promise<string> {
  if (!force && access && access.expires > Date.now() + 60_000) return access.token;
  if (force) {
    access = null;
    refreshing = null;
  }
  refreshing ??= refreshToken().finally(() => (refreshing = null));
  return refreshing;
}

async function refreshToken(): Promise<string> {
  const refresh = getPref(REFRESH_PREF);
  if (!refresh) throw new NeedsSignIn();
  const { supabase } = await import("@/features/account/client");
  const { data, error } = await supabase.functions.invoke<{ access_token?: string; expires_in?: number; error?: string }>("google-token", {
    body: { refresh_token: refresh },
  });
  if (error || !data?.access_token) {
    // A non-2xx answer comes back as an error whose body holds the reason.
    let reason = data?.error;
    const context = (error as { context?: Response } | null)?.context;
    if (!reason && context && typeof context.json === "function") {
      reason = await context.json().then((body: { error?: string }) => body.error, () => undefined);
    }
    const message = reason ?? error?.message ?? "no token";
    // The Notemax session ended while the Drive token stayed: signing in again gives both back.
    if (message === "not_signed_in") throw new NeedsSignIn();
    // Google refuses a refresh token the user took back, or one from a test app older than 7 days.
    if (/invalid_grant|revoked|expired/i.test(message)) {
      forgetDriveAccess();
      throw new NeedsSignIn();
    }
    throw new Error(`Could not reach Google Drive: ${message}`);
  }
  keepAccess({ token: data.access_token, expires: Date.now() + (data.expires_in ?? 3600) * 1000 });
  return data.access_token;
}
