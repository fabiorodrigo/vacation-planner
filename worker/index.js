// Worker: serve o app estático e o feed .ics das férias.
// Segredos (wrangler secret put): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
import { buildIcs } from './ics.mjs';

const FEED_RE = /^\/feed\/([a-f0-9]{64})\.ics$/;

// Cabeçalhos de segurança que o _headers não aplica no Workers
const SECURITY_HEADERS = {
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' https://cdn.jsdelivr.net; style-src 'self'; " +
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co; img-src 'self' data:; " +
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};

const sbHeaders = (env) => ({
  apikey: env.SUPABASE_SERVICE_ROLE_KEY,
  Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
});

async function serveFeed(token, env) {
  // 1. Confirma o token e lê o escopo (área ou todas), ignorando feeds revogados
  const fRes = await fetch(
    `${env.SUPABASE_URL}/rest/v1/calendar_feeds?select=label,area&token=eq.${token}&revoked_at=is.null`,
    { headers: sbHeaders(env) },
  );
  if (!fRes.ok) return new Response('Serviço indisponível', { status: 502 });
  const [feed] = await fRes.json();
  if (!feed) return new Response('Não encontrado', { status: 404 });

  // 2. Períodos ativos (sem canceladas) de líderes ativos, no escopo do feed
  let q = 'vacations?select=id,start_date,end_date,status,coverage,leaders!inner(name,area,active)' +
    '&status=neq.cancelada&leaders.active=eq.true&order=start_date';
  if (feed.area) q += `&leaders.area=eq.${encodeURIComponent(feed.area)}`;
  const vRes = await fetch(`${env.SUPABASE_URL}/rest/v1/${q}`, { headers: sbHeaders(env) });
  if (!vRes.ok) return new Response('Serviço indisponível', { status: 502 });
  const data = await vRes.json();

  const rows = data.map((v) => ({
    id: v.id,
    start_date: v.start_date,
    end_date: v.end_date,
    status: v.status,
    coverage: v.coverage,
    leader_name: v.leaders.name,
    leader_area: v.leaders.area,
  }));

  const body = buildIcs({ name: `Férias · ${feed.label}`, rows });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'private, max-age=600',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'no-referrer',
    },
  });
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Método não permitido', { status: 405 });
    }
    const url = new URL(request.url);
    const m = url.pathname.match(FEED_RE);
    if (m) return serveFeed(m[1], env);

    // Demais caminhos: arquivos estáticos, com cabeçalhos de segurança
    const res = await env.ASSETS.fetch(request);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  },
};
