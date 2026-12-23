import { FIRM, TODAY, USERS, OPS, BULK_LIMIT, SCENARIOS, STATUS_LABEL, newState, act, queue, queueCounts, nextStep, whyLevel, approvalLevel, canDecide, levelLabel, overdue, daysLate, itemHistory, orderOf, previewBulk, needsTidyCarrier, needsTidy, fmtDate, money, runStep, batchLevel, planOrders, ruleParse, importOrders, restoreOrders, briefContext, ORDER_STATUSES, CARRIERS, WAREHOUSES } from './engine.js';
import { aiStatus, aiPlan, aiBrief } from './ai-client.js';

const $ = (id) => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, reduce ? 0 : ms));

// tiny DOM builder: text always goes in as text, never as HTML
const h = (tag, props, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, ''); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; e.append(k.nodeType ? k : document.createTextNode(String(k))); }
  return e;
};

const COLOURS = [['#1f5fbf', '#e8f0fc', 'Blue'], ['#0f766e', '#e2f4f1', 'Teal'], ['#b45309', '#fdf1e1', 'Amber']];
let S = newState(), who = 'maya', tab = 'queue', toast = null, accent = 0;
let lane = 'all', mine = false, sel = 'W-101', picked = new Set(), orderFilter = 'all', op = 'tidy-carrier', opValue = '';
let token = 0, drafts = {}, focusKey = null;
let AI = { live: false, label: null, checked: false }, cmdBusy = false, cmdPlan = null, briefs = {}, briefBusy = {}, csvOpen = false;
const EXAMPLES = ['Tidy every carrier name', 'Put all South orders over $300 on hold', 'Move held orders to the North warehouse', 'Switch held orders to DHL Express', 'Cancel KF-2004 and KF-2012'];
const aiBadge = () => (!AI.checked ? chip('plain', 'Checking AI…') : AI.live ? chip('ok', `AI on · ${AI.label}`) : chip('plain', 'AI off · built-in parser'));
async function runCommand(text) {
  text = String(text || '').trim(); if (!text || cmdBusy) return; cmdBusy = true; cmdPlan = null; toast = null; render();
  let plan = null, by = 'Built-in parser', note = null;
  if (AI.live) {
    try { const out = await aiPlan(text, S.orders.slice(0, 25).map(({ id, customer, status, warehouse, carrier, value }) => ({ id, customer, status, warehouse, carrier, value })), { ops: Object.keys(OPS), carriers: CARRIERS, warehouses: WAREHOUSES, statuses: ORDER_STATUSES }); plan = out.plan; by = out.provider; if (!plan.op) { note = plan.explanation; plan = null; } }
    catch (e) { note = e.reason === 'rate_limited' ? 'The AI is busy (rate limit), so the built-in parser read your command.' : 'The AI did not respond, so the built-in parser read your command.'; }
  }
  if (!plan) { const rp = ruleParse(text); if (rp.op) { plan = rp; by = 'Built-in parser'; } }
  cmdBusy = false;
  if (!plan) { cmdPlan = { ok: false, text, msg: note || 'I could not turn that into a bulk update. Try one of the examples.' }; render(); return; }
  const r = planOrders(S, plan);
  if (!r.ok) { cmdPlan = { ok: false, text, msg: r.reason }; render(); return; }
  op = r.op; opValue = r.value || ''; picked = new Set(r.ids); orderFilter = 'all'; drafts.op = op; drafts.opv = opValue; drafts.confirm = '';
  cmdPlan = { ok: true, text, by, label: r.label, scope: r.scope, count: r.ids.length, explanation: plan.explanation, note, confidence: plan.confidence };
  drafts.cmd = ''; render();
}
async function brief(it) {
  if (!AI.live || briefBusy[it.id]) return; briefBusy[it.id] = true; render();
  try { const out = await aiBrief(briefContext(S, it)); briefs[it.id] = { ...out.brief, provider: out.provider, status: it.status }; }
  catch (e) { briefs[it.id] = { error: e.reason === 'rate_limited' ? 'The AI is busy right now (rate limit). Try again in a minute.' : 'The AI did not respond.' }; }
  delete briefBusy[it.id]; render();
}
function selectItem(id) { sel = id; toast = null; render(); const it = S.items.find((x) => x.id === id); if (it && !briefs[id] && it.status !== 'done') brief(it); }
const user = () => USERS[who];
const rank = () => ({ agent: 0, lead: 1, admin: 2 }[user().type]);

