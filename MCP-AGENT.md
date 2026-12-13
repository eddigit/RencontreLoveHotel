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
Lecture : `platform_overview`, `registrations_recent`, `member_get`, `members_search`, `member_notes_list`, `moderation_queue_list`, `moderation_case_get` (avec preuves : signalement, déclaration, contenu signalé, profil, autres dossiers, doublons), `moderation_conversation_read` (motif ≥ 12 caractères, inscrit au registre de conformité), `moderation_keywords_list`, `events_list`, `event_get`, `broadcast_preview`, `broadcast_history`, `stats_timeseries`, `feedback_list`, `conciergerie_list`, `photo_verifications_list`, `audit_log_list`, `technical_health`.
Écriture (motif de 8 caractères minimum, journalisée dans `admin_audit_log` avec `via: mcp_agent`) :
`moderation_decide`, `moderation_queue_set_status`, `moderation_queue_set_status_batch`, `moderation_cases_merge`, `moderation_keyword_set`, `member_set_status`, `member_message_send`, `member_note_add`, `event_create`, `event_update`, `event_set_publication`, `broadcast_send`, `feedback_set_status`, `feedback_set_status_batch`, `feedback_reply`, `conciergerie_reply`, `photo_verification_decide`.

## Garde-fous
- Comptes administrateurs/modérateurs et compte de l'agent : jamais ciblés.
- Décisions de modération consignées comme **prises par un agent automatisé**, avec renvoi vers le recours.
- Pas de suppression de compte (irréversible) : le bannissement suffit.
- L'image de preuve des vérifications photo et l'e-mail des membres ne sont jamais exposés.
- `member_message_send`, `feedback_reply` et `conciergerie_reply` écrivent dans l'application, sans e-mail ni notification push.
- `broadcast_send` : notification dans l'application seulement, membres actifs, 2000 destinataires au plus, une annonce de l'agent toutes les 20 h, nombre de destinataires confirmé par `broadcast_preview`. L'e-mail groupé reste à l'écran Animation (humain).
- `event_create` crée un brouillon invisible des membres sauf `publish: true` ; pas de suppression d'événement.
- Sanctions toujours dossier par dossier : les outils « batch » ne changent que des statuts.
