# Journal des modifications

Les changements notables d'AI Help Desk sont listés ici, du plus récent au plus ancien.

## [Non publié] — Correctif : la démo ne s'endort plus en semaine (21 décembre 2026)

### Corrigé
- **Mauvaise adresse du backend** dans les workflows « Réveil de la démo » et « Vérification de la démo ». L'adresse par défaut (`ai-help-desk-backend.onrender.com`, sans suffixe) est le service de quelqu'un d'autre : elle répondait 404, si bien que le vrai backend (`ai-help-desk-backend-32r3.onrender.com`, l'adresse que Render donne à chaque déploiement) n'était jamais réveillé, et l'alerte « Démo injoignable » (issue #21) était ouverte depuis le 16 décembre pour cette raison. Elle se fermera toute seule à la prochaine vérification réussie.
- **Réveils sautés par GitHub** : l'horaire « toutes les 10 minutes » n'a donné que 2 à 4 exécutions par jour du 15 au 21 décembre, au lieu d'environ 70. Le réveil reste maintenant ouvert et appelle la démo toutes les 9 minutes jusqu'à 20 h (heure de Montréal), 5 h 45 au plus par exécution. Un déclenchement par heure prend le relais si GitHub en saute un ; quand un réveil tourne déjà, les autres s'arrêtent tout de suite, sauf dans sa dernière heure, pour éviter tout trou.

### Changé
- Le bouton **Run workflow** garde maintenant la démo éveillée pendant une durée choisie (2 heures par défaut, 345 minutes au plus), au lieu d'un seul appel.

### Coût
- Aucun : le dépôt est public (minutes GitHub Actions gratuites) et la plage reste en semaine de 8 h à 20 h, soit environ 530 heures sur les 750 heures gratuites de Render par mois.

## [Non publié] — Étape 5 : alertes d'erreurs gratuites (16 décembre 2026)

### Ajouté
- **Courriel d'alerte aux administrateurs** quand le backend répond par une erreur serveur (5xx) : heure de Montréal, route (identifiants regroupés, sans la chaîne de requête), type et message de l'erreur, début de la trace, identifiant de requête. Il passe par le service de courriel déjà en place (Resend) : aucun compte de plus.
- **Limites anti-déluge** : une même erreur une fois par 30 minutes, au plus 4 alertes par heure et 20 par jour (le quota gratuit de Resend est respecté) ; les erreurs tues sont comptées et annoncées dans l'alerte suivante. Une alerte ratée ne casse jamais la réponse.
- **Workflow « Vérification de la démo »** : toutes les heures en semaine, de 8 h à 20 h, il vérifie que le backend (base de données comprise) et le frontend répondent. Sinon, il ouvre une seule issue « Démo injoignable », envoyée par courriel par GitHub, et la ferme tout seul au retour de la démo.
- **Capture d'un exemple de courriel d'alerte** (n° 13) pour la vidéo de l'étape 5, produite avec une erreur fictive par le même code que le backend.

### Configuration
- Rien à faire si `RESEND_API_KEY` est déjà définie : les admins actifs reçoivent les alertes. Optionnel : `ERROR_ALERTS_TO` (autres destinataires), `ERROR_ALERTS_ENABLED=false` (couper), `ERROR_ALERTS_COOLDOWN_MINUTES`, `ERROR_ALERTS_MAX_PER_HOUR`, `ERROR_ALERTS_MAX_PER_DAY`.

### Proposé, pas mis en place
- Sentry (forfait gratuit) regrouperait les erreurs et suivrait aussi celles du navigateur, mais demande d'ouvrir un compte.

## [Non publié] — Étape 5 : tests automatisés du navigateur (16 décembre 2026)

### Ajouté
- **Tests du navigateur (Playwright)**, dans un nouveau dossier `e2e/`. Un vrai navigateur refait les parcours clés : connexion (mauvais mot de passe, bouton œil, déconnexion), création d'un billet par un employé, et l'écran d'arrivée de chaque rôle (admin, superviseur, technicien, employé), y compris le tableau de bord fermé à l'employé.
- **Workflow GitHub Actions « Browser tests (Playwright) »** : il tourne à chaque pull request et à chaque passage sur `master`, sur une base Postgres jetable créée pour le job. La démo Render et sa base ne sont jamais touchées, et rien n'est payé : ni compte externe ni appel à une IA.
- **Captures d'écran automatiques de la double authentification** (page Sécurité, code QR, codes de secours, option « Exiger », connexion avec le code) pour la vidéo de l'étape 5. Elles sont produites à chaque exécution, dans l'artefact `captures-etape-5`. Elles viennent d'un compte admin jetable, et la clé texte et les codes de secours sont floutés à l'image.

## [Non publié] — Étape 5 : double authentification pour les admins (15 décembre 2026)

### Ajouté
- **Tous les comptes** : nouvelle page **Sécurité** (menu Mon compte). On y active la double authentification avec une application d'authentification (Microsoft Authenticator, Google Authenticator ou une autre) : la page affiche un **code QR** à scanner avec l'application, avec, en solution de rechange, la clé à saisir à la main et un lien qui ouvre l'application sur le téléphone. Elle demande ensuite le code à 6 chiffres pour confirmer. Le code QR est dessiné dans le navigateur (bibliothèque `qrcode`) : la clé ne passe par aucun service externe.
- **Codes de secours** : à l'activation, 10 codes à usage unique (format `XXXX-XXXX`) s'affichent une seule fois, avec les boutons Copier et Télécharger. Ils servent si le téléphone est perdu. On peut en générer de nouveaux depuis la page Sécurité ; les anciens cessent alors de fonctionner.
- **Connexion en deux étapes** : après le bon mot de passe, un compte qui a activé la double authentification doit entrer le code de son application, ou un code de secours. L'étape expire après 5 minutes.
- **Admin, Configuration** : case **Exiger la double authentification pour les administrateurs**. Une fois cochée, un admin qui ne l'a pas encore activée est envoyé sur la page Sécurité et ne peut rien faire d'autre tant qu'il ne l'a pas activée. Les autres rôles ne sont pas touchés.
- **Admin, Utilisateurs** : colonne **Double auth.** et bouton **Réinit. double auth.** pour aider une personne qui a perdu son téléphone. Ses sessions ouvertes sont fermées et elle la réactive à sa prochaine connexion.
- **Journal des connexions** : trois nouvelles raisons, « Code de double authentification incorrect », « Trop de codes incorrects » et « Connexion avec un code de secours ». Le journal d'audit trace l'activation, la désactivation, l'utilisation d'un code de secours et chaque réinitialisation par un admin.
- **API** : `POST /auth/login/mfa`, `GET /auth/mfa/status`, `POST /auth/mfa/setup`, `POST /auth/mfa/confirm`, `POST /auth/mfa/recovery-codes`, `POST /auth/mfa/disable`, `POST /users/:id/mfa/reset` (admin).

### Protections
- La clé de chaque compte est chiffrée en base (AES-256-GCM) : une copie de la base seule ne permet pas de produire des codes. Les codes de secours sont stockés hachés.
- Un même code à 6 chiffres ne peut pas servir deux fois, même par deux requêtes simultanées.
- Après 5 codes faux en 15 minutes, le compte refuse les codes pendant un moment, en plus de la limite de 5 essais par minute par adresse IP.
- Le jeton de la deuxième étape est signé avec une clé à part : il ne peut jamais servir de jeton d'accès.

### Pour ne bloquer personne
- La case est **décochée par défaut** : après la mise à jour, rien ne change tant qu'un admin ne l'a pas cochée.
- Seul un admin qui a déjà activé la double authentification sur son propre compte peut cocher la case.
- Quand elle est exigée, un admin ne peut pas la désactiver sur son compte. Un admin ne peut pas réinitialiser la sienne : il faut un autre admin, ou un code de secours.
- Les comptes de démonstration en lecture seule ne sont pas concernés : la démo s'ouvre comme avant.

### Configuration
- `MFA_ENCRYPTION_KEY` (backend, recommandée) : clé de chiffrement des clés de double authentification, au moins 32 caractères aléatoires. Sans elle, la clé est dérivée de `JWT_SECRET`, ce qui fonctionne sans rien changer sur Render ; mais changer `JWT_SECRET` obligerait alors chaque compte à refaire l'activation. Définissez-la avant que les admins activent la double authentification.
- `MFA_ISSUER` (optionnelle) : nom affiché dans l'application d'authentification. Défaut : `AI Help Desk`.
- Migration `20261215160000_admin_mfa` : nouvelles colonnes, toutes vides ou à `false` par défaut. Appliquée automatiquement au démarrage du backend.

### Vérifié
- Backend : 406 tests (dont les vecteurs officiels de la norme RFC 6238 pour les codes à 6 chiffres), compilation, ESLint (0 erreur).
- Frontend : vérification des types, ESLint (0 erreur, 0 avertissement) et build.

## [Non publié] — Étape 4.5 : réveil gratuit de la démo (12 décembre 2026)

### Ajouté
- **Démo** : workflow GitHub `Réveil de la démo` (`.github/workflows/reveil-demo.yml`). Il appelle le backend (`/api/v1/health`) et le frontend (`/login`) toutes les 10 minutes, du lundi au vendredi de 8 h à 20 h, heure de Montréal (9 h à 21 h à l'heure d'été). Pendant cette plage, la démo s'ouvre tout de suite au lieu d'attendre environ une minute.
- **Démo** : bouton **Run workflow** dans l'onglet Actions de GitHub pour réveiller la démo à la main, à n'importe quelle heure, avant une entrevue.

### Pourquoi pas jour et nuit
- Render accorde 750 heures gratuites par mois pour tout l'espace de travail. Deux services éveillés en continu en demanderaient environ 1 490 : Render suspendrait la démo jusqu'au mois suivant. La plage choisie en consomme environ 550, ce qui laisse de la marge pour les visites du soir et de la fin de semaine.

### Coût et réglages
- Aucun changement sur Render ni dans `render.yaml`, aucun forfait payant. Les minutes GitHub Actions sont gratuites pour un dépôt public.
- Si Render ne répond pas, le workflow affiche un avertissement au lieu d'échouer, pour ne pas envoyer un courriel toutes les 10 minutes.
- Adresses modifiables sans toucher au fichier, par les variables de dépôt `DEMO_BACKEND_URL` et `DEMO_FRONTEND_URL`.

## [Non publié] — Étape 4.4 : Node 22 et dépendances à jour (12 décembre 2026)

### Modifié
- **Node 22 partout** : les Dockerfiles (`node:22-slim`), la CI GitHub et le champ `engines` étaient déjà sur Node 22. Ajout d'un fichier `.nvmrc` pour que le poste de développement utilise la même version, et des types `@types/node` du backend alignés sur Node 22 (ils suivaient Node 24).
- **Dépendances à jour**, backend et frontend, sans changement de version majeure : NestJS 11.2, Prisma 7.10 (le client et l'outil en ligne de commande sont maintenant sur la même version, ils étaient décalés), Resend 6.44, Throttler 6.8, Helmet 8.3.1, Base UI 1.9, lucide-react 1.91, Recharts 3.11, ESLint et Prettier.
- Les planchers de version de `package.json` suivent ce qui est réellement installé, pour qu'un `npm ci` sur Render reproduise exactement l'environnement testé.

### Vérifié
- `npm audit --omit=dev` : 0 vulnérabilité dans ce qui part en production, backend et frontend.
- Backend : compilation, 334 tests et ESLint (0 erreur). Frontend : compilation, vérification des types, ESLint et build.

### Pas fait volontairement
- Les montées de version majeures (NestJS 12, SDK Anthropic 1.x, TypeScript 7, ESLint 10, Prisma 8 encore en préversion) changent des API : chacune mérite sa propre étape avec ses tests.
- Une alerte « modérée » reste sur `glob`, utilisé seulement par les outils de test et de compilation (Jest, Nest CLI). Elle ne touche pas l'application en production ; la corriger demande NestJS CLI 12.

## [Non publié] — Étape 4.3 : journal des connexions (12 décembre 2026)

### Ajouté
- **Admin** : nouvelle page **Connexions** (menu Administration). Elle liste chaque tentative de connexion, réussie ou non, avec la date, le compte, la raison d'un échec (compte inconnu, mot de passe incorrect, compte désactivé…), l'adresse IP et le navigateur. Filtres par résultat, par email et par dates.
- **Admin** : résumé des 24 dernières heures (réussites, échecs) et alerte « À surveiller » quand un compte ou une adresse IP cumule 5 échecs ou plus, avec un lien pour afficher ces échecs.
- **API** : `GET /admin/login-events` (admin seulement).

### Sécurité et vie privée
- La personne qui se connecte reçoit toujours le même message « Identifiants invalides ». La raison précise n'est visible que de l'admin, pour ne pas aider à deviner quels comptes existent.
- L'email d'un compte inconnu est masqué dans le journal (`j***@domaine.com`) : une faute de frappe, comme un mot de passe tapé dans le champ email, n'y apparaît jamais en clair.
- Les entrées sont purgées après 90 jours (`LOGIN_EVENTS_RETENTION_DAYS`), car les adresses IP sont des données personnelles.
- La page et la route sont refusées au compte de démonstration en lecture seule.
- L'écriture du journal ne bloque jamais une connexion : si elle échoue, la connexion se fait quand même et l'erreur est notée dans les journaux du serveur.

### Base de données
- Migration `20261212210000_login_events` : nouvelle table `login_events` et type `LoginEventReason`. Render l'applique au déploiement, sans action manuelle.

## [Non publié] — Étape 4.2 : quota d'IA par utilisateur (12 décembre 2026)

### Ajouté
- **Admin** : nouveau réglage **Quota d'IA par utilisateur (24 h)** dans Configuration. Il fixe le nombre maximal de demandes à l'assistant IA par personne sur 24 heures glissantes (30 par défaut, 0 = illimité, 1000 au plus). Chaque changement est inscrit au journal d'audit, avec l'ancienne et la nouvelle valeur.
- **Tous** : quand la limite est atteinte, l'assistant répond par un message clair qui dit la limite, dans combien de temps une demande se libère et que l'on peut remplir le formulaire soi-même en attendant. Le formulaire de nouvelle demande reste utilisable.
- **API** : `GET /ai/quota/me` donne à la personne connectée sa limite, ses demandes utilisées, celles qui restent et, si elle est bloquée, l'heure où une demande se libère.

### Comment ça compte
- Seules les réponses réellement facturées par le fournisseur d'IA comptent. Le mode dégradé (sans clé API, agent désactivé ou appel en échec) ne coûte rien et ne consomme donc pas le quota.
- Le quota s'applique au diagnostic d'une nouvelle demande, à la conversation de diagnostic et à l'assistance technicien. La vérification se fait avant toute écriture en base : un refus ne laisse aucune conversation vide.
- La résolution automatique, lancée par le système et non par une personne, reste hors quota.
- Le plafond commun du compte de démonstration (`READ_ONLY_AI_DAILY_LIMIT`) reste en place en plus de ce quota.

### Base de données
- Migration `20261212190000_ai_quota_per_user` : nouvelle colonne `system_settings.ai_daily_quota_per_user` (30 par défaut) et index sur `ai_messages.created_at` pour compter vite les appels récents. Render l'applique au déploiement, sans action manuelle.

## [Non publié] — Étape 4.1 : afficher le mot de passe (12 décembre 2026)

### Ajouté
- **Tous** : un bouton en forme d'œil dans le champ mot de passe de la page de connexion, pour afficher ou masquer ce qu'on vient de taper et repérer une faute de frappe avant d'envoyer.
- **Admin** : le même bouton sur les champs mot de passe de la création d'un compte et de la réinitialisation du mot de passe d'un utilisateur.

### Accessibilité
- Le bouton se joint au clavier (Tab, puis Entrée ou Espace), ne soumet pas le formulaire et annonce son état aux lecteurs d'écran (« Afficher le mot de passe » / « Masquer le mot de passe », `aria-pressed`).
- Le mot de passe est masqué par défaut et redevient masqué quand le champ est désactivé.

## [Non publié] — Un espace par rôle (11 décembre 2026)

### Ajouté
- **Employé** : page **Mon espace** avec ses demandes en cours, résolues sur 30 jours et à évaluer, le suivi de chaque demande en trois étapes (Reçue, En traitement, Résolue) avec le nom du technicien, et un graphique des demandes des 6 derniers mois.
- **Technicien** : page **Ma journée** avec ses tickets à traiter, ses délais en danger, ses résolutions sur 7 jours et sa satisfaction moyenne sur 30 jours, la liste « À faire en premier » et deux graphiques (résolutions sur 14 jours, file par priorité).
- **Superviseur, admin** : ligne **À traiter maintenant** sur le tableau de bord, qui compte les tickets non assignés, en retard ou escaladés et ouvre la liste déjà filtrée.
- **Tous** : liens directs vers une vue de la liste des tickets (`/tickets?vue=SLA`, `?vue=OPEN&tri=SLA`, `?statut=ESCALATED`…).

### Modifié
- L'employé et le technicien arrivent sur **Mon espace** après la connexion, au lieu de leur liste. L'entrée **Mon espace** est en tête du menu.

### Sécurité et vie privée
- Aucun nouvel accès côté serveur : les espaces sont calculés à partir de la liste que le serveur renvoie déjà à la personne connectée. Un employé ne voit que ses demandes, un technicien que ses propres chiffres, jamais ceux de ses collègues.

## [Non publié] — Plus simple pour chaque rôle (11 décembre 2026)

### Ajouté
- **Tous** : un écran « Connexion au serveur… » remplace la page blanche quand le serveur gratuit sort de veille (jusqu'à une minute).
- **Tous** : recherche instantanée dans la liste des tickets (référence, titre, personne, catégorie, équipement), sans tenir compte des accents, avec la touche **/** comme raccourci. Le nombre de résultats s'affiche.
- **Tous** : vues rapides selon le rôle. Employé : En cours, Résolues. Technicien : À traiter, Délai en danger. Superviseur et admin : en plus, Non assignés.
- **Technicien, superviseur, admin** : tri par échéance la plus proche.
- **Employé** : entrée « Signaler un problème » dans le menu, et bouton du même nom quand la liste est vide.
- **Technicien** : Ctrl+Entrée envoie un commentaire.
- **Admin** : recherche dans la liste des utilisateurs.

### Modifié
- Le superviseur et l'admin arrivent sur le tableau de bord après la connexion. L'employé et le technicien arrivent sur leur liste.
- La liste s'intitule « Mes demandes » pour l'employé et « Mes tickets » pour le technicien. La colonne Employé est masquée pour l'employé, et une colonne Technicien s'affiche pour le superviseur et l'admin.
- Les filtres de la liste des tickets restent en place en revenant d'un ticket.
- Le rôle s'affiche en français dans la barre du haut (Technicien au lieu de TECHNICIAN).
- La liste des tickets et celle des utilisateurs défilent horizontalement sur téléphone au lieu d'être coupées.
- Le formulaire de réinitialisation du mot de passe reçoit le curseur à son ouverture, même si l'admin a cliqué en bas de la liste.

## [Non publié] — Correctifs de sécurité et « Mot de passe oublié » (11 décembre 2026)

### Ajouté
- **Mot de passe oublié** : lien sur la page de connexion, courriel avec un lien à usage unique valable 30 minutes (`PASSWORD_RESET_TOKEN_TTL_MINUTES`). Le jeton est aléatoire, stocké haché (SHA-256) et invalidé après usage. La réponse est identique que le compte existe ou non, et les demandes sont limitées (par adresse IP et par compte). Les comptes en lecture seule et de démonstration ne peuvent pas être réinitialisés.
- **Réinitialisation par l'administrateur** : bouton « Mot de passe » dans Administration → Utilisateurs, solution de repli quand aucun service de courriel n'est configuré.
- Variables d'environnement `EMAIL_FROM`, `TRUST_PROXY_HOPS`, `DEMO_STAFF_LOGIN_ENABLED`, `PASSWORD_RESET_TOKEN_TTL_MINUTES` (voir le README).
- En-têtes de sécurité HTTP sur le frontend (interdiction d'affichage dans un cadre, `nosniff`, politique de référent, HSTS en production).

### Modifié
- Un changement de mot de passe, une désactivation ou une réinitialisation ferme toutes les sessions du compte. Les rôles et la désactivation s'appliquent dès la requête suivante, au lieu d'attendre l'expiration du jeton (jusqu'à 1 h).
- Les connexions temps réel (sockets) vérifient le compte en base et se ferment à l'expiration du jeton.
- Les comptes de démonstration du personnel (`@demo.example` hors lecture seule) ne peuvent plus se connecter, sauf si `DEMO_STAFF_LOGIN_ENABLED=true`.
- Le backend lit l'adresse IP réelle des visiteurs derrière le proxy de Render, pour que la limitation du nombre de requêtes vise chaque visiteur et non tout le monde à la fois.
- Pièces jointes : vérification de l'accès au ticket et du contenu réel du fichier avant tout enregistrement, stockage en base de données (elles survivent aux redémarrages). Les anciennes pièces jointes sur disque restent lisibles.
- Node.js 22 (Node 20 n'est plus maintenu), Next.js 16.5.1 et mise à jour des dépendances : plus aucune alerte côté frontend, et les alertes restantes côté backend ne touchent que les outils de développement.
- Le conteneur du backend ne tourne plus avec l'utilisateur `root`.

### Corrigé
- La fiche d'un élément de configuration ne montre plus à un employé les titres des tickets des autres employés.
- Les courriels de notification échappent le texte inséré, ce qui empêche l'injection de HTML.
- Les mots de passe sont limités à 72 caractères, la limite de bcrypt.