function renderControls() {
  $('roles').replaceChildren(...Object.values(USERS).map((u) => h('button', { type: 'button', class: 'pxd-role', 'aria-pressed': String(who === u.id), onclick: () => { stopWalk(); who = u.id; toast = null; render(); } },
    h('strong', null, `${u.short} · ${u.title}`), h('span', null, { agent: `Works items. Bulk limit ${BULK_LIMIT.agent} orders`, lead: `Approves up to the lead limit. Bulk limit ${BULK_LIMIT.lead}`, admin: `Approves anything, sets the rules. Bulk limit ${BULK_LIMIT.admin}` }[u.type]))));
  $('role-note').textContent = { agent: 'An agent works their own items, cannot approve, cancel orders or undo changes, and sends large bulk updates for approval.', lead: 'A team lead assigns work, approves up to the lead limit, cancels orders (with a typed check) and undoes bulk updates. Nobody approves their own request.', admin: 'The operations manager approves any amount, decides invoices that do not match their purchase order, and is the only one who can change the approval rules.' }[user().type];
  $('swatches').replaceChildren(...COLOURS.map(([c, , name], i) => h('button', { type: 'button', class: 'pxd-sw', style: `background:${c}`, 'aria-label': name + ' brand colour', 'aria-pressed': String(accent === i), onclick: () => { accent = i; render(); } })));
  $('scenarios').replaceChildren(...SCENARIOS.map((sc) => h('button', { type: 'button', class: 'pxd-record', onclick: () => walk(sc) }, h('strong', null, sc.title), h('span', null, sc.blurb))));
}

function field(key, props, tag = 'input', kids = []) {
  const el = h(tag, { ...props, 'data-key': key, oninput: (e) => { drafts[key] = e.target.value; focusKey = key; }, onfocus: () => { focusKey = key; }, onblur: () => { if (focusKey === key) focusKey = null; } }, kids);
  if (tag !== 'select') el.value = drafts[key] ?? ''; else el.value = drafts[key] ?? props.default ?? '';
  return el;
}
const chip = (cls, text) => h('span', { class: 'oc-chip ' + cls }, text);
const run = (action, payload, after) => { const r = act(S, who, action, payload); toast = { ok: r.ok, text: r.ok ? r.message : r.reason }; if (r.ok) after?.(r); render(); return r; };

function pendingForMe() {
  const u = user(); let n = 0;
  for (const it of S.items) if (it.status === 'awaiting_approval' && canDecide(u, it.level) && it.requestedBy !== u.id) n++;
  for (const b of S.batches) if (b.status === 'pending' && canDecide(u, b.level) && b.by !== u.id) n++;
  return n;
}

function render() {
  const n = pendingForMe();
  const tabs = [['queue', 'Work queues'], ['bulk', 'Bulk updates'], ['approvals', 'Approvals'], ['activity', 'Activity']];
  const portal = $('portal'); portal.style.setProperty('--accent', COLOURS[accent][0]); portal.style.setProperty('--accent-soft', COLOURS[accent][1]);
  portal.replaceChildren(...[
    h('div', { class: 'oc-top' }, h('div', { class: 'oc-logo', 'aria-hidden': 'true' }, 'K'), h('div', { class: 'oc-brand' }, h('strong', null, FIRM), h('span', null, 'Operations control')),
      h('div', { class: 'oc-user' }, `${user().name} · ${user().title}`, h('br'), `Sample date ${fmtDate(TODAY)}`)),
    h('div', { class: 'oc-tabs', role: 'tablist' }, tabs.map(([k, label]) => h('button', { type: 'button', class: 'oc-tab', role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; toast = null; render(); } }, label, k === 'approvals' && n ? h('span', { class: 'oc-badge', 'aria-label': `${n} waiting for you` }, n) : null)), h('span', { class: 'oc-ai' }, aiBadge())),
    toast ? h('div', { class: 'oc-toast ' + (toast.ok ? 'ok' : 'bad'), role: 'status' }, toast.text) : null,
    h('div', { class: 'oc-body', role: 'tabpanel' }, tab === 'queue' ? queuePanel() : tab === 'bulk' ? bulkPanel() : tab === 'approvals' ? approvalsPanel() : activityPanel()),
  ].filter(Boolean));
  renderControls();
  if (focusKey) { const el = document.querySelector(`[data-key="${CSS.escape(focusKey)}"]`); if (el) { el.focus(); const len = el.value?.length; if (el.setSelectionRange && el.type !== 'checkbox') try { el.setSelectionRange(len, len); } catch { /* not a text field */ } } }
}

