# Operations control center demo

Interactive workflow demo for the **Operations Control Center** service by [Pixel AI Solutions](https://pixelaisolutions.com).
It is linked from the Services page next to the overview video.

## What it shows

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

Fixed rules on invented data. No real money moves, nothing is stored, and there is no server, login or database. Nothing leaves the browser.
A live control center uses the client's own records, queues, approval rules, roles and brand, and connects to their systems.

## Run it

```sh
npm test        # engine tests (Node 20+)
npm start       # http://127.0.0.1:5180  (set PORT to change)
```

No dependencies and no build step. The site is the `public/` folder; `vercel.json` tells Vercel to serve it as plain static files.

## Files

| File | Purpose |
| --- | --- |
| `public/engine.js` | Queues, approval levels, ownership, bulk preview and apply, limits, confirmations, undo, rules, record, walk-throughs |
| `public/app.js` | Builds the page with safe DOM calls (typed text is never inserted as HTML) |
| `public/index.html`, `public/styles.css` | The page, in the Pixel AI Solutions style |
| `tests/engine.test.mjs` | Checks approval levels, four-eyes, ownership, bulk review, limits, stale rows, undo, confirmations, rules and every walk-through |
| `scripts/dev-server.mjs` | Local preview server only |
