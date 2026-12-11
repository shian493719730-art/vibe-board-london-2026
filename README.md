<div align="center">

<img src="docs/assets/hero.svg" alt="Vibe Board — human and AI teamwork" width="100%">

# Vibe Board

**A fully AI-native workspace for human + AI teamwork.**

### Tired of the same old chat box?

Ask in a familiar conversation. See the sources. Bring the right AI role into the room. Pass a reviewed result to the next owner on a shared board.

[**Open Vibe Board**](https://vibe-board-london-2026.shian493719370.chatgpt.site) · [43-feature guide](docs/FEATURES.md) · [Run locally](#run-locally) · [简体中文](README.zh-CN.md)

![Preview](https://img.shields.io/badge/status-public_preview-7657e8)
[![AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
![Supabase](https://img.shields.io/badge/powered_by-Supabase-3ecf8e)
![Languages](https://img.shields.io/badge/languages-English_%2B_中文-1677ff)

</div>

![Actual Vibe Board canvas with three connected project stages](docs/assets/board.jpg)

*Actual canvas screenshot from the earlier preview, using fictional library-booking material. The current release starts in Chat; Projects opens this canvas.*

## Give every next step an owner

Work gets lost between a useful answer and a finished deliverable. Vibe Board puts the original brief, people, AI roles, evidence and next handoff in one place.

| Need | In Vibe Board |
| --- | --- |
| An answer you can check | Grounded conversation with source previews, full-material readers and safe Markdown |
| The right specialist | Automatic role matching, exact visible model bindings and draggable model pieces |
| Work that moves forward | Editable proposals and bounded dependency plans; human review before changes and handoffs |
| A second opinion | Parallel drafts, anonymous independent-model review, merge and human choice |
| Shared team context | Private/team conversations, recipient questions, decisions, meeting imports, FAQ and glossary |
| People joining a project | Mentor welcome pack, a safe first task, growth path and sourced five-question quiz |
| Visible execution | Model/tool events, source IDs, usage, budgets, audit and optional selected Codex conversation relay |
| Team access that holds up | Supabase Auth, private Storage, RLS, Realtime and version-checked publishing |

**Requirements & decisions → Execution & collaboration → Acceptance & archive**

The canvas, Kanban, timeline, weekly view, subway map, storyboard and people lanes show the same project data. A subtle moving background sits behind the dot grid. English is the default; Chinese and dark mode are one click away.

## Try a complete handoff

1. Open the preview and ask a starter question. Explore without signing in.
2. For real model work, sign in, create a cloud board and confirm model-call permission under **Management → Access**.
3. Open **Projects**, inspect the original brief and run the analyst. Review and confirm its numbered task sheet.
4. Preview the linked handoff: choose the summary, outputs and attachments before confirming.
5. Run the maker, hand off the package with the original task sheet, then have an independent model check every acceptance item.

Model calls use the host's configured connections and quota. People retain final decisions. A reviewer can discuss and record decisions but cannot publish or run project agents.

## Checked against real services

On 11 December 2026:

- **12/12 Supabase collaboration checks**, using four independent Auth accounts, private attachments and actual Realtime events.
- **33 team-feature access checks** and separate budget checks, including private conversations, one-use mentor invites, append-only audit and denial of table truncation.
- **6/6 published-site checks**: actual Codex analyst/maker, confirmed handoff, independent Claude review and full-Skill prompt optimization, plus denied unauthorized requests.
- **7/7 live model workflows**: streaming, read tools, automatic roundtable matching and summary, quiz, comparison, independent judging/merge and answer pre-review.
- **100/100 eventual fixture checks** across 30 grounded questions and 70 role tasks. Six needed the configured fallback; first-route success was 94%. These are schema/source/coverage fixtures, not a general model-quality benchmark.
- An actual **Supabase pg_net → published Worker → Codex → private daily brief** ran without an open browser; undated status cannot become a yesterday event.
- The local speech engine recognized a fictional recording with **Whisper**, without an external speech request. Physical microphone and mobile gesture capture remain unverified.

The source regression suites are separate: 60 checks in the development workspace, 55 portable checks intended for this repository after the latest additions. See the exact checked counts and limitations in [Validation](docs/VALIDATION.md).

The earlier full Yinzi/TideVerse text audit contains **173 model entries / 207 protocol checks**: 109 passed, 94 HTTP errors and four timeouts, with no pending entries. [Complete sanitized matrix](docs/model-compatibility.csv). Availability changes; a listing does not establish usability or underlying model identity.

## Run locally

Node.js 24+:

```bash
git clone https://github.com/shian493719730-art/vibe-board-london-2026.git
cd vibe-board-london-2026
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:3000**. The local canvas needs no model key. Configure your own Supabase project and server-only model connections using [Setup](docs/SETUP.md). This repository builds the same web UI and Worker handler as the preview.

For the optional **local Codex relay**, configure one selected conversation and owner, then run `npm run companion`. The relay shows visible replies, tools, failures and approvals. Keyboard/mouse actions are carried out through that selected Codex conversation when its computer tools are available. [Scope and setup](docs/COMPUTER.md).

## Current boundaries

This is a public preview. Real native job acceptance is pending renewed user permission; no real application submission is claimed. Live IM, Jira, Feishu and enterprise SSO require your organization's credentials/configuration and have not been end-to-end verified here. The Batch implementation is blocked by the current restricted API key's Files permission; no Batch job is claimed. Browser video export and physical microphone capture remain unverified. [Full feature-by-feature boundaries](docs/FEATURES.md).

## Contribute

Try a real handoff with your team and [tell us where context gets lost](https://github.com/shian493719730-art/vibe-board-london-2026/issues/new/choose). See [CONTRIBUTING](CONTRIBUTING.md). Star the repository if you want to follow the project.

Vanilla JavaScript · Supabase · Worker ESM · OpenAI Responses / compatible Chat / Anthropic Messages · optional local Codex and Whisper.

[AGPL-3.0](LICENSE). [Third-party notices](NOTICE).
