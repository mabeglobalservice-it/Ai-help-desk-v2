# docs/07-architecture-logicielle.md §10, docs/14-plan-deploiement-cloud.md §3
# Build multi-etapes : la premiere etape (deps) n'installe que ce qui est
# necessaire a `npm ci` (package*.json + prisma/schema.prisma, requis par le
# hook postinstall "prisma generate") pour profiter du cache Docker sur les
# dependances meme quand seul le code source change. `node:22-slim` (Debian,
# glibc) plutot qu'une image alpine : bcrypt (dependance native) a des
# binaires precompiles fiables pour glibc, evitant d'avoir a installer une
# chaine de compilation (python3/make/g++) juste pour construire l'image.
# tsconfig*.json doivent etre presents AVANT `npm ci` : le hook postinstall
# "prisma generate" lit tsconfig.json pour decider le style d'extension des
# imports qu'il ecrit dans generated/prisma/*.ts (".js", correct et
# compatible avec la compilation tsc qui suit) — sans lui, il ecrit des
# imports en ".ts" a la place, qui compilent tel quel (tsc ne les reecrit
# pas) et cassent au demarrage avec "Cannot find module './internal/
# class.ts'" (Node ne peut pas requerir un .ts directement). Cause reelle du
# premier vrai echec de docker-build.yml en CI, introuvable sans reproduire
# exactement le sous-ensemble de fichiers que copie cette etape (voir
# l'historique Git de ce fichier pour le detail du diagnostic).
FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json tsconfig.json tsconfig.build.json ./
COPY prisma ./prisma
RUN npm ci

FROM deps AS build
COPY . .
RUN npm run build

# Etape finale : garde node_modules complet (y compris les devDependencies,
# notamment le CLI "prisma" nécessaire à `prisma migrate deploy` au
# demarrage) plutot que de le purger — ce projet vise pour l'instant un
# deploiement a instance unique (docs/14 §4, V1-V3 sur Render/Railway), donc
# le compromis simplicite > taille d'image est deliberement accepte ici.
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
# Le conteneur ne tourne plus en root : l'utilisateur `node` (fourni par
# l'image officielle) suffit, l'application n'écrit plus sur le disque (les
# pièces jointes sont stockées en base).
COPY --from=build --chown=node:node /app/node_modules ./node_modules
# `dist/generated` (le client Prisma compile, importe par le code compile
# via des chemins relatifs comme "../../generated/prisma/client") est deja
# inclus dans cette copie de dist/ — pas besoin de copier /app/generated
# separement, il ne contient que les sources .ts pre-compilation, jamais
# executees directement.
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/package.json ./package.json
# Prisma 7 : `prisma migrate deploy` (et tout le CLI) lit la config
# datasource depuis ce fichier, pas seulement depuis prisma/schema.prisma —
# sans lui, la commande echoue avec "datasource.url property is required in
# your Prisma config file", meme avec DATABASE_URL correctement definie.
# Trouve et corrige lors du premier run reel de docker-build.yml en CI (le
# seul environnement ou ce fichier manquant se manifestait — un test hors
# conteneur avec le repo complet present ne peut pas reveler ce genre
# d'omission de COPY).
COPY --from=build --chown=node:node /app/prisma.config.ts ./prisma.config.ts

USER node

EXPOSE 3000

# `prisma migrate deploy` applique les migrations en attente (idempotent,
# sans invite interactive) avant de demarrer le serveur — sûr pour une seule
# instance ; a revisiter si ce projet passe un jour a plusieurs replicas
# (docs/14 §4, V4+/Azure) pour eviter des migrations concurrentes.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/src/main.js"]