// ---- Work queues
const prio = (it) => [it.priority === 'high' ? chip('warn', 'High priority') : null, overdue(it) ? chip('bad', `Overdue ${daysLate(it.due)} day${daysLate(it.due) === 1 ? '' : 's'}`) : null];
function queuePanel() {
  const c = queueCounts(S); const u = user();
  const lanes = [['all', 'All open', c.all], ...Object.entries(STATUS_LABEL).map(([k, l]) => [k, l, c[k]])];
  const list = queue(S, lane, mine ? who : null);
  if (!S.items.some((i) => i.id === sel) || (list.length && !list.some((i) => i.id === sel))) sel = list[0]?.id || sel;
  const it = S.items.find((i) => i.id === sel);
  return [
    h('div', { class: 'oc-lanes', role: 'group', 'aria-label': 'Queue' }, lanes.map(([k, l, n]) => h('button', { type: 'button', class: 'oc-lane', 'aria-pressed': String(lane === k), onclick: () => { lane = k; render(); } }, l, h('b', null, n))),
      h('label', { class: 'oc-check' }, h('input', { type: 'checkbox', checked: mine, 'data-key': 'mine', onchange: (e) => { mine = e.target.checked; render(); } }), 'Mine only')),
    h('div', { class: 'oc-split' },
      h('div', { class: 'oc-list', role: 'list', 'aria-label': 'Work items' }, list.length ? list.map((x) => h('button', { type: 'button', class: 'oc-it', role: 'listitem', 'aria-pressed': String(sel === x.id), onclick: () => selectItem(x.id) },
        h('strong', null, `${x.id} · ${x.title}`), h('small', null, `${x.orderId ? x.orderId + ' · ' : ''}${x.amount != null ? money(x.amount) + ' · ' : ''}due ${fmtDate(x.due)} · ${x.owner ? USERS[x.owner].short : 'unassigned'}`),
        h('div', { class: 'tags' }, chip('plain', STATUS_LABEL[x.status]), prio(x)))) : h('p', { class: 'oc-empty' }, 'Nothing in this queue.')),
      it ? detail(it, u) : h('p', { class: 'oc-empty' }, 'Choose an item.')),
    h('p', { class: 'oc-hint' }, 'Every item shows its next step. Approval limits, ownership and the record of changes are enforced on every click.'),
  ];
}
function detail(it, u) {
  const o = it.orderId ? orderOf(S, it.orderId) : null; const lvl = approvalLevel(S, it); const hist = itemHistory(S, it.id);
  const mayWork = u.type !== 'agent' || it.owner === u.id;
  return h('div', { class: 'oc-detail' },
    h('h2', null, `${it.id} · ${it.title}`),
    h('div', { class: 'oc-actions', style: 'margin:8px 0 0' }, chip('info', STATUS_LABEL[it.status]), prio(it), it.closedReason ? chip('plain', 'Closed without doing it') : null),
    h('div', { class: 'meta' },
      h('div', null, h('small', null, 'Order'), o ? `${o.id} · ${o.customer} (${o.status})` : '—'),
      it.amount != null ? h('div', null, h('small', null, it.type === 'invoice' ? 'Invoice / purchase order' : 'Amount'), it.type === 'invoice' ? `${money(it.amount)} / ${money(it.poAmount)}` : money(it.amount)) : null,
      it.type === 'address' ? h('div', null, h('small', null, 'Change postcode'), `${o ? o.postcode : '?'} → ${it.newValue}`) : null,
      h('div', null, h('small', null, 'Due'), fmtDate(it.due)), h('div', null, h('small', null, 'Owner'), it.owner ? USERS[it.owner].name : 'Unassigned')),
    it.status !== 'done' ? [h('div', { class: 'oc-next' }, h('small', null, 'Next step'), nextStep(S, it)), it.type !== 'address' ? h('p', { class: 'oc-why' }, whyLevel(S, it)) : null] : [h('div', { class: 'oc-next' }, h('small', null, 'Result'), it.result || `Closed: ${it.closedReason}`)],
    it.rejection ? h('div', { class: 'oc-reject' }, `Rejected by ${it.rejection}`) : null,
    briefBox(it, u),
    h('div', { class: 'oc-actions' },
      it.status === 'new' ? h('button', { type: 'button', class: 'oc-btn', onclick: () => run('claim', { itemId: it.id }) }, 'Claim') : null,
      u.type !== 'agent' && it.status !== 'done' ? [h('select', { class: 'oc-select', 'aria-label': 'Assign to', 'data-key': 'assign:' + it.id, onchange: (e) => { drafts['assign:' + it.id] = e.target.value; } }, Object.values(USERS).map((x) => h('option', { value: x.id, selected: (drafts['assign:' + it.id] || it.owner || 'maya') === x.id }, x.short))),
        h('button', { type: 'button', class: 'oc-btn ghost', onclick: () => run('assign', { itemId: it.id, to: drafts['assign:' + it.id] || it.owner || 'maya' }) }, 'Assign')] : null,
      it.status === 'in_progress' && mayWork && lvl ? h('button', { type: 'button', class: 'oc-btn', onclick: () => run('requestApproval', { itemId: it.id }) }, 'Ask for approval') : null,
      (it.status === 'approved' || (it.status === 'in_progress' && !lvl)) ? h('button', { type: 'button', class: 'oc-btn', onclick: () => run('complete', { itemId: it.id }) }, it.type === 'address' ? 'Apply the fix' : it.type === 'refund' ? 'Issue the refund' : 'Schedule payment') : null,
      it.status === 'awaiting_approval' ? chip('warn', `Waiting for ${levelLabel(it.level)}`) : null),
    it.status !== 'done' && it.status !== 'new' && mayWork ? h('div', { class: 'oc-actions' }, field('close:' + it.id, { type: 'text', class: 'oc-input grow', placeholder: 'Close without doing it (give a reason)', maxlength: 120, 'aria-label': 'Reason for closing' }),
      h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => run('close', { itemId: it.id, reason: drafts['close:' + it.id] }, () => { delete drafts['close:' + it.id]; }) }, 'Close')) : null,
    hist.length ? [h('p', { class: 'oc-sub', style: 'margin:14px 0 0' }, 'History'), h('ul', { class: 'oc-hist' }, hist.map((e) => h('li', null, h('time', null, e.t), h('span', null, `${e.who}: ${e.text}`))))] : null);
}

