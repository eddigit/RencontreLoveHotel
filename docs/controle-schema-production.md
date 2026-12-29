# Contrôle du schéma de production (`npm run check:migrations`)

Étape obligatoire de `npm run verify:release`. Elle compare la structure déclarée dans `migrations/*.sql` avec la base de production. Lecture seule.

## Accès

- Compte Postgres `joug_schema_check` : lit la structure (catalogue système), n'a aucun droit sur les tables, donc aucune donnée de membre.
- Bitwarden Secrets Manager, projet `MYBOTIA-PROD`, nom `JOUG_RENCONTRE_SCHEMA_CHECK_DATABASE_URL`.

Le script prend la première source disponible :

1. variable `JOUG_SCHEMA_CHECK_DATABASE_URL` ;
2. variable `DATABASE_URL` ;
3. Bitwarden, si `bws` est installé et `BWS_ACCESS_TOKEN` présent dans l'environnement ;
4. CLI Vercel connectée au compte de l'équipe (fonctionne aussi dans un clone non relié).

Ne jamais écrire la valeur dans un fichier du dépôt, un ticket ou un journal. En cas d'échec, le message indique la source en cause sans afficher de valeur.

## Affichage de la messagerie (`npm run check:messaging-layout`)

Autre étape de `verify:release` (LHR-74) : la vraie page de conversation est affichée dans un navigateur, de 320 à 1 440 px, avec des messages fictifs, puis mesurée.

- Chrome installé suffit. `npx playwright-core install webkit` ajoute le moteur de Safari, utilisé dès qu'il est présent.
- `LAYOUT_ENGINES=chromium,webkit` rend les deux moteurs obligatoires.
