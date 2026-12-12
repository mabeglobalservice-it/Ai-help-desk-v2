# Journal des modifications

Les changements notables d'AI Help Desk sont listés ici, du plus récent au plus ancien.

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
