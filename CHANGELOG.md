# Journal des modifications

Les changements notables d'AI Help Desk sont listés ici, du plus récent au plus ancien.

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
