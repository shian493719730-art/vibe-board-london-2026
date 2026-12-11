# Selected Codex conversation and local computer relay

The hosted page talks to an optional companion on http://127.0.0.1:49382 through an origin-bound popup. Keep it on the same Mac as your browser; do not expose it publicly. Sign in to a cloud board as owner/editor. Team membership is rechecked for actions. Pairing lasts 30 minutes and can be revoked in the companion window.

## Continue one existing Codex conversation

Set `RELAY_CODEX_IMPORT_OWNER` to your own Supabase account email and `RELAY_CODEX_THREAD_ID` to the single chosen thread UUID in ignored `.env`. The bridge uses the local signed-in Codex app server over its Unix socket. On macOS the trusted packaged Codex CLI can start its daemon when needed. It never exports desktop login credentials or turns a ChatGPT login into a provider API key.

Run `npm run companion`. In Vibe Board open **Computer & live execution → Live Codex conversation → Connect selected conversation**. Confirm the selected account, board and Codex scope in the companion. Other Codex threads are outside this scope.

Send a task through the visible dialog. Replies, tool steps, command output, failures and pending approvals appear in the event list; hidden model reasoning and credentials are filtered. Stop interrupts only the turn this bridge started. History import presents selected visible material for the user to choose; it does not automatically publish the full conversation or a resume.

The keyboard/mouse panel sends a bounded click/type/key/scroll/screenshot instruction to that same conversation. The Codex agent checks the available browser/computer tools and reports the observed result. It is not a separate unrestricted remote desktop. No active window is silently assumed.

Before an actual application, email, DM or other outgoing message, review **sending account, recipient/employer, exact body and attachments** and give explicit confirmation for that exact send. The relay guard always carries this requirement. Replacing any of those materials requires a new confirmation. No real job submission is claimed by the current release's fixture tests.

## Local speech from the hosted site

Install trusted `whisper.cpp` and `ffmpeg`, obtain an appropriate Whisper model, and set `WHISPER_BINARY`, `FFMPEG_BINARY` and `WHISPER_MODEL_PATH`. Enable the separate **local speech** checkbox in the companion pairing window. This optional scope is unchecked by default. If pairing already exists without it, disconnect and reconnect with the scope selected.

The hosted composer can then record locally and relay up to 60 seconds / 2 MB to local Whisper. Transcribed text is placed in the composer for review. No external speech request is needed. Browser microphone permission is separate. When no authorized local engine is available, browser speech recognition is an explicitly labelled fallback; local/domestic data policies can block it.

Actual companion HTTP pairing, scope denial, fictional WAV recognition and revocation have been exercised. Physical microphone, phone hold/swipe and every browser codec remain unverified.

## Isolated fictional form

The separate Computer panel can open the bundled fictional application form in an isolated Chrome fixture, show screenshots, and accept click/type/key/scroll actions. AI rehearsal stops before simulation submission; completion requires a visible simulation receipt. It contacts no employer. Playwright is an optional dependency for this fixture, not a requirement for ordinary canvas use.

## Optional prepared summary import

Set `RELAY_CODEX_IMPORT_PATH` to an absolute private JSON package and the matching owner email. The package format is `{source:{title,checkedAt},blocks:[{id,title,text}]}`. Users choose blocks before creating a private board. No real private package, resume or conversation transcript is in this repository.

`VIBE_BOARD_ORIGIN` changes the allowed hosted origin. The default is this project's preview. Local visible event logs are private under ignored `work/codex-events/`; retain and delete them according to your own policy.
