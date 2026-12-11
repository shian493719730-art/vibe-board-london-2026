# Validation · 11 December 2026

Evidence is separated by service, fixture and scope. Current application source has 60 development regression checks; the portable public repository has 55 checks after its build. A test passing does not establish every browser gesture or enterprise deployment.

## Current observed checks

| Check | Actual result | Scope |
| --- | --- | --- |
| Independent Supabase accounts | 12/12 | Owner, editor, reviewer and outsider; one-use 24h invitation, exact private attachment bytes, discussion, actual Realtime, version conflict retaining local edits, revocation |
| Team-feature database access | 33 checks | Private/team conversations, answers, quiz scoring, first task lock, mentor invitation, personal settings, private batch state, scheduled AI claims, bounded shared roundtable intervention |
| Budget authority | 10 earlier checks plus current team checks | HMAC-protected atomic reservations; board/role/org limits; unknown prior bills cannot bypass caps |
| Published-site workflow | 6/6 | Actual official Codex analyst/maker, confirmed handoff and original sheet; independent Yinzi Claude review; Skill-body prompt optimization; unauthorized-role and missing-input rejection |
| Live advanced model workflows | 7/7 | Responses deltas, model-requested full-source tool, automatic roundtable roles and summary, sourced quiz, Prompt body hashes, independent candidate judge/merge, independent answer pre-review |
| Evaluation fixtures | 100/100 eventual; 94/100 first-route | 30 grounded questions and 70 role tasks. Six needed fallback. Schema, source-ID and coverage criteria; not a general semantic quality claim |
| Stream sample | 1,047 ms first displayed reply | One actual model sample, not a latency SLA |
| Background daily brief | HTTP 200, measured Codex run and private saved result | Actual Supabase pg_net callback to published Worker; previous-day date guard; disposable schedule disabled afterward |
| Local speech | Fictional WAV recognized through actual companion HTTP scope | Whisper, no external speech call; missing speech scope rejected and test grant revoked |
| Browser layout | Desktop and 390×844 EN/ZH | Fresh four-card chat, stable composer, responsive project cards; user draft preserved; temporary emulation reset |

The 33 team-feature checks used isolated SQL transactions and rolled back their fixtures. The separate 12-check journey used independent actual Auth tokens, Storage downloads and Realtime subscriptions. Temporary Auth/Storage fixtures are cleaned after the final authorized API checks; this document does not claim that unsaved user boards or drafts were removed.

## What remains unverified

- The selected real resume conversation is readable and its tool registry includes browser/computer tools. No new native job turn or application send has been made from this release while renewed permission is pending. A fictional form receipt is not a real application receipt.
- Slack, Feishu, DingTalk, WeCom, Jira and Feishu Docs adapters and confirmation guards have fixture/security checks; live organization credentials were not supplied, so live push/read is unverified.
- Enterprise SSO depends on tenant/Supabase plan configuration. No Feishu/DingTalk native OAuth compatibility is claimed.
- OpenAI Batch state, encrypted persistence and UI are implemented, but the current restricted key returned 401 at Files with missing api.files.read. No provider Batch job was submitted. Existing Responses text access works.
- Physical microphone capture, mobile hold/swipe recording, browser video recording export and an independent new-user 5-minute/30-minute study are not verified.
- Sensitive masking uses bounded patterns and checksum validation. It is not comprehensive data-loss prevention or an enterprise certification.
- Database administrators retain privileged access. RLS blocks new unauthorized reads; previously downloaded files or cached URLs cannot be recalled immediately.

## Historical full text-model connectivity audit · 10 December 2026

The live directories contained 175 Yinzi and 107 TideVerse entries. After separating media-only and other non-text entries, 173 gateway/model entries were checked, including explicit text-only probes for two audio/realtime-named models. Every advertised Chat, Responses or Anthropic protocol for those entries has a terminal receipt.

| Gateway | Text entries | Protocol checks | All protocols passed | Partially passed | No passing protocol |
| --- | ---: | ---: | ---: | ---: | ---: |
| Yinzi | 104 | 138 | 43 | 1 | 60 |
| TideVerse | 69 | 69 | 41 | 0 | 28 |
| Total | 173 | 207 | 84 | 1 | 88 |

At protocol level: **109 passed, 94 HTTP errors, 4 timeouts, zero pending checks**. Previously correct same-day receipts were retained, interrupted checks completed and previous exceptions retried. A pass required a successful HTTP response, readable text and the correct result for a small fictional arithmetic request. Catalog listings alone were not counted as passes.

The [complete protocol matrix](model-compatibility.csv) includes exact model IDs, protocol, result, HTTP status, attempt count and timestamps. The public matrix omits credentials, account routing details, provider error bodies and request identifiers. Original detailed evidence remains local to the development workspace.

The partially passing entry is Yinzi's `claude-sonnet-5`: Chat passed; Anthropic Messages timed out after retry. Most other failures concern key/group access, unavailable model routes or upstream service errors; one candidate advertised as text returned a media-request requirement. Availability can change. A gateway's model label does not independently establish the underlying model weights.


## Reproducible checks

`npm ci && npm test` builds and runs portable regressions. `npm start` followed by `npm run check` checks the English entry, catalogs and anonymous/cross-origin model denial without paid generation. Live service checks require private disposable accounts and server-only credentials; these are deliberately excluded from the public repository.

See [FEATURES](FEATURES.md) for each UI entry and its specific verification boundary. The public preview retains the original model-drag/undo/redo workflow and the complete dated protocol matrix; the 207 connectivity probes were not needlessly rerun for a CSS-only fix.
