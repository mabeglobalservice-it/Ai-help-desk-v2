# Tests automatisés du navigateur (Playwright)

Ces tests ouvrent un vrai navigateur (Chromium) et refont, comme une personne, les parcours qui comptent le plus :

| Fichier | Ce qu'il vérifie |
|---|---|
| `tests/connexion.spec.ts` | Message clair sur un mauvais mot de passe, bouton œil du mot de passe, connexion admin puis déconnexion |
| `tests/tickets.spec.ts` | Un employé crée un billet (titre, description, catégorie, priorité) et le retrouve dans sa liste |
| `tests/tableaux-de-bord.spec.ts` | Chaque rôle arrive sur le bon écran : admin et superviseur sur le tableau de bord, technicien sur sa file, employé sur ses demandes ; le tableau de bord reste fermé à l'employé |
| `captures/alertes.spec.ts` | Capture d'un exemple de courriel d'alerte d'erreur (seulement avec `E2E_CAPTURES=1`) |
| `captures/etape-5.spec.ts` | Captures d'écran de la double authentification pour la vidéo de l'étape 5 (seulement avec `E2E_CAPTURES=1`) |

## Dans GitHub Actions

Le workflow **Browser tests (Playwright)** (`.github/workflows/e2e.yml`) tourne à chaque pull request et à chaque passage sur `master`. Il démarre le backend et le frontend sur une base Postgres **jetable**, créée pour le job puis détruite : la démo Render et sa base ne sont jamais touchées. Aucun compte externe n'est nécessaire, et aucune IA n'est appelée (pas de clé Anthropic).

- En cas d'échec, l'artefact **playwright-report** contient le rapport, avec une capture et une trace de chaque test raté.
- À chaque exécution, l'artefact **captures-etape-5** contient les captures de la vidéo (gardées 30 jours).

## En local

L'application doit tourner (`backend` sur le port 3000, `frontend` sur le port 3002), avec un compte admin (`npm run create-admin`) et les comptes de démonstration (`npm run seed:demo`, avec `DEMO_STAFF_LOGIN_ENABLED=true` côté backend). Utilisez une base de développement, jamais celle de la démo.

```bash
cd e2e
npm ci
npx playwright install chromium
E2E_ADMIN_PASSWORD='mot-de-passe-admin-local' E2E_DEMO_PASSWORD='mot-de-passe-demo-local' npx playwright test --project=parcours
```

`npx playwright test --headed` montre le navigateur pendant les tests. Les mots de passe ne sont jamais écrits dans les fichiers : ils viennent de l'environnement.
