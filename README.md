<div align="center">

<img src="docs/assets/hero.svg" alt="Vibe Board — human and AI teamwork on one shared canvas" width="100%">

# Vibe Board

**Conversation-first, evidence-backed:** a coordinator home with source previews, human-confirmed proposals, private/team conversations, model draft comparison and custom AI roles. The canvas remains one click away. [Implementation status and limits](docs/CONVERSATION-INTEGRATION.md).

**A fully AI-native workspace for human + AI teamwork.**

**Build your AI team:** drag a model piece from the canvas shelf into a project or onto a role. Search the complete text-model library; inspect dated protocol checks. Project bindings are saved with the board and support undo/redo. Automatic routing prefers verified connections and skips failed routes.

**Right AI, right moment:** ask a question and let the roundtable match relevant roles. Adjust the roster, follow nominated speakers and use each project’s model bindings. Sign-in and model consent are checked before discussion begins.

### Tired of the same old chat box?

Bring the brief, the people, the AI roles and the next handoff onto one shared board.

[**Open Vibe Board**](https://vibe-board-london-2026.shian493719370.chatgpt.site) · [60-second walkthrough](#try-the-relay-in-60-seconds) · [Run locally](#run-locally) · [简体中文](README.zh-CN.md)

![Preview](https://img.shields.io/badge/status-public_preview-7657e8)
[![AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
![Supabase](https://img.shields.io/badge/powered_by-Supabase-3ecf8e)
![Languages](https://img.shields.io/badge/languages-English_%2B_中文-1677ff)

</div>

![Vibe Board's actual canvas, showing three connected project stages and seven AI roles](docs/assets/board.jpg)

*Actual product screenshot. The library-booking projects are fictional demo material.*

## Give every next step an owner

A team needs more than a useful answer. Someone has to decide the scope, make the deliverable, review it and put it in the next person's hands.

Vibe Board makes that relay visible. People own decisions. AI roles work with project context, produce reviewable artifacts and receive the materials your team confirms. Everyone can see **who owns the work, what is ready and who is waiting**.

| When work gets stuck | What the board makes visible |
| --- | --- |
| The requirement is buried in a conversation | A task sheet with numbered acceptance items |
| Nobody knows who takes the next step | Named human and AI roles on project cards |
| A handoff loses the original context | A preview of the summary, deliverables and attachments before confirmation |
| Review starts without an agreed brief | The original task sheet alongside the delivered package |
| Two teammates save different versions | An explicit version conflict that preserves the local draft |

## One board, from brief to delivery

**Requirements & decisions → Execution & collaboration → Acceptance & archive**

- **See the work.** A dotted canvas with movable projects, notes, attachments and links. Switch to Kanban, timeline or weekly views.
- **Work with an AI team.** Analyst, planner, maker, follow-up, reviewer, archivist and coordinator roles have distinct responsibilities and output formats.
- **Choose the model for the job.** Shared model connections, automatic role assignment and manual overrides. Exact model IDs remain visible.
- **Keep people in control.** Review drafts and confirm what moves downstream. The independent reviewer checks against the original acceptance items.
- **Collaborate through Supabase.** Auth, owner/editor/reviewer access, private Storage, RLS, discussions, decisions, Realtime notifications and version-checked publishing.
- **Turn rough requests into usable prompts.** Identify intent, choose relevant Skills, read their full guides, then review the optimized prompt, methods and open questions.
- **Make the board yours.** English and Chinese, light/dark themes, subtle background motion, colorful role badges, pen, notes and stickers.

<details>
<summary><strong>See the same projects in Kanban</strong></summary>

![Vibe Board Kanban, grouped by the three delivery stages](docs/assets/kanban.jpg)

</details>

## Try the relay in 60 seconds

1. [Open the public preview](https://vibe-board-london-2026.shian493719370.chatgpt.site). The first board shows a fictional three-stage workflow; the UI starts in English and remembers an explicit language choice.
2. Double-click **Requirements: library booking** to open the project room. Inspect the brief, members, conversation, deliverables and handoff history.
3. For real AI work, sign in, create or open a cloud board, and confirm model-call permission on **Access**. Run the analyst and review its task sheet.
4. Confirm the task sheet, select its link to the execution project, expand the handoff preview and confirm the materials to send.
5. Have the maker work from that handoff. Forward the original task sheet with the package to the reviewer for an item-by-item verdict.

You can explore the local canvas before signing in. Real model calls use the host's configured providers and available quota. [Setup and permissions](docs/SETUP.md) explain the requirements.

## Tested in the current preview

| Journey | Observed result |
| --- | --- |
| Supabase collaboration | 12 integration checks passed using four independent Auth accounts |
| Owner and reviewer browser sessions | Owner pulled a cloud board and confirmed a handoff; reviewer commented and had no publish control |
| Real AI delivery flow | Yinzi and TideVerse requests produced a task sheet, a package and a review against the original checklist |
| Skill-guided prompt optimization | Intent detection, selected full Skill bodies, fingerprints, rewrite methods and open questions observed |
| Full gateway connectivity audit | 173 gateway/model entries, 207 protocol checks; 109 passed, 94 returned HTTP errors, 4 timed out |

**A listed model is not a promise of availability.** In the audit, 84 model entries passed every advertised protocol, one passed partially and 88 had no passing protocol with the saved credentials. See [validation details](docs/VALIDATION.md) and the [complete sanitized protocol matrix](docs/model-compatibility.csv).

This is a public preview. Hosted catalog refresh is pending; local browser relay requires the local companion. Previously downloaded attachments and cached old URLs cannot be recalled immediately. Advanced model capabilities and every optional board tool have not been exhaustively tested. [Current boundaries](docs/VALIDATION.md#current-boundaries)

## Run locally

Use Node.js 24 or later.

```bash
git clone https://github.com/shian493719730-art/vibe-board-london-2026.git
cd vibe-board-london-2026
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:3000**. The canvas works locally without model keys. To enable team collaboration and real AI calls, follow [the Supabase and model setup](docs/SETUP.md).

The build creates a Worker ES module at `dist/server/index.js`. The local server runs that same module. Credentials are supplied at runtime and stay on the server.

## Built with

Vanilla JavaScript and esbuild · Supabase Auth, Postgres, RLS, Storage and Realtime · Cloudflare Worker · OpenAI-compatible Chat, Responses and Anthropic Messages adapters.

## Help shape Vibe Board

Try a real handoff with your team and [tell us where context gets lost](https://github.com/shian493719730-art/vibe-board-london-2026/issues/new/choose). Contributions and reproducible bug reports are welcome; see [CONTRIBUTING](CONTRIBUTING.md). If the idea resonates, star the repository to keep it on your radar.

## License

[AGPL-3.0](LICENSE). Third-party notices are listed in [NOTICE](NOTICE).

### Visible execution and computer controls

Sign in by email, enable model calls in **Access**, and inspect each request, reply, model, speaker handoff and result in **Execution**. Consent survives session refresh and expires after 12 hours; it can be revoked immediately.

The **Computer** panel connects to an optional local companion for live screenshots, mouse clicks, keyboard input and a real AI rehearsal on a fictional application form. The model previews the form and waits for your confirmation before simulation submission. [Setup, scope and validation](docs/COMPUTER.md).
