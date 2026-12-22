# AI Help Desk v2

**Un help desk informatique assisté par l'IA, du signalement à la résolution.** L'employé décrit son problème, l'assistant IA pose les bonnes questions et propose une solution. Si ça ne suffit pas, le ticket est créé, prérempli et assigné automatiquement au bon technicien. L'IA accélère le travail, mais **aucune action sensible n'est exécutée sans validation humaine**.

Projet portfolio conçu et développé par Boubacar Bella Diallo (Mabe), technicien en support informatique.

## Essayer la démo

| | |
|---|---|
| **Démo en ligne** | [ai-help-desk-frontend.onrender.com](https://ai-help-desk-frontend.onrender.com) |
| **Email** | `visiteur@demo.example` |
| **Mot de passe** | `DEMO2026` |

- **Compte en lecture seule** : vous pouvez tout consulter (tableau de bord, tickets, SLA, inventaire, licences, base de connaissances) sans rien modifier. Les adresses email des utilisateurs sont masquées.
- **Assistant IA** : testez-le avec le lien « Diagnostic IA ». Il est plafonné à 30 messages par jour pour le compte de démonstration.
- **Premier chargement** : la démo est hébergée sur une offre gratuite. Un workflow GitHub la garde éveillée en semaine de 8 h à 20 h (heure de Montréal) ; en dehors de cette plage, comptez environ une minute pour qu'elle se réveille.

## Aperçu

| Assistant IA : la question de diagnostic | Cause probable et étapes à essayer |
|---|---|
| ![L'assistant IA pose une question de diagnostic](docs/screenshots/assistant-ia-question.png) | ![L'assistant propose une cause probable et des étapes](docs/screenshots/assistant-ia-diagnostic.png) |

| Ticket résolu, avec sa note de résolution | Tableau de bord du superviseur |
|---|---|
| ![Fiche d'un ticket résolu](docs/screenshots/ticket-resolu.png) | ![Tableau de bord : SLA, répartition par catégorie, charge par technicien](docs/screenshots/tableau-de-bord.png) |

## Ce que fait chaque rôle

| Rôle | Ce qu'il peut faire |
|---|---|
| **Employé** | Décrire son problème à l'assistant IA depuis « Signaler un problème », créer un ticket prérempli par l'IA, suivre ses demandes étape par étape dans « Mon espace », les rechercher, évaluer une résolution, consulter la base de connaissances |
| **Technicien** | Organiser sa journée dans « Mon espace » (à traiter, délais en danger, résolutions, satisfaction, sur ses propres tickets), traiter les tickets qui lui sont assignés (recherche, vues « À traiter » et « Délai en danger », tri par échéance), changer leur statut, fermer un ticket avec une note de résolution obligatoire, interroger l'assistant technicien |
| **Superviseur** | Arriver sur le tableau de bord, repérer en un clic les tickets non assignés, en retard ou escaladés, suivre le tableau de bord (SLA, charge par technicien, tickets en retard), approuver ou refuser les actions sensibles proposées par l'IA |
| **Administrateur** | Gérer les utilisateurs, les équipes et leurs spécialités, l'inventaire, les licences, les scripts, les agents IA, le journal d'audit et la configuration (dont le quota d'IA par utilisateur), suivre le journal des connexions et ses alertes |

## Points forts

- **Diagnostic conversationnel** : l'assistant pose au besoin une question ciblée avant de proposer une cause probable et des étapes concrètes.
- **Assignation automatique** : la catégorie du ticket désigne l'équipe, puis le technicien est choisi selon ses spécialités et sa charge de travail.
- **Validation humaine obligatoire** : toute action sensible (Active Directory, Intune, scripts) passe par une approbation avant d'être exécutée.
- **Suivi des SLA** : délais par priorité, alertes en cas de dépassement, rapports exportables en CSV et PDF.
- **Sécurité** : contrôle d'accès par rôle (RBAC), jetons d'authentification avec rotation, sessions fermées dès qu'un compte change, mot de passe oublié par lien à usage unique, double authentification (obligatoire pour les admins sur option), limitation du nombre de requêtes, journal des connexions, compte de démonstration en lecture seule.
- **IA sous contrôle** : quota de demandes à l'assistant par utilisateur, réglable par l'administrateur, avec un message clair et le formulaire toujours utilisable quand la limite est atteinte.

## Nouveautés de décembre 2026

| Étape | Ce qui a changé |
|---|---|
| **1. Sécurité** | « Mot de passe oublié » par lien à usage unique (30 min), sessions fermées après un changement de mot de passe ou une désactivation, pièces jointes vérifiées, conteneur sans `root` |
| **2. Plus simple pour chaque rôle** | Recherche instantanée dans les tickets (touche **/**), vues rapides selon le rôle, tri par échéance, écran « Connexion au serveur… » pendant le réveil |
| **3. Un espace par rôle** | « Mon espace » (employé), « Ma journée » (technicien), ligne « À traiter maintenant » (superviseur, admin) |
| **5. Double authentification** | Code d'une application d'authentification à chaque connexion, codes de secours, option pour l'exiger de tous les admins, réinitialisation par un autre admin |
| **4. Vers la qualité production** | Bouton pour afficher le mot de passe, quota d'IA par utilisateur, journal des connexions avec alerte après 5 échecs, Node 22 et dépendances à jour (334 tests backend, 0 vulnérabilité connue en production), démo gardée éveillée en semaine |

Le détail de chaque étape est dans le [journal des modifications](CHANGELOG.md).

## Stack

NestJS · Next.js · TypeScript · PostgreSQL (Prisma) · Redis + BullMQ · Socket.IO · Tailwind CSS + Shadcn UI · Claude AI · Docker · Render + Neon

La conception complète (vision, besoins, architecture, base de données, agents IA, RAG, maquettes, plan de déploiement) est documentée dans [`docs/`](docs/).

## Auteur

**Boubacar Bella Diallo (Mabe)** — [LinkedIn](https://www.linkedin.com/in/boubacar-bella-diallo-9175b4396)

---

# Documentation technique

Les sections suivantes s'adressent aux développeurs qui veulent installer, tester ou déployer le projet.

## Structure du projet

```
ai-help-desk-v2/
├── backend/    NestJS + TypeScript + Prisma
├── frontend/   Next.js + TypeScript + Tailwind CSS + Shadcn UI
├── e2e/        Tests automatisés du navigateur (Playwright)
├── docs/       Documentation du projet
├── docker-compose.yml
├── .gitignore
└── README.md
```

## Prérequis

- Node.js 22+ (Node 20 n'est plus maintenu depuis avril 2026). Un fichier `.nvmrc` à la racine permet `nvm use` pour prendre la bonne version
- npm
- PostgreSQL 16+ (installation locale **ou** Docker — voir ci-dessous)

## 1. Installer les dépendances

```bash
cd backend
npm install
```

```bash
cd frontend
npm install
```

L'installation du backend exécute automatiquement `prisma generate` (hook `postinstall`).

## 2. Démarrer PostgreSQL (et Redis, optionnel)

**Option A — PostgreSQL installé localement**

Assurez-vous qu'une instance tourne sur `localhost:5432` avec un rôle `postgres` / mot de passe `postgres` (ou ajustez `DATABASE_URL` à l'étape suivante en conséquence). Prisma crée la base `ai_help_desk` automatiquement à la première migration — inutile de la créer à la main.

**Option B — Docker Compose**

```bash
docker compose up -d
```

Démarre PostgreSQL sur `localhost:5432` (`postgres` / `postgres` / base `ai_help_desk`) **et** Redis sur `localhost:6379`, définis dans `docker-compose.yml`.

Redis alimente la file BullMQ `notifications-delivery` (envoi asynchrone des emails et webhooks Teams/Slack — voir `backend/src/notifications-delivery/`). Il est **optionnel** : sans Redis (installation locale sans Docker, ou service arrêté), le backend démarre normalement et retombe automatiquement sur l'envoi synchrone des notifications (RM-05) — voir la section [Notifications asynchrones](#notifications-asynchrones-redis--bullmq) plus bas.

## 3. Configurer les variables d'environnement

**Backend** (`backend/.env`, à partir de `backend/.env.example`) :

```bash
cd backend
cp .env.example .env
```

| Variable | Description |
|---|---|
| `DATABASE_URL` | Connexion PostgreSQL. Par défaut `postgresql://postgres:postgres@localhost:5432/ai_help_desk?schema=public` |
| `JWT_SECRET` | Secret de signature des JWT. Générer une valeur aléatoire : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_EXPIRES_IN` | Durée de vie du token (ex. `1h`) |
| `FRONTEND_URL` | Origine autorisée en CORS — doit correspondre au port du frontend (`http://localhost:3002` par défaut) |
| `RESEND_API_KEY` | Clé API [Resend](https://resend.com/api-keys), utilisée pour envoyer un email à chaque notification (assignation de ticket, nouveau commentaire) |
| `ANTHROPIC_API_KEY` | Clé API [Anthropic](https://console.anthropic.com/settings/keys), utilisée pour l'analyse IA d'un ticket à la création (`POST /tickets/ai-diagnose`) |
| `VOYAGE_API_KEY` | Clé API [Voyage AI](https://dashboard.voyageai.com/api-keys), utilisée pour les embeddings de la base de connaissances (RAG). Optionnelle : absente, ou en cas d'échec de l'appel, le système retombe automatiquement sur un vectoriseur local gratuit (voir `backend/src/knowledge/rag/embedding.util.ts`) |
| `EMAIL_FROM` | Adresse d'expédition des courriels (ex. `AI Help Desk <support@votre-domaine.com>`), sur un domaine vérifié chez Resend. Absente : `onboarding@resend.dev`, qui n'envoie qu'à l'adresse du propriétaire du compte Resend |
| `PASSWORD_RESET_TOKEN_TTL_MINUTES` | Durée de validité d'un lien « Mot de passe oublié », en minutes. Défaut : 30, plafonné à 120 |
| `TRUST_PROXY_HOPS` | Nombre de proxys devant le backend, pour lire la vraie adresse IP du visiteur (limitation du nombre de requêtes). Défaut : 2 en production, 0 en local |
| `LOGIN_EVENTS_RETENTION_DAYS` | Nombre de jours de conservation du journal des connexions (adresses IP et navigateurs compris), purgé chaque nuit. Défaut : 90 |
| `DEMO_STAFF_LOGIN_ENABLED` | `true` réactive la connexion des comptes de démonstration du personnel (`@demo.example` qui ne sont pas en lecture seule). Désactivée par défaut : seul le compte visiteur peut se connecter |
| `MFA_ENCRYPTION_KEY` | Recommandée. Clé de chiffrement des clés de double authentification (au moins 32 caractères aléatoires, même commande que `JWT_SECRET`). Absente : dérivée de `JWT_SECRET`, et changer `JWT_SECRET` obligerait alors à refaire l'activation. À définir avant les premières activations |
| `MFA_ISSUER` | Optionnelle. Nom affiché dans l'application d'authentification. Défaut : `AI Help Desk` |
| `ERROR_ALERTS_TO` | Optionnelle. Adresses (séparées par des virgules) qui reçoivent les alertes d'erreurs serveur. Absente : les administrateurs actifs. Voir « Alertes d'erreurs » |
| `ERROR_ALERTS_ENABLED` | Optionnelle. `false` coupe les alertes d'erreurs par courriel |
| `REDIS_URL` | Connexion Redis pour la file BullMQ `notifications-delivery` (envoi asynchrone des notifications). Par défaut `redis://localhost:6379`. Optionnelle : Redis indisponible → repli automatique sur l'envoi synchrone (voir `backend/src/notifications-delivery/`) |

**Frontend** (`frontend/.env.local`, à partir de `frontend/.env.local.example`) :

```bash
cd frontend
cp .env.local.example .env.local
```

| Variable | Description |
|---|---|
| `NEXT_PUBLIC_API_URL` | URL du backend NestJS (`http://localhost:3000` par défaut) |

## 4. Appliquer les migrations et le seed Prisma

```bash
cd backend
npx prisma migrate dev
npm run prisma:seed
```

`prisma migrate dev` crée la base (si nécessaire) et toutes les tables. Le seed (`prisma/seed.ts`) peuple les catégories de ticket (Réseau, Matériel, Logiciel, Accès) et les priorités (Faible, Moyenne, Urgente), indispensables pour créer un ticket depuis le frontend.

## 5. Démarrer les deux serveurs

**Backend** (depuis `backend/`) :

```bash
npm run start:dev
```

**Frontend** (depuis `frontend/`, dans un second terminal) :

```bash
npm run dev
```

## Alternative : tout démarrer avec Docker

docs/07-architecture-logicielle.md §10, docs/14-plan-deploiement-cloud.md §3 : `docker-compose.yml` définit aussi des services `backend` et `frontend` (en plus de `postgres`/`redis`), construits depuis `backend/Dockerfile`/`frontend/Dockerfile`. Utile pour vérifier que l'image de production démarre correctement, ou pour un déploiement simple — pas nécessaire pour le développement au quotidien (`npm run start:dev`/`npm run dev` avec rechargement à chaud restent plus rapides).

Prérequis : `backend/.env` doit exister (voir étape 3 ci-dessus) — `docker compose up` échoue explicitement si ce fichier est absent.

```bash
docker compose up -d --build
```

Démarre les quatre services : PostgreSQL (`5432`), Redis (`6379`), le backend NestJS compilé (`3000`, migrations appliquées automatiquement au démarrage via `prisma migrate deploy`), et le frontend Next.js compilé en mode `standalone` (`3002`). Le frontend est construit avec `NEXT_PUBLIC_API_URL=http://localhost:3000` par défaut (inline dans le bundle au moment du build, pas au démarrage) — surchargez cette variable d'environnement avant de lancer la commande si le backend n'est pas accessible sur `localhost:3000` depuis le navigateur des utilisateurs.

## Déploiement (Render)

docs/14-plan-deploiement-cloud.md §2/§4 : déploiement V1-V3 sur un hébergeur gratuit, avant la cible Azure (V4+). `render.yaml` (racine du dépôt) définit un [Blueprint Render](https://render.com/docs/infrastructure-as-code) avec 4 ressources — Postgres, Key Value (Redis, tier gratuit, RM-05), backend et frontend — ces deux derniers construits depuis les mêmes `Dockerfile` que la section Docker ci-dessus, sans logique spécifique à Render.

Cette section est **distincte** des instructions de développement local plus haut : à suivre une seule fois, à la mise en place initiale du déploiement.

### 1. Créer le Blueprint

1. Poussez ce dépôt sur GitHub (déjà fait si vous lisez ce README depuis le dépôt du projet).
2. Sur [render.com](https://render.com), *New* → *Blueprint*, sélectionnez le dépôt. Render détecte `render.yaml` à la racine et propose les 4 ressources décrites plus haut.
3. Avant de confirmer, Render vous invite à saisir une valeur pour chaque variable marquée `sync: false` dans `render.yaml` — voir la table ci-dessous. Elles ne sont **jamais commitées** dans le dépôt.

| Variable | Service | Description |
|---|---|---|
| `JWT_SECRET` | backend | Secret de signature des JWT. Générer : `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `RESEND_API_KEY` | backend | Optionnelle — voir la table des variables d'environnement plus haut |
| `ANTHROPIC_API_KEY` | backend | Requise pour le diagnostic IA (sinon repli local RM-05, voir plus haut) |
| `VOYAGE_API_KEY` | backend | Optionnelle (RAG) — repli local RM-05 si absente |
| `TEAMS_WEBHOOK_URL` / `SLACK_WEBHOOK_URL` | backend | Optionnelles |
| `EMAIL_FROM` | backend | Optionnelle — requise pour que « Mot de passe oublié » envoie à tous les utilisateurs (domaine vérifié chez Resend) |
| `MFA_ENCRYPTION_KEY` | backend | Recommandée — voir la table des variables d'environnement plus haut |
| `TRUST_PROXY_HOPS` | backend | Optionnelle — défaut 2 ; essayez 3 si tous les visiteurs se retrouvent bloqués ensemble par la limitation du nombre de requêtes |

`FRONTEND_URL` (backend, CORS) et `NEXT_PUBLIC_API_URL` (frontend) sont tous les deux câblés automatiquement (`fromService`/`RENDER_EXTERNAL_URL` dans `render.yaml`) sur l'URL publique réelle de l'autre service — aucune saisie manuelle nécessaire, y compris au tout premier déploiement. (Historique : `FRONTEND_URL` exigeait autrefois une étape manuelle après coup ; ça causait un blocage CORS silencieux — "Impossible de se connecter" côté frontend — tant qu'elle n'était pas reportée à la main. Corrigé en l'auto-branchant comme `NEXT_PUBLIC_API_URL`.)

### 2. Créer le premier compte Admin

`POST /users` exige déjà un Admin authentifié (`RolesGuard`) — sur une base neuve, aucun premier compte n'est donc créable depuis l'application elle-même. `backend/prisma/create-admin.ts` (`npm run create-admin`) résout ce problème : il crée un unique compte `ADMIN` à partir de `ADMIN_EMAIL`/`ADMIN_PASSWORD`/`ADMIN_DISPLAY_NAME` (optionnelle), **seulement si aucun Admin n'existe déjà** — sans risque d'écraser un compte existant en le relançant par erreur.

**Le tier gratuit Render ne donne pas accès au Shell** (`render shell`, réservé aux instances payantes) — ce script se lance donc depuis votre machine, contre la base Postgres de Render via sa *chaîne de connexion externe* (Dashboard → service Postgres → *Connect* → *External Database URL*, accessible par défaut sans configuration réseau supplémentaire, contrairement au Key Value) :

```bash
cd backend
DATABASE_URL="<External Database URL du dashboard Render>" \
ADMIN_EMAIL="vous@example.com" \
ADMIN_PASSWORD="un-mot-de-passe-solide" \
npm run create-admin
```

Connectez-vous ensuite normalement sur le frontend déployé avec cet email/mot de passe. Tous les autres comptes se créent depuis l'application par un Admin (`POST /users`). Un compte de démonstration en lecture seule (`users.is_read_only = true`) peut s'ajouter directement en base : il consulte tout sans rien modifier, et son usage de l'assistant IA est plafonné par `READ_ONLY_AI_DAILY_LIMIT`.

### Mot de passe oublié

Le lien « Mot de passe oublié ? » de la page de connexion envoie un courriel avec un lien à usage unique, valable 30 minutes. La réponse est identique que l'adresse existe ou non, et les demandes sont limitées. Après le changement, toutes les sessions ouvertes du compte sont fermées.

- **Avec un service de courriel** (`RESEND_API_KEY` et `EMAIL_FROM` sur un domaine vérifié) : l'utilisateur se débrouille seul.
- **Sans service de courriel** : la page invite l'utilisateur à contacter l'administrateur, qui définit un nouveau mot de passe depuis **Administration → Utilisateurs**. Ce changement ferme aussi toutes les sessions du compte.
- Les comptes en lecture seule et les comptes de démonstration ne peuvent pas être réinitialisés.

### Double authentification

Chaque compte peut l'activer depuis **Mon compte → Sécurité** avec une application d'authentification (Microsoft Authenticator, Google Authenticator…). La page affiche un code QR à scanner (ou une clé à saisir à la main), demande le code à 6 chiffres pour confirmer, puis donne 10 codes de secours à usage unique, à garder à l'abri.

Pour l'exiger de tous les administrateurs :

1. Définissez `MFA_ENCRYPTION_KEY` sur le backend (recommandé, voir plus haut).
2. Activez la double authentification sur votre propre compte admin (page Sécurité).
3. Cochez **Exiger la double authentification pour les administrateurs** dans **Administration → Configuration**.

Un admin qui ne l'a pas encore activée est alors envoyé sur la page Sécurité dès sa prochaine action. Téléphone perdu : se connecter avec un code de secours, ou demander à un autre admin le bouton **Réinit. double auth.** dans **Administration → Utilisateurs**. Les comptes de démonstration en lecture seule ne sont pas concernés.

La marche à suivre complète sur Render, étape par étape et avec les captures, est dans [docs/guide-double-authentification.md](docs/guide-double-authentification.md).

### Alertes d'erreurs

Deux alertes gratuites, sans compte à créer :

- **Courriel aux administrateurs** quand le backend répond par une erreur serveur (5xx). Il passe par le service de courriel déjà en place (`RESEND_API_KEY`, comme « Mot de passe oublié ») et donne l'heure, la route, l'erreur et le début de la trace, jamais le contenu de la requête ni ses paramètres. Une même erreur n'est signalée qu'une fois par 30 minutes, avec au plus 4 alertes par heure et 20 par jour ; les erreurs tues sont annoncées dans l'alerte suivante. Réglages optionnels : `ERROR_ALERTS_TO`, `ERROR_ALERTS_ENABLED`, `ERROR_ALERTS_COOLDOWN_MINUTES`, `ERROR_ALERTS_MAX_PER_HOUR`, `ERROR_ALERTS_MAX_PER_DAY`. Sans `RESEND_API_KEY`, rien n'est envoyé.
- **Démo injoignable** : le workflow GitHub Actions « Vérification de la démo » (`.github/workflows/verif-demo.yml`) vérifie toutes les heures en semaine, de 8 h à 20 h, que le backend (base de données comprise) et le frontend répondent. Sinon, il ouvre une seule issue « Démo injoignable », que GitHub envoie par courriel au propriétaire du dépôt, et la ferme tout seul quand la démo répond de nouveau.

Un outil spécialisé comme Sentry (forfait gratuit) donnerait en plus le regroupement des erreurs et le suivi des navigateurs, mais demande un compte : il n'est pas mis en place.

### Limites du tier gratuit à connaître

- **Le Postgres gratuit expire 30 jours après sa création** (puis 14 jours de grâce pour mettre à niveau avant suppression définitive des données) — voir [Render — Deploy for Free](https://render.com/docs/free). Passez le plan du service Postgres à un tier payant avant l'échéance si le déploiement doit durer au-delà d'une démonstration.
- Les services web gratuits **se mettent en veille après 15 minutes sans trafic** (~1 minute pour redémarrer à la requête suivante) — normal pour un usage de démonstration/tests entre amis, pas pour un usage en continu.
- Le workflow `.github/workflows/reveil-demo.yml` garde le backend (`/api/v1/health`) et le frontend (`/login`) éveillés du lundi au vendredi de 8 h à 20 h (heure de Montréal). Chaque exécution reste ouverte et les appelle toutes les 9 minutes, jusqu'à 5 h 45 ; un déclenchement par heure prend le relais si GitHub en saute un (GitHub ne respecte pas les horaires planifiés trop fréquents). La plage est volontairement limitée : Render accorde **750 heures gratuites par mois** pour tout l'espace de travail, et garder deux services éveillés jour et nuit en demanderait environ 1 490, ce qui suspendrait la démo jusqu'au mois suivant. Sur cette plage, comptez environ 530 heures. Le bouton **Run workflow** (onglet Actions) garde la démo éveillée à la main avant une entrevue (2 heures par défaut, durée réglable). Adresses modifiables par les variables de dépôt `DEMO_BACKEND_URL` et `DEMO_FRONTEND_URL` ; l'adresse du backend est celle que Render affiche (`https://ai-help-desk-backend-32r3.onrender.com`), et non `ai-help-desk-backend.onrender.com`, qui est le service de quelqu'un d'autre.
- Un seul Postgres gratuit et un seul Key Value gratuit par compte Render.
- Le Key Value gratuit ne persiste rien sur disque (en mémoire uniquement) — cohérent avec le repli RM-05 déjà en place (voir [Notifications asynchrones](#notifications-asynchrones-redis--bullmq)) : un redémarrage ne casse rien, juste une perte du découplage asynchrone le temps que le service revienne.

## Tests

Le backend a trois familles de tests, avec des implications très différentes en termes de coût et de rapidité :

| Commande | Ce qu'elle exécute | Appelle une vraie API externe (Anthropic, Voyage AI) ? |
|---|---|---|
| `npm test` (dans `backend/`) | Tests unitaires (`src/**/*.spec.ts`) | **Non** |
| `npm run test:e2e` (dans `backend/`) | Tests end-to-end (`test/*.e2e-spec.ts`), contre un vrai PostgreSQL | **Non** |
| `npm run test:integration:live` (dans `backend/`) | Suite `test/live/*.e2e-spec.ts` — 3 tests de fumée | **Oui, volontairement** |
| `npx playwright test` (dans `e2e/`) | Tests du navigateur sur les parcours clés (connexion, création de billet, tableaux de bord par rôle), lancés dans GitHub Actions sur une base jetable. Voir [e2e/README.md](e2e/README.md) | **Non** |

### Pourquoi cette distinction

`AiService` (module `backend/src/ai/`) appelle l'API Anthropic (Claude) pour cinq agents IA (Diagnostic, Help Desk, Technicien, Documentation, Automatisation), et `embed()`/`embedWithProvider()` (module `backend/src/knowledge/rag/embedding.util.ts`) appellent l'API Voyage AI pour les embeddings de la base de connaissances (RAG). Sans précaution, chaque exécution de test qui passe par l'un de ces appels facturerait un vrai appel API — ce qui devient rapidement coûteux et lent quand ces tests s'exécutent à chaque `npm test`/`npm run test:e2e`, en local comme en CI.

La solution : `backend/test/support/anthropic-mock.ts` et `backend/test/support/voyage-mock.ts` fournissent chacun un mock réutilisable du SDK correspondant (`@anthropic-ai/sdk`, `voyageai`), injecté via `jest.mock(...)` en tête de chaque fichier de test concerné (tous les `*.spec.ts` d'agents IA/RAG, et les `*.e2e-spec.ts` dont un endpoint déclenche un agent IA — `tickets`, `knowledge`, `diagnostics`, `automation`). Le mock Anthropic :

- répond avec une réponse `tool_use` **par défaut, réaliste, propre à chaque outil** (`suggest_ticket_details`, `continue_diagnostic`, `assist_technician`, `propose_knowledge_article`, `suggest_automation_script`, `evaluate_auto_resolution`) — la plupart des tests n'ont donc rien à configurer ;
- permet, via `queueAnthropicResponse(...)`, de simuler un scénario précis pour un seul appel (haute confiance, faible confiance, catégorie détectée, catégorie ambiguë, script proposé, etc.) ;
- permet, via `queueAnthropicError(...)`, de simuler une erreur ou un timeout de l'API, pour vérifier que `AiService` retombe bien sur son mode dégradé (RM-05) plutôt que de planter.

Le mock Voyage suit exactement le même principe (`queueVoyageResponse(...)`, `queueVoyageError(...)`), pour vérifier que `embedWithProvider()` bascule bien vers le vectoriseur local (hashing trick) quand `VOYAGE_API_KEY` est absente ou que l'appel échoue.

Les tests unitaires de `src/ai/ai.service.spec.ts` et `src/knowledge/rag/embedding.util.spec.ts` couvrent ainsi chaque agent/vectoriseur sur son chemin "réel" (mocké) ET son chemin dégradé (sans clé API), sans jamais toucher le réseau.

### La suite `@real-api` (`backend/test/live/`)

Trois tests, un par agent représentatif (Diagnostic, Help Desk, Technicien), appellent volontairement la vraie API Anthropic — sans mock — pour vérifier que les schémas d'outils (tool-use) fonctionnent encore réellement contre le modèle, ce que la suite mockée ne peut pas garantir par construction. (Voyage AI n'a pas son propre test `@real-api` dédié : `embedWithProvider()` est une fonction pure côté schéma de requête/réponse, moins sujette à dérive qu'un tool-use LLM — le mock unitaire suffit.)

Cette suite :
- **n'est jamais exécutée automatiquement** — ni par `npm test`, ni par `npm run test:e2e` (exclue via `testPathIgnorePatterns` dans `backend/test/jest-e2e.json`), ni par le pipeline CI (`.github/workflows/backend-tests.yml`, qui n'invoque jamais `test:integration:live`) ;
- nécessite une vraie clé `ANTHROPIC_API_KEY` configurée dans `backend/.env` ;
- se lance uniquement à la demande :

```bash
cd backend
npm run test:integration:live
```

N'ajoutez pas de nouveaux tests dans `test/live/` sans une bonne raison — la couverture de scénarios détaillée (confiance haute/faible, ambiguïté, erreurs) doit vivre dans `src/ai/ai.service.spec.ts`/`embedding.util.spec.ts` via les mocks, pas ici.

## Notifications asynchrones (Redis + BullMQ)

`NotificationsService.create()` (`backend/src/notifications/notifications.service.ts`) persiste la notification en base et la diffuse en temps réel (WebSocket) de façon **synchrone** — ces opérations sont rapides et in-process. L'envoi de l'email et des webhooks Teams/Slack, en revanche, dépend de services externes potentiellement lents (Resend, Teams, Slack) : plutôt que de faire attendre la requête qui a déclenché la notification (création de ticket, commentaire, changement de statut...), ces deux envois sont déportés vers une file BullMQ dédiée, `notifications-delivery` (`backend/src/notifications-delivery/`).

- **`NotificationsDeliveryService`** ajoute un job `email` et/ou un job `chat` à la file, chacun avec sa propre politique de retry (5 tentatives, backoff exponentiel à partir de 2s) — un canal en échec transitoire ne perd pas la notification.
- **`NotificationsDeliveryProcessor`** consomme ces jobs et appelle réellement `EmailService`/`ChatNotificationsService` — exactement la même logique métier qu'avant l'introduction de la file, seulement déplacée hors du chemin de requête.
- **Repli (RM-05)** : si Redis est indisponible (pas lancé en local, panne, timeout), `NotificationsDeliveryService.enqueueEmail()`/`enqueueChat()` renvoient `false` sans jamais lever, et `NotificationsService` retombe immédiatement sur l'envoi synchrone d'origine (même comportement qu'avant l'introduction de BullMQ), avec un simple avertissement dans les logs. La création de la notification elle-même n'échoue jamais à cause d'un problème Redis ou d'un envoi (synchrone ou en file) qui échoue.

En local, Redis est optionnel : sans lui, tout fonctionne exactement comme avant (envoi synchrone). Pour l'activer :

```bash
docker compose up -d redis
```

ou pointez `REDIS_URL` vers une instance existante (voir la table des variables d'environnement plus haut).

## Ports utilisés

| Service | Port | Note |
|---|---|---|
| Backend (NestJS) | `3000` | Configurable via la variable d'env `PORT` |
| Frontend (Next.js) | `3002` | Fixé dans `frontend/package.json` (`next dev -p 3002`) pour éviter le conflit avec le port 3000 du backend |
| PostgreSQL | `5432` | Local ou via Docker Compose |
| Redis | `6379` | Optionnel, local ou via Docker Compose — voir [Notifications asynchrones](#notifications-asynchrones-redis--bullmq) |
| Documentation Swagger | `http://localhost:3000/api/docs` | Backend uniquement, désactivée si `NODE_ENV=production` |

Si vous changez l'un des ports par défaut, mettez à jour en conséquence `FRONTEND_URL` (backend) et `NEXT_PUBLIC_API_URL` (frontend) pour que le CORS et les appels API continuent de fonctionner.

## Stack technique

- **Backend** : NestJS, TypeScript, Prisma (PostgreSQL)
- **Frontend** : Next.js, TypeScript, Tailwind CSS, Shadcn UI
- **Base de données** : PostgreSQL (locale ou via Docker Compose)
- **File d'attente** : Redis + BullMQ (envoi asynchrone des notifications, optionnel en local — voir [Notifications asynchrones](#notifications-asynchrones-redis--bullmq))
- **Conteneurisation** : Docker (`backend/Dockerfile`, `frontend/Dockerfile`) — voir [Alternative : tout démarrer avec Docker](#alternative--tout-démarrer-avec-docker)
- **Déploiement** : Render (Blueprint `render.yaml`, tiers gratuits) — voir [Déploiement (Render)](#déploiement-render)