// ---- Bulk updates
const FILTERS = [['all', 'All orders', () => true], ['tidy', 'Needs tidying', needsTidy], ['carrier', 'Carrier needs tidying', needsTidyCarrier], ['held', 'Held', (o) => o.status === 'Held'], ['north', 'North', (o) => o.warehouse === 'North'], ['south', 'South', (o) => o.warehouse === 'South']];
function bulkPanel() {
  const u = user(); const fdef = FILTERS.find((f) => f[0] === orderFilter); const shown = S.orders.filter(fdef[2]);
  const def = OPS[op]; if (def.value && !def.value.includes(opValue)) opValue = def.value[0];
  const ids = [...picked].filter((id) => S.orders.some((o) => o.id === id)); const pv = previewBulk(S, u, { op, value: opValue, ids });
  const confirmKey = 'confirm'; const need = pv.confirm;
  return [commandCard(), csvCard(), h('div', { class: 'oc-bulk' },
    h('div', null,
      h('div', { class: 'oc-lanes', role: 'group', 'aria-label': 'Filter orders' }, FILTERS.map(([k, l, fn]) => h('button', { type: 'button', class: 'oc-lane', 'aria-pressed': String(orderFilter === k), onclick: () => { orderFilter = k; render(); } }, l, h('b', null, S.orders.filter(fn).length)))),
      h('div', { class: 'oc-actions', style: 'margin:0 0 8px' }, h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => { for (const o of shown) picked.add(o.id); render(); } }, 'Select all shown'), h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => { picked.clear(); render(); } }, 'Clear'), h('small', { class: 'oc-sub', style: 'margin:0' }, `${ids.length} selected`)),
      h('div', { class: 'oc-wrap' }, h('table', { class: 'oc-table' }, h('thead', null, h('tr', null, ['', 'Order', 'Status', 'Warehouse', 'Carrier', 'Postcode'].map((c) => h('th', null, c)))),
        h('tbody', null, shown.map((o) => h('tr', { class: picked.has(o.id) ? 'sel' : '' }, h('td', null, h('input', { type: 'checkbox', 'aria-label': `Select ${o.id}`, 'data-key': 'pick:' + o.id, checked: picked.has(o.id), onchange: (e) => { e.target.checked ? picked.add(o.id) : picked.delete(o.id); render(); } })),
          h('td', null, h('strong', null, o.id), h('br'), h('small', null, o.customer)), h('td', null, o.status), h('td', null, o.warehouse), h('td', null, JSON.stringify(o.carrier).slice(1, -1)), h('td', null, JSON.stringify(o.postcode).slice(1, -1)))))))),
    h('div', { class: 'oc-card' }, h('h3', null, 'Review before applying'), h('div', { class: 'oc-form' },
      h('div', { class: 'field' }, h('label', { for: 'op' }, 'What to change'), field('op', { id: 'op', class: 'oc-select', default: op, onchange: (e) => { op = e.target.value; drafts.op = op; drafts[confirmKey] = ''; render(); } }, 'select', Object.entries(OPS).map(([k, d]) => h('option', { value: k }, d.label)))),
      def.value ? h('div', { class: 'field' }, h('label', { for: 'opv' }, 'New value'), field('opv', { id: 'opv', class: 'oc-select', default: opValue, onchange: (e) => { opValue = e.target.value; drafts.opv = opValue; render(); } }, 'select', def.value.map((v) => h('option', { value: v }, v)))) : null,
      def.help ? h('p', { class: 'oc-sub', style: 'margin:0' }, def.help) : null),
      ids.length ? [h('p', { class: 'oc-summary' }, pv.error || `${pv.willChange} will change · ${pv.skipped} skipped`),
        h('div', { class: 'oc-wrap' }, h('table', { class: 'oc-table' }, h('thead', null, h('tr', null, ['Order', 'Before → after'].map((c) => h('th', null, c)))),
          h('tbody', null, pv.rows.map((r) => h('tr', { class: r.ok ? '' : 'skip' }, h('td', null, r.id), h('td', null, r.ok ? [JSON.stringify(r.from).slice(1, -1), ' → ', h('span', { class: 'to' }, r.to)] : h('span', { class: 'no' }, `Skipped: ${r.reason}`))))))),
        pv.over && !pv.error ? h('p', { class: 'oc-sub', style: 'margin:8px 0 0' }, `${u.short}'s limit is ${pv.limit} orders at once. This will go to ${levelLabel(batchLevel(pv.willChange))} for approval.`) : null,
        need ? h('div', { class: 'oc-actions' }, field(confirmKey, { type: 'text', class: 'oc-input grow', placeholder: `Type ${need} to confirm`, 'aria-label': 'Type to confirm', autocomplete: 'off' })) : null,
        h('div', { class: 'oc-actions' }, h('button', { type: 'button', class: 'oc-btn' + (def.destructive ? ' danger' : ''), disabled: !pv.willChange || !!pv.error, onclick: () => run('bulkApply', { op, value: opValue, ids, confirm: drafts[confirmKey] }, () => { picked.clear(); drafts[confirmKey] = ''; }) },
          def.destructive ? `Cancel ${pv.willChange} order${pv.willChange === 1 ? '' : 's'}` : pv.over ? `Send ${pv.willChange} changes for approval` : `Apply ${pv.willChange} change${pv.willChange === 1 ? '' : 's'}`))]
        : h('p', { class: 'oc-empty', style: 'margin-top:10px' }, 'Select orders in the list to see exactly what would change.'),
      h('p', { class: 'oc-hint' }, 'Nothing is changed until you apply. Locked orders (shipped, delivered, cancelled) are always skipped, with the reason.'))),
  ];
}

