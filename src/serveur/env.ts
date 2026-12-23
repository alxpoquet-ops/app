import type { Maison } from './maison';
import type { Registre } from './registre';

export interface Env {
  ASSETS: Fetcher;
  MAISON: DurableObjectNamespace<Maison>;
  REGISTRE: DurableObjectNamespace<Registre>;
  MAISONS_MAX?: string;
}

export type Resultat<T> = ({ ok: true } & T) | { ok: false; refus: string };
