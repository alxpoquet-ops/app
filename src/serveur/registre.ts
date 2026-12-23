import { DurableObject } from 'cloudflare:workers';
import type { Env, Resultat } from './env';
import { creerClesVapid, type ClesVapid } from './push';

export interface Invitation { maison: string; membre: string | null; expire: number }

const LETTRES = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ESSAIS_PAR_HEURE = 60;

/** Un seul exemplaire : liste des maisons, codes d'invitation et clés de notification. */
export class Registre extends DurableObject<Env> {
  async reserver(maison: string): Promise<Resultat<{}>> {
    const maisons = (await this.ctx.storage.get<string[]>('maisons')) ?? [];
    if (maisons.length >= Number(this.env.MAISONS_MAX ?? 1))
      return { ok: false, refus: 'La maison existe déjà. Demande un code d’invitation à l’autre joueur.' };
    await this.ctx.storage.put('maisons', [...maisons, maison]);
    return { ok: true };
  }

  async liberer(maison: string) {
    const maisons = (await this.ctx.storage.get<string[]>('maisons')) ?? [];
    await this.ctx.storage.put('maisons', maisons.filter((m) => m !== maison));
  }

  async inviter(maison: string, membre: string | null, jours: number) {
    const code = Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => LETTRES[n % LETTRES.length]).join('');
    const expire = Date.now() + jours * 86_400_000;
    await this.ctx.storage.put<Invitation>(`code:${code}`, { maison, membre, expire });
    return { code, expire };
  }

  async lireCode(brut: string): Promise<Resultat<{ invitation: Invitation }>> {
    const heure = Math.floor(Date.now() / 3_600_000);
    const rate = (await this.ctx.storage.get<{ heure: number; n: number }>('rates')) ?? { heure, n: 0 };
    const n = rate.heure === heure ? rate.n : 0;
    if (n >= ESSAIS_PAR_HEURE) return { ok: false, refus: 'Trop d’essais. Réessaie dans une heure.' };
    const code = brut.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
    const invitation = await this.ctx.storage.get<Invitation>(`code:${code}`);
    if (!invitation || invitation.expire < Date.now()) {
      await this.ctx.storage.put('rates', { heure, n: n + 1 });
      return { ok: false, refus: 'Ce code n’existe pas ou n’est plus valable.' };
    }
    return { ok: true, invitation };
  }

  async consommer(brut: string) {
    await this.ctx.storage.delete(`code:${brut.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12)}`);
  }

  async clesPush(): Promise<ClesVapid> {
    let cles = await this.ctx.storage.get<ClesVapid>('vapid');
    if (!cles) {
      cles = await creerClesVapid();
      await this.ctx.storage.put('vapid', cles);
    }
    return cles;
  }
}