function commandCard() {
  return h('div', { class: 'oc-card oc-cmd' }, h('h3', null, 'Tell the control center what to do'),
    h('p', { class: 'oc-sub' }, AI.live ? `Type it in plain English. ${AI.label} turns it into a bulk update, and you review every row below before anything changes. Your limits, approvals and confirmations still apply.` : 'Type it in plain English. The built-in parser turns it into a bulk update, and you review every row below before anything changes.'),
    h('form', { class: 'oc-cmd-row', onsubmit: (e) => { e.preventDefault(); runCommand(drafts.cmd); } },
      field('cmd', { type: 'text', class: 'oc-input grow', placeholder: 'e.g. Put all South orders over $300 on hold', maxlength: 300, 'aria-label': 'Command', autocomplete: 'off', disabled: cmdBusy }),
      h('button', { type: 'submit', class: 'oc-btn', disabled: cmdBusy }, cmdBusy ? 'Planning…' : 'Plan it')),
    h('div', { class: 'oc-chips' }, EXAMPLES.map((x) => h('button', { type: 'button', class: 'oc-chipbtn', disabled: cmdBusy, onclick: () => runCommand(x) }, x))),
    cmdBusy ? h('div', { class: 'oc-plan busy' }, h('span', { class: 'oc-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), AI.live ? `${AI.label} is reading your command…` : 'Reading your command…') : null,
    cmdPlan ? (cmdPlan.ok
      ? h('div', { class: 'oc-plan' }, h('div', { class: 'oc-plan-head' }, h('small', null, `Plan · ${cmdPlan.by}`), cmdPlan.confidence ? chip('info', `${Math.round(cmdPlan.confidence * 100)}% sure`) : null),
          h('strong', null, `${cmdPlan.label} · ${cmdPlan.count} order${cmdPlan.count === 1 ? '' : 's'} selected`), h('span', null, `From "${cmdPlan.text}": ${cmdPlan.scope}.`),
          cmdPlan.explanation && cmdPlan.by !== 'Built-in parser' ? h('span', { class: 'oc-sub', style: 'margin:0' }, cmdPlan.explanation) : null, cmdPlan.note ? h('span', { class: 'oc-sub', style: 'margin:0' }, cmdPlan.note) : null,
          h('span', { class: 'oc-sub', style: 'margin:0' }, cmdPlan.count ? 'Check the review on the right, then apply.' : 'No orders match. Try a different command.'))
      : h('div', { class: 'oc-plan bad' }, h('strong', null, `Not sure what to do with "${cmdPlan.text}"`), h('span', null, cmdPlan.msg))) : null);
}
function csvCard() {
  return h('div', { class: 'oc-card' }, h('div', { class: 'oc-plan-head' }, h('h3', { style: 'margin:0' }, S.imported ? `Your orders (${S.orders.length})` : 'Try it on your own orders'),
      h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => { csvOpen = !csvOpen; render(); } }, csvOpen ? 'Close' : 'Paste a CSV'),
      S.imported ? h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => { const r = restoreOrders(S, who); picked.clear(); cmdPlan = null; toast = { ok: r.ok, text: r.message }; render(); } }, 'Restore sample orders') : null),
    csvOpen ? h('div', { class: 'oc-form', style: 'margin-top:10px' },
      h('p', { class: 'oc-sub', style: 'margin:0' }, 'Columns it understands: id (or order), customer, status, warehouse, carrier, postcode (or zip), value. Up to 200 rows. Statuses: Processing, Held, Picking, Shipped, Delivered, Cancelled. Warehouses: North, South.'),
      field('csv', { class: 'oc-input', rows: 6, placeholder: 'id,customer,status,warehouse,carrier,postcode,value\nSO-101,Acme Ltd,Processing,North,dhl express,m1 2ab,420', 'aria-label': 'CSV of orders' }, 'textarea'),
      h('div', { class: 'oc-actions', style: 'margin:0' }, h('label', { class: 'oc-btn ghost small', style: 'position:relative;overflow:hidden' }, 'Choose a .csv file', h('input', { type: 'file', accept: '.csv,text/csv', style: 'position:absolute;inset:0;opacity:0;cursor:pointer', onchange: async (e) => { const f = e.target.files[0]; if (f) { drafts.csv = (await f.text()).slice(0, 200000); render(); } } })),
        h('button', { type: 'button', class: 'oc-btn small', onclick: () => { const r = importOrders(S, who, drafts.csv); toast = { ok: r.ok, text: r.ok ? r.message + (r.issues.length ? ' ' + r.issues.join(' ') : '') : r.reason }; if (r.ok) { picked.clear(); cmdPlan = null; csvOpen = false; drafts.csv = ''; orderFilter = 'all'; } render(); } }, 'Load orders')),
      h('p', { class: 'oc-hint', style: 'margin:0' }, 'Orders you paste stay in this browser. A small sample of them (ID, customer, status, warehouse, carrier, value) is sent to the AI with each command so it can understand your data.')) : null);
}
function briefBox(it, u) {
  if (it.status === 'done') return null; const b = briefs[it.id];
  if (briefBusy[it.id]) return h('div', { class: 'oc-brief' }, h('small', null, `${AI.label} is briefing you`), h('div', { class: 'oc-plan-head' }, h('span', { class: 'oc-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', { class: 'oc-sub', style: 'margin:0' }, 'Reading the item, the order and the approval rules…')));
  if (!b) return AI.live ? h('div', { class: 'oc-actions' }, h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => brief(it) }, `Brief me (${AI.label})`)) : null;
  if (b.error) return h('div', { class: 'oc-brief' }, h('span', { class: 'oc-sub', style: 'margin:0' }, b.error), h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => { delete briefs[it.id]; brief(it); } }, 'Try again'));
  const stale = b.status !== it.status;
  return h('div', { class: 'oc-brief' }, h('div', { class: 'oc-plan-head' }, h('small', null, `AI briefing · ${b.provider}`), stale ? h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => { delete briefs[it.id]; brief(it); } }, 'Refresh') : null),
    h('p', { style: 'margin:6px 0 0' }, b.summary), b.risks.length ? h('ul', { class: 'oc-risks' }, b.risks.map((r) => h('li', null, r))) : null,
    b.recommendation ? h('p', { class: 'oc-sub', style: 'margin:6px 0 0' }, h('strong', null, 'Recommended: '), b.recommendation) : null,
    b.note ? h('div', { class: 'oc-note' }, h('span', null, b.note), h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => { drafts['close:' + it.id] = b.note.slice(0, 120); drafts['reason:' + it.id] = b.note.slice(0, 120); toast = { ok: true, text: 'Note copied into the reason boxes for this item. Edit it before using it.' }; render(); } }, 'Use this note')) : null);
}

