# Visible computer rehearsal

The **Computer** panel controls a local, isolated Chrome window. The hosted site cannot move a visitor's desktop directly. Keep the companion running on the same computer as your browser.

1. Apply `supabase/003-workspace.sql`, then `supabase/004-consent-and-execution.sql`.
2. Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in your ignored `.env`.
3. Run `npm ci` and `npm run companion`. Google Chrome must be installed. Playwright is an optional dependency; install it if your installation omitted optional packages.
4. Sign in to Vibe Board, open a cloud board as owner/editor, and enable model calls in **Access**.
5. Open **Computer → Connect companion**. Review the board and scope in the popup and connect it for 30 minutes.
6. Open the fictional form. Click the screenshot, type into the focused field, press Tab/Enter, scroll, or run **AI rehearsal**.
7. The model fills fictional information, previews it, and pauses before a simulated submission. Confirm or cancel. Completion requires a visible simulation receipt.

The execution timeline records visible requests, actual model/provider, replies, proposed actions, confirmation, results, failures and timestamps. Board members read these records through Supabase RLS. Screenshots remain in the local browser session; the cloud log records frame IDs, not screenshot bytes. Model consent expires after 12 hours and can be revoked. No API key is sent to the browser.

This release supports the fictional application fixture. It does **not** apply to real employers, control unrelated windows, or expose a full desktop. The published project is not a full Codex transcript viewer and does not reveal private model reasoning.

## Selected Codex handoff

A local owner may supply `work/live-workspace/codex-resume-handoff.json` and set `RELAY_CODEX_IMPORT_OWNER` to their Supabase account email. The server permits only that account to read this fixed package. The import screen lets the user choose blocks before creating a private board. Existing nonempty boards are preserved. Credentials, resume attachments and raw conversation history are not part of the public repository.

Optional `VIBE_BOARD_ORIGIN` selects your own hosted origin (or local preview origin) for the popup handshake. The default is this project's published URL. Do not expose the companion on a public interface.

## Validation on 2026-12-10

- Actual Supabase email sign-in completed through the production callback.
- Production consent grant, revoke, blocked calls without consent, event RLS and cross-board rejection passed with isolated test accounts.
- Real browser screenshots, coordinate mouse clicks, text entry and scrolling passed.
- Real Yinzi text calls filled the fictional application, previewed it, paused for confirmation, and verified a simulation receipt.
- The CLI companion uses the same action validator and confirmation protocol. Its separate launcher has static checks; the end-to-end browser rehearsal used the local Relay runtime driver.
- Test data and private source packages are excluded from GitHub.
