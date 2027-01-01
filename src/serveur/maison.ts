import { DurableObject } from 'cloudflare:workers';
import {
  ajouterMembre, appliquer, budgetRestant, dateDe, heureDe, nouvelEtat, rafraichir, Refus, type Contexte,
} from '../partage/regles';
import { agendaDe } from '../partage/agenda';
import { annonces } from '../partage/annonces';
import type { Action, Etat, Evenement, Look, Teinte, Vue } from '../partage/types';
import type { Env, Resultat } from './env';
import { envoyerPush, type Abonnement, type Notification } from './push';

interface Acces {
  /** Empreinte du jeton → membre. Le jeton lui-même n'est jamais gardé. */
  jetons: { empreinte: string; membre: string; cree: number }[];
  push: Record<string, Abonnement[]>;
  invitation: { code: string; expire: number } | null;
  origine: string;
}
interface Prise { membre: string; onglet: string }

const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (o) => o.toString(16).padStart(2, '0')).join('');
const empreinte = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const idNeuf = (octets = 8) => hex(crypto.getRandomValues(new Uint8Array(octets)));

/** Prochain 18 h 30, heure de Paris. */
export function prochainRappel(t: number) {
  for (let j = 0; j < 3; j++) {
    for (const decalage of ['+02:00', '+01:00']) {
      const essai = Date.parse(`${dateDe(t + j * 86_400_000)}T18:30:00${decalage}`);
      if (essai > t && heureDe(essai) === '18:30') return essai;
    }
  }
  return t + 86_400_000;
}

