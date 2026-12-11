# Run your own Vibe Board

The public repository builds the same web UI and Worker request handler used by the preview. Node.js 24+ runs the local server. `npm ci` installs pinned dependencies; `npm run build` downloads pinned Three.js and Vanta assets and creates `dist/server/index.js`.

## Local canvas

```bash
npm ci
npm run build
npm start
```

Open `http://127.0.0.1:3000`. Board edits are stored in this browser until you sign into a configured team space. Switching to a cloud account does not automatically upload a local board.

With the local server running, `npm run check` verifies the English entry page, catalogs and denied anonymous/cross-origin AI requests without calling a model.

## Supabase team collaboration

1. Create your own Supabase project.
2. Run [`supabase/003-workspace.sql`, then `supabase/004-consent-and-execution.sql`](../supabase/003-workspace.sql) once in the new project's SQL editor. It creates the tables, RPCs, grants, row-level policies, private `relay-attachments` bucket and Realtime publication entries.
3. Copy `.env.example` to `.env`, then set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` from your project. The publishable key is intended for browser use; RLS enforces membership and roles.
4. Enable email/password Auth for your project. Configure its site and redirect URLs for your local or deployed origin. Complete email confirmation if your project requires it.
5. Restart the local server, sign in and create a cloud board. Its owner can invite an editor or reviewer through **Team**. Invitations expire after 24 hours and can be used once.

A database password and Supabase service-role key are not required by this web runtime. Keep privileged credentials out of browser code.

## Model connections

The directory in `src/directory.json` is a catalog snapshot, not a set of bundled model credentials. Replace it with connections you can access:

```bash
cp config/model-directory.example.json src/directory.json
```

Edit the example with your exact accessible model IDs. Each connection needs:

| Field | Meaning |
| --- | --- |
| `id` | Stable identifier, also used in `MODEL_KEYS_JSON` |
| `name` | Connection label shown in the UI |
| `protocol` | `chat`, `responses` or `anthropic` |
| `baseUrl` | Provider API root including `/v1` when required |
| `models` | Exact model IDs available to your key |
| `defaultModel` | Preferred model from that list |
| `modelInfo` | Optional model capability metadata; `textOutput: false` prevents text assignment |

Set `MODEL_KEYS_JSON` in the server's `.env` to a JSON object mapping connection IDs to keys. Rebuild after changing the directory; restart after changing runtime environment variables.

```dotenv
MODEL_KEYS_JSON='{"my-openai":"YOUR_MODEL_API_KEY"}'
```

For a real AI request, sign in to Supabase, open a cloud board you belong to, and confirm **model calls** on **Access**. Project agents require owner/editor permission. Reviewers can read materials and discuss them, but cannot publish or run project agents.

Keys remain server-side. The browser receives connection labels, model IDs and status, rather than provider keys. Gateways may advertise models that your key cannot actually use; see the [audit matrix](model-compatibility.csv).

## Deploy the Worker

Build the repository and deploy `dist/server/index.js` to a Worker-compatible host. Supply `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and the secret `MODEL_KEYS_JSON` as runtime environment bindings. Use the deployment host's secret manager for model keys. Update Supabase Auth URLs to your final origin.

This source can also be used with Cloudflare Wrangler:

```bash
npx wrangler deploy --name YOUR_WORKER_NAME dist/server/index.js
npx wrangler secret put MODEL_KEYS_JSON --name YOUR_WORKER_NAME
npx wrangler secret put SUPABASE_URL --name YOUR_WORKER_NAME
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY --name YOUR_WORKER_NAME
```

The preview host uses its own deployment manifest; you do not need its project ID to run your copy. Check the [Cloudflare secret documentation](https://developers.cloudflare.com/workers/configuration/secrets/) for your deployment workflow.

## 中文配置摘要

本机画板：`npm ci`、`npm run build`、`npm start`，打开 `http://127.0.0.1:3000`。

团队协作：创建自己的 Supabase 项目，在 SQL 编辑器执行一次 `supabase/003-workspace.sql`, then `supabase/004-consent-and-execution.sql`，再把项目地址与 publishable key 写进自己的 `.env`。完成项目要求的邮箱确认后登录、创建云端画板。

模型调用：按 `config/model-directory.example.json` 配置自己的连接与真实模型 ID，在服务端 `MODEL_KEYS_JSON` 中填写对应密钥。修改目录后重新构建，修改环境变量后重启。登录云端画板后，在「授权」本人确认模型调用范围。

服务端不需要 Supabase 数据库密码或 service-role key。公开站的能力库目录更新尚待实现；本机网页接力依赖伴侣程序，不能从普通云端部署直接控制用户电脑。


## Email sign-in callback

In Supabase Auth URL Configuration, set the Site URL to your application origin followed by `/workspace/` and allow that exact redirect URL. Add the local preview URL if you use one. The default Supabase email template sends a sign-in link; a visible one-time code is only available when the template includes it. Vibe Board supports both the email link and a code when supplied.

Migration 004 is required for durable model consent and private execution logs. Model consent is account-scoped, lasts at most 12 hours, and can be revoked in Access.


## Conversation redesign migrations

Apply `supabase/005-conversations.sql` and `supabase/006-audit.sql` after the existing workspace and consent migrations. They add private/team conversations and append-only cloud audit records. New conversations default to private. Existing boards, drafts and model bindings remain unchanged. See [implementation status](CONVERSATION-INTEGRATION.md) for unfinished roadmap items and verification limits.
