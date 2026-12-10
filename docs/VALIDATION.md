# Validation, with evidence boundaries

Checked on 10 December 2026. Tests used fictional material and temporary accounts. The 20 temporary accounts created across test runs, their boards and their attachments were cleaned up.

## Supabase collaboration

Four independent email/password Auth accounts represented owner, editor, reviewer and uninvited outsider. Twelve integration checks passed:

1. Independent Auth sessions.
2. Owner-created cloud board and private attachment upload.
3. Anonymous and uninvited board/discussion/handoff/file read denial.
4. Editor/reviewer invitations: 24-hour expiry, once-only use and expired-link rejection.
5. Both members pulled the board and read the exact uploaded bytes.
6. Authenticated Realtime subscription.
7. Reviewer comments/decisions with author, project and timestamp; forged authors rejected.
8. Reviewer and outsider could not publish, upload or create a handoff.
9. Editor publication advanced the version; a stale publication was rejected without altering the local draft.
10. Confirmed handoff storage and rejection of later mutation.
11. Actual board-version, discussion and handoff Realtime events arrived.
12. Revoked members lost new board/discussion/file reads and publishing access; unused invites were invalidated.

The public website was also exercised in separate owner and reviewer sessions: cloud board pull, full handoff preview and confirmation, reviewer comment, and read-only controls.

## Real AI workflow

Real requests through the saved Yinzi and TideVerse connections generated an analyst task sheet, a maker's package and an independent review. The reviewer received the original checklist through confirmed handoffs; its three result IDs matched the original three acceptance IDs.

The prompt optimizer recognized intent, selected three Skills, read their full text and recorded SHA-256 fingerprints before rewriting. The result included methods and seven open questions. This was a fictional design-artifact workflow, not a claim that the example library application was deployed.

## Full text-model connectivity audit

The live directories contained 175 Yinzi and 107 TideVerse entries. After separating media-only and other non-text entries, 173 gateway/model entries were checked, including explicit text-only probes for two audio/realtime-named models. Every advertised Chat, Responses or Anthropic protocol for those entries has a terminal receipt.

| Gateway | Text entries | Protocol checks | All protocols passed | Partially passed | No passing protocol |
| --- | ---: | ---: | ---: | ---: | ---: |
| Yinzi | 104 | 138 | 43 | 1 | 60 |
| TideVerse | 69 | 69 | 41 | 0 | 28 |
| Total | 173 | 207 | 84 | 1 | 88 |

At protocol level: **109 passed, 94 HTTP errors, 4 timeouts, zero pending checks**. Previously correct same-day receipts were retained, interrupted checks completed and previous exceptions retried. A pass required a successful HTTP response, readable text and the correct result for a small fictional arithmetic request. Catalog listings alone were not counted as passes.

The [complete protocol matrix](model-compatibility.csv) includes exact model IDs, protocol, result, HTTP status, attempt count and timestamps. The public matrix omits credentials, account routing details, provider error bodies and request identifiers. Original detailed evidence remains local to the development workspace.

The partially passing entry is Yinzi's `claude-sonnet-5`: Chat passed; Anthropic Messages timed out after retry. Most other failures concern key/group access, unavailable model routes or upstream service errors; one candidate advertised as text returned a media-request requirement. Availability can change. A gateway's model label does not independently establish the underlying model weights.

## Current boundaries

- The public site is a preview, rather than an audited enterprise service.
- Hosted catalog refresh is not implemented. Local browser relay needs the local companion; a hosted page does not control your computer by itself.
- RLS rejects new unauthorized reads. Previously downloaded files and cached old URLs cannot be recalled immediately. Authenticated Storage CDN caching can outlive an access change; fresh application downloads use a cache nonce. [Supabase's cache behavior](https://supabase.com/docs/guides/storage/cdn/smart-cdn)
- Model auditing covered connection/protocol compatibility and short text output, not streaming, tool calling, vision, long context, prices or comparative quality. The official OpenAI directory was not exhaustively audited in this gateway audit.
- Pen, stickers, legacy import, roundtable, diary and every responsive breakpoint were not all retested in the latest acceptance.
- The Worker currently has an in-memory per-user model-request limit; it does not provide durable billing enforcement.

## 中文摘要

当前 Supabase 核心链路与虚构 AI 接力流程已有实际证据；目录中的全部文字候选模型也已逐项核对。协议层面 109 项通过、94 项 HTTP 错误、4 项超时，没有待执行项。请按模型、网关和协议分别看结果，不能把「在目录里」或「发过请求」当成「可用」。

这份记录区分了已实测、失败与尚未测的能力，避免把预览版宣传成已经覆盖所有高级能力的正式服务。

## Model pieces and routing update

Checked in Chrome on 2026-12-10 using an isolated fictional board: drag a Claude model onto the analyst, undo, redo, reload and retain the exact binding; search the full catalog and add a Gemini follow-up member; switch Chinese/English; inspect Chat pass and Anthropic failure separately. Pointer dragging is used for model pieces, with a click/select alternative. Dragging does not invoke a model.

The Node test suite checks endpoint/credential/protocol scoping, failed-route exclusion, preference for verified routes, independent reviewer connections, exact project routes in generation context, JSON preservation, undo/redo, reviewer/history/injected-model mutation guards. These guards are unit checks; this update did not repeat the full multi-account Supabase acceptance or the 207 paid protocol calls.

## Automatic roundtable speakers

2026-12-10: bilingual topic matching, project-context weighting, manual adjustment, next-speaker nominations, round limits, exact project model routes, 401/403/429 stop behavior and exclusion of failed contributions from summaries have regression coverage. Chrome exercised English/Chinese setup, changing questions, manual override and a single sign-in prompt before any turn request. A fictional live check used two gateway model contributions plus a coordinator summary; the check includes a valid next-role handoff. Full Supabase multi-account acceptance was not repeated for this change.
