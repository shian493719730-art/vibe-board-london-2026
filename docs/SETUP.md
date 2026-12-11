# Run your own Vibe Board

Use Node.js 24+. `npm ci`, `npm run build`, `npm start`, then open http://127.0.0.1:3000. The build bundles the web client and Worker; it downloads pinned Three.js and Vanta assets. The canvas works without credentials. `npm run check` checks the local page/catalog and denied unauthorized calls without model generation.

## Supabase

Create your own Supabase project. Apply the numbered SQL files **003 through 023 in order**, once each in its SQL editor or migration system. Files 001 and 002 describe the earlier prototype and are not part of this workspace schema. Migrations are not all idempotent; keep a deployment ledger rather than reapplying everything.

The migrations create boards/members/invitations, private Storage, Realtime, conversations, append-only audit, organization/policy/budget tables, notifications/questions/quiz, first contributions, personal settings, private Batch state and scheduled briefs. Migration 011 removes inappropriate maintenance privileges; do not omit it.

Copy `.env.example` to `.env`. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Enable email sign-in and configure the app's exact origin and `/workspace/` callback URL in Supabase Auth. Email link/code behavior depends on your email template. Sign in, create a cloud board, and invite an editor or reviewer. Each invitation is once-only, valid 24 hours and can specify a mentor/responsibility.

The runtime needs no service-role key or database password. Migration administration is a separate privileged task.

## Model service and authoritative budgets

`src/directory.json` is a directory snapshot, not bundled credentials. Replace it using `config/model-directory.example.json` or edit its connections: stable `id`, `name`, `baseUrl`, `protocol` (`responses`, `chat`, `anthropic`), exact accessible `models` and `defaultModel`. Mark media-only IDs with `modelInfo.textOutput: false`. Set `MODEL_KEYS_JSON` to the corresponding server-only connection IDs and keys. Rebuild after directory edits; restart after environment edits.

Set `PREFERRED_MODEL_ROUTE_JSON` to an accessible Codex route if desired. Preference never overrides privacy/provider restrictions, independent review or failed verification. Credential-specific verification scopes start empty for a new installation. Do not copy this deployment's successful receipts onto a different key.

Generate a long random `MODEL_POLICY_SIGNING_KEY` outside source control, configure it in the server's secret manager, and write the **same value** into the private database table as the database administrator:

```sql
insert into vibe_private.runtime_secret(id, value)
values (true, '<THE_SAME_PRIVATE_RANDOM_SECRET>')
on conflict (id) do update set value = excluded.value;
```

Never put the real value in this file, frontend code, a ticket, URL or a public SQL commit. The signature binds model reservations and completions to the authenticated actor, board and current policies. The key also protects encrypted connector/Batch state; rotating it requires a deliberate migration of existing encrypted data.

For AI work, open a cloud board and confirm model-call scope in **Management → Access**. Consent lasts at most 12 hours and is revocable. Project agents require owner/editor membership. Model/API keys stay server-side. Set actual prices and budget caps in Management; missing prices stay unknown rather than being advertised as free.

## Background private briefs

Enable the Supabase `pg_cron`/`pg_net` extensions as your project permits. After publishing a Worker, set the private callback and schedule dispatch as the database administrator:

```sql
update vibe_private.runtime_secret
set brief_webhook = 'https://YOUR_APP/workspace-api/internal/daily-brief'
where id = true;
select cron.schedule('vibe-board-daily-source-digests', '* * * * *',
  'select public.dispatch_daily_briefs()');
```

Create one named schedule; inspect an existing schedule before recreating it. Each user must separately opt into their personal brief and AI generation, choose time/timezone, and retain board membership. The callback verifies a short-lived HMAC job claim and the same authoritative budget checks. Up to two sequential model attempts per claim and bounded dispatch retries are allowed. A source digest works without AI opt-in. Briefs stay private; IM forwarding uses separate exact-message confirmation.

To disable this installation's dispatcher, unschedule that named job. A member can also disable their own personal schedule in Inbox.

## Optional organization connectors and Batch

Management → Integrations stores encrypted IM/context credentials server-side. Supply your own Slack/Feishu/DingTalk/WeCom webhook or Jira/GitHub/Feishu context credentials. Every outgoing message previews sender, recipient and exact body and requires a new one-use confirmation. Context reads are bounded and reject unsafe URLs and redirects. Live organization credentials are not bundled or claimed verified.

The Batch UI is for eligible official OpenAI models. It needs appropriate Files and Batches API key scopes and provider/model support. Normal Responses access does not imply Batch access. Current preview credentials lack Files permission; a failed create does not count as a submitted Batch job.

SAML/custom OIDC/Keycloak sign-in requires your organization's configuration and the applicable Supabase plan. Feishu/DingTalk native OAuth is not assumed.

## Deploy

Deploy `dist/server/index.js` to a Worker-compatible host, with runtime secret bindings for the Supabase settings, `MODEL_KEYS_JSON` and `MODEL_POLICY_SIGNING_KEY`. Preserve your deployment's own hosting/project identity. Configure Auth callback URLs for the final origin. The public preview's project ID is not required to run your own copy.

## Native Codex and speech

See [COMPUTER](COMPUTER.md). The local companion is intentionally loopback-only. A cloud Worker cannot directly control a user's desktop or run their local Whisper process.