// ---- Approvals
function approvalsPanel() {
  const u = user(); const items = S.items.filter((i) => i.status === 'awaiting_approval'); const batches = S.batches.filter((b) => b.status === 'pending');
  const decider = rank() > 0;
  const decide = (kind, id, key) => decider ? h('div', { class: 'oc-actions', style: 'width:100%' }, h('button', { type: 'button', class: 'oc-btn small', onclick: () => run(kind, kind === 'decide' ? { itemId: id, decision: 'approve' } : { batchId: id, decision: 'approve' }) }, 'Approve'),
    field('reason:' + key, { type: 'text', class: 'oc-input grow', placeholder: 'Reason, if rejecting', maxlength: 120, 'aria-label': 'Reason for rejecting' }),
    h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => run(kind, kind === 'decide' ? { itemId: id, decision: 'reject', reason: drafts['reason:' + key] } : { batchId: id, decision: 'reject', reason: drafts['reason:' + key] }, () => { delete drafts['reason:' + key]; }) }, 'Reject')) : null;
  return [
    h('div', { class: 'oc-card' }, h('h3', null, 'Waiting for a decision'), h('p', { class: 'oc-sub' }, decider ? 'Approve, or reject with a reason. You cannot decide your own requests.' : 'Only team leads and the manager can decide. You can see where your requests stand.'),
      items.length || batches.length ? [
        items.map((it) => h('div', { class: 'oc-row' }, h('div', { class: 'grow' }, h('strong', null, `${it.id} · ${it.title}`), h('small', null, `${it.amount != null ? money(it.amount) + ' · ' : ''}raised by ${USERS[it.requestedBy].short} · needs ${levelLabel(it.level)}`), h('small', null, whyLevel(S, it))), chip('warn', it.level === 'admin' ? 'Manager' : 'Team lead'), decide('decide', it.id, it.id))),
        batches.map((b) => h('div', { class: 'oc-row' }, h('div', { class: 'grow' }, h('strong', null, `${b.id} · ${b.label}`), h('small', null, `${b.rows.length} orders · raised by ${USERS[b.by].short} · needs ${levelLabel(b.level)}`),
          h('div', { class: 'oc-wrap' }, h('table', { class: 'oc-table' }, h('thead', null, h('tr', null, ['Order', 'Before → after'].map((c) => h('th', null, c)))), h('tbody', null, b.rows.map((r) => h('tr', null, h('td', null, r.id), h('td', null, [JSON.stringify(r.from).slice(1, -1), ' → ', h('span', { class: 'to' }, r.to)]))))))), chip('warn', b.level === 'admin' ? 'Manager' : 'Team lead'), decide('batchDecide', b.id, b.id)))]
        : h('p', { class: 'oc-empty' }, 'Nothing is waiting.')),
    rulesCard(u)];
}
function rulesCard(u) {
  const admin = u.type === 'admin';
  return h('div', { class: 'oc-card' }, h('h3', null, 'Approval rules'), h('p', { class: 'oc-sub' }, 'Refunds and invoices: no approval up to the first limit, a team lead up to the second, the manager above it. Invoices that do not match their purchase order always need the manager. Changes apply to new requests.'),
    h('div', { class: 'oc-actions', style: 'margin:0' },
      h('label', { class: 'oc-sub', style: 'margin:0' }, 'No approval up to $ ', field('r:auto', { type: 'number', class: 'oc-input', style: 'width:90px', min: 0, max: 200, value: S.rules.autoApprove, 'aria-label': 'No approval up to', disabled: !admin })),
      h('label', { class: 'oc-sub', style: 'margin:0' }, 'Team lead up to $ ', field('r:lead', { type: 'number', class: 'oc-input', style: 'width:100px', min: 100, max: 2000, value: S.rules.leadLimit, 'aria-label': 'Team lead up to', disabled: !admin })),
      h('button', { type: 'button', class: 'oc-btn small', onclick: () => run('rules', { autoApprove: drafts['r:auto'] ?? S.rules.autoApprove, leadLimit: drafts['r:lead'] ?? S.rules.leadLimit }, () => { delete drafts['r:auto']; delete drafts['r:lead']; }) }, 'Save rules')),
    admin ? null : h('p', { class: 'oc-hint' }, 'Only the operations manager can change these. Try it as another role: the attempt is blocked and recorded.'));
}

