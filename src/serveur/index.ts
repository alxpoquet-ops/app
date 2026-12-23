import type { Action, Look, Teinte } from '../partage/types';
import type { Env, Resultat } from './env';
import { idNeuf, Maison } from './maison';
import { abonnementValide } from './push';
import { Registre } from './registre';

export { Maison, Registre };

const json = (corps: unknown, status = 200) =>
  Response.json(corps, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
const rendre = (r: Resultat<object>) => json(r, r.ok ? 200 : r.refus === 'Reconnecte-toi.' ? 401 : 400);
const texte = (v: unknown) => (typeof v === 'string' ? v : '');

/** Jeton = identifiant de la maison, un point, puis le secret du téléphone. */
function lireJeton(brut: string | null | undefined) {
  const m = /^([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(brut ?? '');
  return m && { maison: m[1], secret: m[2] };
}

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const chemin = url.pathname.slice(5);
    const registre = env.REGISTRE.getByName('registre');

    if (chemin === 'direct') {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ ok: false, refus: 'Connexion directe attendue.' }, 426);
      const [, brut, onglet] = (req.headers.get('Sec-WebSocket-Protocol') ?? '').split(',').map((s) => s.trim());
      const jeton = lireJeton(brut);
      if (!jeton) return json({ ok: false, refus: 'Reconnecte-toi.' }, 401);
      const h = new Headers(req.headers);
      h.set('X-Secret', jeton.secret);
      h.set('X-Onglet', texte(onglet).slice(0, 40));
      return env.MAISON.getByName(jeton.maison).fetch(new Request(req, { headers: h }));
    }

    let corps: Record<string, unknown> = {};
    if (req.method === 'POST') {
      const brut = await req.text();
      if (brut.length > 8000) return json({ ok: false, refus: 'Message trop long.' }, 413);
      try { corps = JSON.parse(brut || '{}') ?? {}; } catch { return json({ ok: false, refus: 'Message illisible.' }, 400); }
      if (typeof corps !== 'object' || Array.isArray(corps)) return json({ ok: false, refus: 'Message illisible.' }, 400);
    }
    const route = `${req.method} ${chemin}`;

    if (route === 'POST maison') {
      const id = idNeuf(16);
      const place = await registre.reserver(id);
      if (!place.ok) return rendre(place);
      const r = await env.MAISON.getByName(id).creer(id, texte(corps.nom), corps.teinte as Teinte, corps.look as Look, url.origin);
      if (!r.ok) await registre.liberer(id);
      return rendre(r);
    }
    if (route === 'POST code') {
      const r = await registre.lireCode(texte(corps.code));
      return r.ok ? json({ ok: true, reconnexion: !!r.invitation.membre }) : rendre(r);
    }
    if (route === 'POST rejoindre') {
      const lu = await registre.lireCode(texte(corps.code));
      if (!lu.ok) return rendre(lu);
      const r = await env.MAISON.getByName(lu.invitation.maison).rejoindre(lu.invitation.membre, texte(corps.nom), corps.teinte as Teinte, corps.look as Look);
      if (r.ok) await registre.consommer(texte(corps.code));
      return rendre(r);
    }

    const jeton = lireJeton(req.headers.get('Authorization')?.replace(/^Bearer /, ''));
    if (!jeton) return json({ ok: false, refus: 'Reconnecte-toi.' }, 401);
    const maison = env.MAISON.getByName(jeton.maison);
    switch (route) {
      case 'GET etat': return rendre(await maison.lire(jeton.secret));
      case 'POST action':
        if (typeof (corps.action as Action | undefined)?.type !== 'string') return json({ ok: false, refus: 'Action inconnue.' }, 400);
        return rendre(await maison.agir(jeton.secret, corps.action as Action, texte(corps.onglet).slice(0, 40)));
      case 'POST voeu': return rendre(await maison.voeu(jeton.secret, texte(corps.texte)));
      case 'POST invitation': return rendre(await maison.inviter(jeton.secret, texte(corps.membre) || null));
      case 'GET push': return json({ ok: true, cle: (await registre.clesPush()).publique });
      case 'POST push': {
        if (!abonnementValide(corps.abonnement)) return json({ ok: false, refus: 'Ce navigateur ne permet pas les notifications.' }, 400);
        return rendre(await maison.abonner(jeton.secret, corps.abonnement, corps.actif !== false));
      }
      default: return json({ ok: false, refus: 'Adresse inconnue.' }, 404);
    }
  },
} satisfies ExportedHandler<Env>;
