# Vibe Board

A shared canvas for human + AI teamwork: brief, build, review, hand off.

Supabase Auth provides team identity, Postgres and RLS protect shared boards and discussions, private Storage holds attachments, and Realtime synchronizes activity and presence.

Features: canvas, kanban, timeline, weekly view, role-based models, confirmed handoffs, AI roundtable, skill-guided prompts, version history, team discussions, diary, notes, stickers and pen.

The site runs as a Cloudflare Worker. Model keys are server-side runtime secrets; public source contains no model keys or database passwords.
