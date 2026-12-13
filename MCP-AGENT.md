# Serveur MCP de l'agent Joug (modération et réponses)

Point d'entrée : `POST https://rencontrelovehotel.com/api/mcp` (domaine canonique ; les anciennes adresses redirigent).
Transport : MCP « Streamable HTTP » sans flux serveur (réponses JSON). Éteint par défaut (503).

## Activation (Vercel > Settings > Environment Variables, Production)
- `MCP_AGENT_TOKEN` : jeton aléatoire d'au moins 32 caractères (ex. `openssl rand -hex 32`).
- `MCP_AGENT_USER_ID` : UUID d'un compte **administrateur dédié** à l'agent (« Équipe Joug »). Il sert d'auteur dans le journal d'audit, les décisions et les messages.
Ne jamais écrire ces valeurs dans le dépôt.

## Authentification
`Authorization: Bearer <jeton>` (recommandé), ou `x-mcp-token: <jeton>`, ou `?key=<jeton>` pour les connecteurs qui n'acceptent qu'une URL (le jeton apparaît alors dans les journaux d'accès : le renouveler en cas de doute).

## Outils
Lecture : `platform_overview`, `registrations_recent`, `member_get`, `moderation_queue_list`, `moderation_case_get`, `feedback_list`, `photo_verifications_list`.
Écriture (motif de 8 caractères minimum, journalisée dans `admin_audit_log` avec `via: mcp_agent`) :
`moderation_decide`, `moderation_queue_set_status`, `member_set_status`, `member_message_send`, `feedback_set_status`, `photo_verification_decide`.

## Garde-fous
- Comptes administrateurs/modérateurs et compte de l'agent : jamais ciblés.
- Décisions de modération consignées comme **prises par un agent automatisé**, avec renvoi vers le recours.
- Pas de suppression de compte (irréversible) : le bannissement suffit.
- L'image de preuve des vérifications photo et l'e-mail des membres ne sont jamais exposés.
- `member_message_send` n'envoie pas de notification push.