// ---- Activity
function activityPanel() {
  const u = user();
  return [
    h('div', { class: 'oc-card' }, h('h3', null, 'Bulk updates'), S.batches.length ? S.batches.map((b) => h('div', { class: 'oc-row' }, h('div', { class: 'grow' }, h('strong', null, `${b.id} · ${b.label}`), h('small', null, `${b.rows.length} order${b.rows.length === 1 ? '' : 's'} · by ${USERS[b.by].short} · ${b.t}${b.destructive ? ' · cannot be undone' : ''}`)),
      chip({ applied: 'ok', pending: 'warn', rejected: 'bad', undone: 'plain' }[b.status], { applied: 'Applied', pending: 'Waiting for approval', rejected: 'Rejected', undone: 'Undone' }[b.status]),
      b.status === 'applied' ? h('button', { type: 'button', class: 'oc-btn ghost small', onclick: () => run('undo', { batchId: b.id }) }, 'Undo') : null)) : h('p', { class: 'oc-empty' }, 'No bulk updates yet.')),
    h('div', { class: 'oc-card' }, h('h3', null, 'Record of every change'), h('ul', { class: 'oc-log' }, S.audit.map((e) => h('li', null, h('time', null, e.t), h('span', { class: e.kind }, h('strong', null, e.who + ': '), e.text)))),
      h('p', { class: 'oc-hint' }, 'Item steps, approvals, bulk updates, undos, rule changes and blocked attempts are all recorded with who and when.')),
  ];
}

