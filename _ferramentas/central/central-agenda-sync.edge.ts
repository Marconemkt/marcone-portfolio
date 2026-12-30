import { createRemoteJWKSet, jwtVerify } from 'npm:jose@5.10.0';

const issuer = 'https://token.actions.githubusercontent.com';
const keys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks`));
const audience = 'https://oemarblsgipnepmcszcb.supabase.co/functions/v1/central-agenda-sync';
const workflow = 'Marconemkt/marcone-portfolio/.github/workflows/agenda.yml@refs/heads/main';
const dayPattern = /^20\d\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const validDay = (value: unknown): value is string => typeof value === 'string' && dayPattern.test(value) &&
  new Date(`${value}T12:00:00Z`).toISOString().startsWith(`${value}T`);
const response = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

function validSnapshot(raw: unknown): raw is { verificado: string; dias: Record<string, unknown> } {
  if (!raw || typeof raw !== 'object' || Object.keys(raw).length !== 2) return false;
  const { verificado, dias } = raw as { verificado: unknown; dias: unknown };
  if (!validDay(verificado) || !dias || typeof dias !== 'object' || Array.isArray(dias)) return false;
  const days = Object.entries(dias);
  return days.length <= 551 && days.every(([day, items]) => validDay(day) && day >= verificado &&
    Date.parse(day) - Date.parse(verificado) <= 550 * 86400000 && Array.isArray(items) &&
    items.length > 0 && items.length <= 250 && items.every(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item) || Object.keys(item).length !== 4) return false;
      const { titulo, inicio, fim, dia_inteiro } = item;
      return typeof titulo === 'string' && [...titulo].length <= 240 && typeof inicio === 'string' && timePattern.test(inicio) &&
        typeof fim === 'string' && (timePattern.test(fim) || fim === '24:00') && inicio < fim &&
        typeof dia_inteiro === 'boolean' && (!dia_inteiro || (inicio === '00:00' && fim === '24:00'));
    }));
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return response(405);
  const bearer = req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!bearer) return response(401);
  try {
    const { payload } = await jwtVerify(bearer, keys, { issuer, audience, algorithms: ['RS256'], requiredClaims: ['exp', 'iat'], maxTokenAge: '5 minutes', clockTolerance: 10 });
    if (payload.repository_id !== '1473330182' || payload.repository_owner_id !== '352144568' ||
        payload.workflow_ref !== workflow || (payload.job_workflow_ref !== undefined && payload.job_workflow_ref !== workflow) ||
        payload.ref !== 'refs/heads/main' ||
        (payload.event_name !== 'schedule' && payload.event_name !== 'workflow_dispatch')) return response(403);
  } catch {
    return response(401);
  }
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > 590000) return response(413);
    const snapshot: unknown = JSON.parse(raw);
    if (!validSnapshot(snapshot)) return response(422);
    const url = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!url || !key) return response(503);
    const saved = await fetch(`${url}/rest/v1/central_icloud_agenda`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ id: 1, checked_on: snapshot.verificado, updated_at: new Date().toISOString(), days: snapshot.dias }),
    });
    if (saved.body) await saved.body.cancel();
    return response(saved.ok ? 204 : 503);
  } catch {
    return response(422);
  }
});