/** Une maison = un objet durable. Il traite les actions une par une, donc pas de conflit entre les deux téléphones. */
export class Maison extends DurableObject<Env> {
  private etat: Etat | null = null;
  private acces: Acces = { jetons: [], push: {}, invitation: null, origine: '' };

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.etat = (await ctx.storage.get<Etat>('etat')) ?? null;
      this.acces = (await ctx.storage.get<Acces>('acces')) ?? this.acces;
    });
  }

  private contexte(moi: string): Contexte {
    return {
      moi, maintenant: Date.now(), id: () => idNeuf(),
      hasard: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32,
    };
  }
  private async garder() {
    await this.ctx.storage.put({ etat: this.etat, acces: this.acces });
  }
  private async nouveauJeton(membre: string) {
    const secret = idNeuf(32);
    this.acces.jetons.push({ empreinte: await empreinte(secret), membre, cree: Date.now() });
    const siens = this.acces.jetons.filter((j) => j.membre === membre);
    if (siens.length > 5) this.acces.jetons = this.acces.jetons.filter((j) => j !== siens[0]);
    return `${this.etat!.id}.${secret}`;
  }
  private async identifier(secret: string) {
    const e = await empreinte(secret);
    return this.etat ? this.acces.jetons.find((j) => j.empreinte === e)?.membre ?? null : null;
  }
  private vue(moi: string): Vue {
    const t = Date.now();
    const etat = this.etat!;
    const inv = this.acces.invitation;
    return {
      ...etat, moi, maintenant: t, presents: [...new Set(this.prises().map((p) => p.membre))],
      budgetRestant: budgetRestant(etat, t),
      codeInvitation: etat.membres.length < 2 && inv && inv.expire > t ? inv.code : null,
    };
  }

  // ---- Entrée dans la maison
  async creer(id: string, nom: string, teinte: Teinte, look: Look, origine: string): Promise<Resultat<{ jeton: string }>> {
    if (this.etat) return { ok: false, refus: 'Cette maison existe déjà.' };
    try {
      const ctx = this.contexte('');
      const etat = nouvelEtat(id, ctx);
      const membre = ajouterMembre(etat, nom, teinte, ctx, look);
      this.etat = etat;
      this.acces.origine = origine;
      this.acces.invitation = await this.env.REGISTRE.getByName('registre').inviter(id, null, 7);
      const jeton = await this.nouveauJeton(membre.id);
      await this.garder();
      await this.ctx.storage.setAlarm(prochainRappel(Date.now()));
      return { ok: true, jeton };
    } catch (e) { return this.refus(e); }
  }

  async rejoindre(membre: string | null, nom: string, teinte: Teinte, look: Look): Promise<Resultat<{ jeton: string }>> {
    if (!this.etat) return { ok: false, refus: 'Cette maison n’existe plus.' };
    try {
      let qui = membre;
      if (qui) {
        if (!this.etat.membres.some((m) => m.id === qui)) throw new Refus('Ce personnage n’existe plus.');
      } else {
        const etat = structuredClone(this.etat);
        qui = ajouterMembre(etat, nom, teinte, this.contexte(''), look).id;
        this.etat = etat;
        this.acces.invitation = null;
      }
      const jeton = await this.nouveauJeton(qui);
      await this.garder();
      if (!membre) await this.annoncer([{ type: 'arrivee', membre: qui }], qui);
      return { ok: true, jeton };
    } catch (e) { return this.refus(e); }
  }

  /** Sans membre : code pour le deuxième joueur. Avec : code pour reconnecter un téléphone. */
  async inviter(secret: string, membre: string | null): Promise<Resultat<{ code: string }>> {
    const moi = await this.identifier(secret);
    if (!moi) return { ok: false, refus: 'Reconnecte-toi.' };
    if (membre ? !this.etat!.membres.some((m) => m.id === membre) : this.etat!.membres.length >= 2)
      return { ok: false, refus: 'Vous êtes déjà deux dans cette maison.' };
    const inv = await this.env.REGISTRE.getByName('registre').inviter(this.etat!.id, membre, membre ? 1 : 7);
    if (!membre) { this.acces.invitation = inv; await this.garder(); await this.diffuser([]); }
    return { ok: true, code: inv.code };
  }

  // ---- Jeu
  async lire(secret: string): Promise<Resultat<{ vue: Vue }>> {
    const moi = await this.identifier(secret);
    if (!moi) return { ok: false, refus: 'Reconnecte-toi.' };
    if (rafraichir(this.etat!, Date.now())) await this.garder();
    return { ok: true, vue: this.vue(moi) };
  }

  async agir(secret: string, action: Action, onglet: string): Promise<Resultat<{ vue: Vue; evts: Evenement[] }>> {
    const moi = await this.identifier(secret);
    if (!moi) return { ok: false, refus: 'Reconnecte-toi.' };
    try {
      const etat = structuredClone(this.etat!);
      const evts = appliquer(etat, action, this.contexte(moi));
      this.etat = etat;
      await this.garder();
      await this.annoncer(evts, moi, onglet);
      return { ok: true, vue: this.vue(moi), evts };
    } catch (e) { return this.refus(e); }
  }

  // ---- Notifications
  async abonner(secret: string, a: Abonnement, actif: boolean): Promise<Resultat<{}>> {
    const moi = await this.identifier(secret);
    if (!moi) return { ok: false, refus: 'Reconnecte-toi.' };
    for (const m of Object.keys(this.acces.push)) this.acces.push[m] = this.acces.push[m].filter((x) => x.endpoint !== a.endpoint);
    if (actif) this.acces.push[moi] = [...(this.acces.push[moi] ?? []), { endpoint: a.endpoint, keys: { p256dh: a.keys.p256dh, auth: a.keys.auth } }].slice(-5);
    await this.garder();
    return { ok: true };
  }

  private async prevenir(messages: { a: string; n: Notification }[]) {
    if (!messages.length) return;
    const heure = Number(heureDe(Date.now()).slice(0, 2));
    if (this.etat!.reglages.nuitTranquille && (heure >= 21 || heure < 7)) return;
    const presents = new Set(this.prises().map((p) => p.membre));
    const cibles = messages.flatMap(({ a, n }) => (presents.has(a) ? [] : (this.acces.push[a] ?? []).map((abo) => ({ a, n, abo }))));
    if (!cibles.length) return;
    const cles = await this.env.REGISTRE.getByName('registre').clesPush();
    const morts = new Set<string>();
    await Promise.all(cibles.map(async ({ n, abo }) => {
      try { if (!(await envoyerPush(abo, n, cles, this.acces.origine))) morts.add(abo.endpoint); }
      catch (e) { console.warn('notification perdue', e instanceof Error ? e.message : e); }
    }));
    if (morts.size) {
      for (const m of Object.keys(this.acces.push)) this.acces.push[m] = this.acces.push[m].filter((x) => !morts.has(x.endpoint));
      await this.garder();
    }
  }

  async alarm() {
    const t = Date.now();
    await this.ctx.storage.setAlarm(prochainRappel(t));
    if (!this.etat) return;
    if (rafraichir(this.etat, t)) await this.garder();
    if (!this.etat.reglages.rappelSoir) return;
    const auj = dateDe(t), prevues = agendaDe(this.etat, auj, auj, t);
    const cibles = this.etat.membres.filter((m) => !this.etat!.jour.gestes[m.id]).flatMap((m) => { const c = prevues.find((x) => x.qui === m.id || x.qui === null); return c ? [{ m, c }] : []; });
    await this.prevenir(cibles.map(({ m, c }) => ({ a: m.id, n: {
      titre: `${m.nom}, ton agenda t’attend`, corps: `Un petit geste ? ${c.tache.nom}, +${c.tache.points}`, tag: 'rappel', url: '/',
    } })));
  }

  // ---- Direct
  async fetch(req: Request): Promise<Response> {
    const secret = req.headers.get('X-Secret') ?? '';
    const membre = await this.identifier(secret);
    if (!membre) return new Response('Reconnecte-toi.', { status: 401 });
    const { 0: client, 1: serveur } = new WebSocketPair();
    this.ctx.acceptWebSocket(serveur);
    serveur.serializeAttachment({ membre, onglet: req.headers.get('X-Onglet') ?? '' } satisfies Prise);
    if (rafraichir(this.etat!, Date.now())) await this.garder();
    await this.diffuser([]);
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'calecon' } });
  }
  async webSocketMessage(ws: WebSocket, m: string | ArrayBuffer) {
    if (m === 'ping') return ws.send('pong');
    // Une pose : elle passe chez l'autre sans être gardée.
    if (typeof m !== 'string' || m[0] !== 'd' || m.length > 2000) return;
    const { membre } = ws.deserializeAttachment() as Prise;
    for (const w of this.ctx.getWebSockets()) if (w.readyState === WebSocket.OPEN && (w.deserializeAttachment() as Prise).membre !== membre) w.send(JSON.stringify({ pose: m.slice(1) }));
  }
  async webSocketClose(ws: WebSocket) { await this.diffuser([], undefined, ws); }
  async webSocketError(ws: WebSocket) { await this.diffuser([], undefined, ws); }

  private fermee: WebSocket | undefined;
  private prises() {
    return this.ctx.getWebSockets().filter((w) => w !== this.fermee && w.readyState === WebSocket.OPEN).map((w) => w.deserializeAttachment() as Prise);
  }
  private async diffuser(evts: Evenement[], onglet?: string, fermee?: WebSocket) {
    if (!this.etat) return;
    this.fermee = fermee;
    for (const w of this.ctx.getWebSockets()) {
      if (w === fermee || w.readyState !== WebSocket.OPEN) continue;
      const p = w.deserializeAttachment() as Prise;
      try { w.send(JSON.stringify({ vue: this.vue(p.membre), evts: onglet && p.onglet === onglet ? [] : evts })); } catch { /* prise fermée entre-temps */ }
    }
    this.fermee = undefined;
  }
  private async annoncer(evts: Evenement[], _moi: string, onglet?: string) {
    await this.diffuser(evts, onglet);
    // Les notifications partent après la réponse, pour ne pas ralentir l'appli.
    this.ctx.waitUntil(this.prevenir(annonces(this.etat!, evts)));
  }
  private refus(e: unknown): { ok: false; refus: string } {
    if (e instanceof Refus) return { ok: false, refus: e.message };
    throw e;
  }
}
