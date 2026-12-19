// Trades a Google refresh token for a short-lived access token, so the app can
// reach the user's Google Drive for sync. The Google client secret lives only
// here, as a secret of this function, never in the app.
//
// Secrets to set in Supabase (Edge Functions, Secrets): GOOGLE_CLIENT_ID and
// GOOGLE_CLIENT_SECRET, the same pair as Authentication, Providers, Google.
// "Verify JWT" alone lets in the public anon key, which ships in the app, so
// the function also asks Supabase Auth whose token it is and refuses anyone
// not signed in.

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

/** True when the request carries a signed-in user's token, not the anon key. */
async function signedIn(req: Request): Promise<boolean> {
  const auth = req.headers.get("Authorization");
  if (!auth?.startsWith("Bearer ")) return false;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "" },
  });
  if (!res.ok) return false;
  const user: { id?: string } = await res.json();
  return Boolean(user.id);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);
  let allowed: boolean;
  try {
    allowed = await signedIn(req);
  } catch {
    return reply({ error: "could not check sign-in" }, 502);
  }
  if (!allowed) return reply({ error: "not_signed_in" }, 401);

  let refreshToken: unknown;
  try {
    refreshToken = (await req.json()).refresh_token;
  } catch {
    return reply({ error: "send JSON with refresh_token" }, 400);
  }
  if (typeof refreshToken !== "string" || !refreshToken) return reply({ error: "missing refresh_token" }, 400);

  // Google down or answering with a page instead of JSON still gets a reply with the CORS headers,
  // so the app can say refreshing failed instead of seeing a blocked request.
  let res: Response;
  let data: { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  try {
    res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: Deno.env.get("GOOGLE_CLIENT_ID") ?? "",
        client_secret: Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "",
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    data = await res.json();
  } catch {
    return reply({ error: "refresh failed" }, 502);
  }
  if (!res.ok) return reply({ error: data.error === "invalid_grant" ? "invalid_grant" : (data.error_description ?? data.error ?? "refresh failed") }, 400);
  return reply({ access_token: data.access_token, expires_in: data.expires_in });
});