// ---- guided walk-throughs: each step runs through the same rules as a click
function stopWalk() { token++; $('caption').hidden = true; }
async function walk(sc) {
  token++; const my = token; S = newState(); drafts = {}; toast = null; picked = new Set(); lane = 'all'; mine = false;
  for (let i = 0; i < sc.steps.length; i++) {
    const st = sc.steps[i]; who = st.as; tab = st.tab || tab; if (st.select) sel = st.select; toast = null;
    if (st.payload?.op) { op = st.payload.op; opValue = st.payload.value || ''; picked = new Set(typeof st.payload.ids === 'function' ? st.payload.ids(S) : st.payload.ids); }
    const cap = $('caption'); cap.hidden = false; cap.replaceChildren(h('small', null, `${sc.title} · step ${i + 1} of ${sc.steps.length}`), st.caption);
    render(); await PXT.lead(st); if (my !== token) return;
    const res = runStep(S, st); if (st.action) toast = { ok: res.ok, text: res.ok ? res.message : res.reason };
    if (res.ok && st.payload?.op) picked = new Set();
    render(); await PXT.hold(); if (my !== token) return;
  }
  const cap = $('caption'); cap.replaceChildren(h('small', null, 'Walk-through finished'), 'Now try it yourself: work an item, select orders for a bulk update, or switch roles.'); render();
}

$('reset').addEventListener('click', () => { stopWalk(); S = newState(); who = 'maya'; tab = 'queue'; toast = null; drafts = {}; picked = new Set(); lane = 'all'; mine = false; sel = 'W-101'; op = 'tidy-carrier'; opValue = ''; render(); });
render();
aiStatus().then((st) => { AI = { ...st, checked: true }; render(); const it = S.items.find((x) => x.id === sel); if (it && AI.live && !briefs[it.id] && it.status !== 'done') brief(it); });
addEventListener('pxt:stop', stopWalk);
