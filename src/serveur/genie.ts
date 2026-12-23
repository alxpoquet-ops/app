import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { CONSIGNES, REFUS_GENIE } from '../partage/genie';
import type { ReponseGenie } from '../partage/regles';
import type { Env } from './env';

export const Reponse = z.object({
  decision: z.enum(['accorde', 'contre', 'refuse']),
  message: z.string().describe('Une ou deux phrases du Génie, 200 caractères au plus'),
  titre: z.string().describe('Titre de la carte, 26 caractères au plus'),
  detail: z.string().describe('Sous-titre de la carte, 55 caractères au plus'),
  prix: z.number().describe('Prix en bulles, de 20 à 600'),
  euros: z.number().describe('Dépense réelle estimée pour le foyer, 0 si gratuit'),
  rarete: z.enum(['commune', 'rare', 'epique', 'legendaire']),
  scene: z.enum(['foret', 'burger', 'resto', 'bain', 'film', 'lit', 'cadeau', 'joker']),
  engage_autre: z.boolean().describe('Vrai si l’autre personne doit participer ou rendre un service'),
});

export class GenieAbsent extends Error {}

export async function consulterGenie(
  env: Env, d: { voeu: string; moi: string; autre: string | null; bulles: number; budget: number; date: string },
): Promise<ReponseGenie> {
  if (!env.ANTHROPIC_API_KEY) throw new GenieAbsent();
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined, timeout: 50_000, maxRetries: 1 });
  const demande = `Demande de : ${d.moi}. Autre personne : ${d.autre ?? 'pas encore inscrite'}.
Date : ${d.date}. Bulles en poche : ${d.bulles}. Budget restant ce mois-ci : ${d.budget} €.
<voeu>${d.voeu.replace(/[<>]/g, ' ')}</voeu>`;

  // Le schéma peut très rarement ne pas être respecté : un second essai suffit en général.
  for (let essai = 0; ; essai++) {
    const r = await client.beta.messages.parse({
      model: env.MODELE_IA || 'claude-opus-5-6',
      max_tokens: 4000,
      system: CONSIGNES,
      messages: [{ role: 'user', content: demande }],
      output_config: { effort: 'low', format: betaZodOutputFormat(Reponse) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    if (r.stop_reason === 'end_turn' && r.parsed_output) return r.parsed_output;
    if (r.stop_reason === 'refusal') return REFUS_GENIE;
    if (essai >= 1) throw new Error(`réponse inutilisable : ${r.stop_reason}`);
  }
}
