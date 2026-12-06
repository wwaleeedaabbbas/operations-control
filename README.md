# Operations control center demo

Interactive workflow demo for the **Operations Control Center** service by [Pixel AI Solutions](https://pixelaisolutions.com).
It is linked from the Services page next to the overview video.

## What it shows

- **Plain-English commands**: "Put all South orders over $300 on hold" becomes a bulk-update plan that is checked strictly against the allowed operations and values, then shown in the normal review. The AI never applies anything: limits, approvals and typed confirmations still apply.
- **AI briefings** on each work item: a summary, risks, the recommended next step and a ready-to-use note.
- **Bring your own orders** as a CSV (common column names, quotes and messy values are handled), and restore the sample at any time.

A control center for a fictional fulfilment company, **Kestrel Fulfilment**, with three roles: an operations agent, a team lead and the operations manager.
The sample date is fixed at 1 Dec 2026 so overdue dates are always the same.

- **Work queues** (refunds, supplier invoices, address fixes) with a status, owner, due date, priority and a clear **next step** on every item
- **Approval rules**: no approval up to a first limit, a team lead up to a second, the manager above it. An invoice that does not match its purchase order always needs the manager. Nobody can approve their own request
- **Bulk updates with a review**: select orders, choose a change, and see every before-and-after value and every skipped row (with the reason) before anything is applied. Locked orders (shipped, delivered, cancelled) are always skipped
- **Data corrections** in bulk: tidy carrier names and postcodes
- **Role limits**: an agent can change 5 orders at once, a lead 25, the manager 100. Bigger batches go to the right approver, and are re-checked when approved
- **Confirmation before destructive actions**: cancelling orders needs a lead or manager and a typed check such as `CANCEL 2`, and cannot be undone
- **Undo** for non-destructive bulk updates (rows that changed since are left alone)
- **Editable rules**: only the manager can change the approval limits, and the change applies to new requests
- **Record of every change**: item steps, approvals, bulk updates, undos, rule changes and blocked attempts, with who and when
- **Brand colour** switcher

Five guided walk-throughs play real actions through the same rules as a click.

## What it is not

Invented sample data, and a public demo: please do not paste confidential material. The AI only sees what each feature sends it (described above), and a person stays in control of every action.

## AI setup (Gemini, with OpenRouter as fallback)

The page calls `/api/ai`, a small Vercel function in `api/ai.js` (shared provider code in `api/_llm.js`). Keys are set in Vercel, never in the code:

| Variable | Where to get it | Notes |
| --- | --- | --- |
| `GEMINI_API_KEY` | Google AI Studio | Primary. Model: `GEMINI_MODEL` (optional, default `gemini-flash-latest`) |
| `OPENROUTER_API_KEY` | openrouter.ai | Used when Gemini fails or is rate limited. Model: `OPENROUTER_MODEL` (optional, default `openrouter/free`) |

Vercel: Project → Settings → Environment Variables → add the keys for Production → redeploy. With no keys the demo still works: it shows "AI off" and uses its built-in engine.

Safeguards: prompts are fixed on the server and user content is treated as data; inputs are size-capped; only same-site requests are accepted; a best-effort rate limit applies per visitor; nothing is logged.

Local preview with the AI: put the keys in `.env.local` (git-ignored) and run `npm start`. To test the screens without keys, run with `AI_MOCK=1`, which returns canned answers (never set this on Vercel).

## Run it

```sh
npm test        # engine and AI-integration tests (Node 20+)
npm start       # http://127.0.0.1:5180  (set PORT to change)
```

No dependencies and no build step. The site is the `public/` folder; `vercel.json` tells Vercel to serve it as plain static files.

## Files

| File | Purpose |
| --- | --- |
| `public/engine.js` | Queues, approval levels, ownership, bulk preview and apply, limits, confirmations, undo, rules, record, walk-throughs |
| `api/ai.js`, `api/_llm.js` | The AI endpoint: fixed prompts, validation, Gemini then OpenRouter, rate limit |
| `public/ai-client.js` | Browser side of the AI calls |
| `public/app.js` | Builds the page with safe DOM calls (typed text is never inserted as HTML) |
| `public/index.html`, `public/styles.css` | The page, in the Pixel AI Solutions style |
| `tests/engine.test.mjs` | Checks approval levels, four-eyes, ownership, bulk review, limits, stale rows, undo, confirmations, rules and every walk-through |
| `scripts/dev-server.mjs` | Local preview server only |
