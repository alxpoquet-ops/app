import type { Maison } from './maison';
import type { Registre } from './registre';

export interface Env {
  ASSETS: Fetcher;
  MAISON: DurableObjectNamespace<Maison>;
  REGISTRE: DurableObjectNamespace<Registre>;
  MAISONS_MAX?: string;
  MODELE_IA?: string;
  /** Secret, ajouté dans Cloudflare. Sans lui, tout marche sauf le Génie. */
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_BASE_URL?: string;
}

export type Resultat<T> = ({ ok: true } & T) | { ok: false; refus: string };
