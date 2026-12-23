# Prochaine version

1. **Durée du préchauffage** : mesurer le vrai temps de chauffe de la pièce avec le
   thermomètre et proposer la durée la plus juste (il faut quelques jours de mesures).

## Fait

- **Anticipation météo** (v1.11) : la puissance de maintien vise la température prévue dans 1 h.
- **Régulation sur le thermomètre** (v1.11) : puissance d'après la vraie température de la pièce.
  Pousser la consigne du poêle au-dessus de l'objectif a été simulé (0 à 3 °C) : aucun gain, et le
  poêle surchaufferait si le téléphone s'arrêtait. Remplacé par un écart moyenné sur 1 h.
