# Guide : activer la double authentification sur la démo Render

Ce guide reprend, dans l'ordre, la mise en route faite le 16 décembre 2026 sur la démo. Il faut une dizaine de minutes et un téléphone avec une application d'authentification (Microsoft Authenticator, Google Authenticator ou une autre).

Sur Render, le frontend et le backend sont deux services **Web Service** (Docker). Seul le **backend** reçoit la nouvelle variable.

## 1. Ajouter la clé de chiffrement sur le backend

1. Ouvrez le tableau de bord Render, puis le service **ai-help-desk-backend**.
2. Menu **Environment**, puis **Edit**.
3. **Add variable** : clé `MFA_ENCRYPTION_KEY`. Pour la valeur, cliquez sur **Generate** : Render crée une valeur aléatoire. Ne la copiez nulle part ailleurs.
4. **Save Changes**. Render redéploie le backend ; attendez la fin du redéploiement (statut « Live »).

Pourquoi : cette clé chiffre la clé de double authentification de chaque compte en base. Sans elle, l'application en dérive une de `JWT_SECRET`, ce qui fonctionne aussi, mais changer `JWT_SECRET` plus tard obligerait tout le monde à refaire l'activation. Ajoutez-la **avant** que les admins activent la double authentification : la changer ensuite oblige aussi à refaire l'activation (les codes de secours, eux, continuent de fonctionner).

## 2. Activer la double authentification sur votre compte admin

1. Reconnectez-vous à la démo avec votre compte admin.
2. En bas du menu, ouvrez **Mon compte → Sécurité**. *(capture 02)*
3. Cliquez sur **Activer la double authentification**.
4. Dans Microsoft Authenticator : **Ajouter un compte**, puis scannez le **code QR** affiché. Pas de caméra : choisissez **Saisir une clé** et tapez la clé affichée sous le code. *(capture 03)*
5. Entrez le code à 6 chiffres que montre l'application, puis **Confirmer**. *(capture 04)*
6. La page affiche **10 codes de secours**. Copiez-les ou téléchargez-les (.txt) et rangez-les à l'abri (gestionnaire de mots de passe, papier rangé). Ils ne seront plus affichés. Cochez « J'ai mis ces codes à l'abri », puis **Terminé**. *(captures 05 et 06)*

## 3. L'exiger de tous les administrateurs

1. **Administration → Configuration**.
2. Cochez **Exiger la double authentification pour les administrateurs**, puis **Enregistrer**. *(capture 07)*

La case ne peut être cochée que par un admin qui a déjà activé la double authentification sur son propre compte. Un autre admin qui ne l'a pas encore activée est envoyé sur la page Sécurité à sa prochaine action. Les comptes de démonstration en lecture seule ne sont pas concernés : la démo s'ouvre comme avant.

## 4. Ce qui change à la connexion

Après le mot de passe, la page demande le code à 6 chiffres de l'application. *(capture 09)* Téléphone perdu : le lien **Téléphone perdu ? Utiliser un code de secours** accepte un des 10 codes, une seule fois chacun. *(capture 10)* Un autre admin peut aussi utiliser **Réinit. double auth.** dans **Administration → Utilisateurs**, où la colonne « Double auth. » montre qui l'a activée. *(capture 08)*

## Captures d'écran

Les captures numérotées viennent du workflow GitHub Actions **Browser tests (Playwright)**, artefact `captures-etape-5`. Elles sont prises sur une base jetable, avec un compte admin de démonstration créé pour le test puis détruit ; la clé texte et les codes de secours sont floutés. Aucune vraie clé ni vrai code QR de la démo n'y apparaît.

| N° | Écran |
|---|---|
| 01 | Page de connexion |
| 02 | Page Sécurité, avant l'activation |
| 03 | Code QR à scanner et clé de rechange (floutée) |
| 04 | Code à 6 chiffres saisi |
| 05 | Les 10 codes de secours (floutés) |
| 06 | Double authentification activée |
| 07 | Configuration : option « Exiger » cochée |
| 08 | Utilisateurs : colonne « Double auth. » |
| 09 | Connexion : étape du code à 6 chiffres |
| 10 | Connexion : code de secours |
| 11 | Tableau de bord après la connexion avec le code |
| 12 | Journal des connexions |
