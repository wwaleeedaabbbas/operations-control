// Operations control center demo: pure logic, no DOM, no network.
// Work queues, approval rules, bulk updates with a review step, confirmations, role limits and a change record.

export const FIRM = 'Kestrel Fulfilment';
export const TODAY = '2026-12-01';
export const CARRIERS = ['DHL Express', 'UPS', 'Royal Mail', 'FedEx'];
export const WAREHOUSES = ['North', 'South'];
export const LOCKED = ['Shipped', 'Delivered', 'Cancelled'];
export const BULK_LIMIT = { agent: 5, lead: 25, admin: 100 };

export const USERS = {
  maya: { id: 'maya', name: 'Maya Chen', short: 'Maya', title: 'Operations agent', type: 'agent' },
  leo: { id: 'leo', name: 'Leo Martins', short: 'Leo', title: 'Team lead', type: 'lead' },
  priya: { id: 'priya', name: 'Priya Nair', short: 'Priya', title: 'Operations manager', type: 'admin' },
};
const RANK = { agent: 0, lead: 1, admin: 2 };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDate = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
export const money = (n) => '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
const D = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysLate = (iso) => Math.round((D(TODAY) - D(iso)) / 86400000);

// ---- the sample data
const order = (id, customer, status, warehouse, carrier, postcode, value) => ({ id, customer, status, warehouse, carrier, postcode, value });
function seedOrders() {
  return [
    order('KF-2001', 'Harlow Bakeries', 'Processing', 'North', 'dhl express', 'm1 2ab', 212),
    order('KF-2002', 'Brightwell Cycles', 'Processing', 'North', 'DHL EXPRESS', 'M3 4EF', 540),
    order('KF-2003', 'Orchid Florists', 'Processing', 'South', 'Dhl Express', 'bs14dj', 96),
    order('KF-2004', 'Tanner & Sons', 'Held', 'South', 'ups', 'L1 8JQ', 1180),
    order('KF-2005', 'Fenwick Outdoor', 'Shipped', 'North', 'UPS', 'ne1 4st', 760),
    order('KF-2006', 'Lumen Lighting', 'Processing', 'North', 'royal mail', 'EH1 1YZ', 330),
    order('KF-2007', 'Greystone Books', 'Picking', 'South', 'Royal Mail', 'G2 4QE', 88),
    order('KF-2008', 'Pavilion Tea Co', 'Processing', 'South', 'fedex', 'CF10 1EP', 154),
    order('KF-2009', 'Redfern Tools', 'Delivered', 'North', 'DHL Express', 'S1 2HE', 428),
    order('KF-2010', 'Okonkwo Textiles', 'Processing', 'North', 'dhl express', 'B1 1AA', 975),
    order('KF-2011', 'Mason Pet Supplies', 'Processing', 'South', 'UPS', 'LS1 4AP', 61),
    order('KF-2012', 'Ashdown Candles', 'Held', 'North', 'Fedex', 'BN1 1AA', 240),
    order('KF-2013', 'Wren Stationery', 'Processing', 'South', 'royal mail ', 'OX1  2JD', 73),
    order('KF-2014', 'Calder Coffee', 'Cancelled', 'South', 'UPS', 'HG1 1AA', 190),
    order('KF-2015', 'Birch Home', 'Processing', 'North', 'ups', 'NG1 5FS', 305),
    order('KF-2016', 'Solent Marine', 'Processing', 'South', 'DHL express', 'SO14 2AQ', 1320),
  ];
}
const item = (id, type, title, o) => ({ id, type, title, status: 'new', priority: 'normal', owner: null, requestedBy: null, level: null, decidedBy: null, rejection: null, result: null, ...o });
function seedItems() {
  return [
    item('W-101', 'refund', 'Refund: damaged item', { orderId: 'KF-2002', amount: 38.5, due: '2026-12-01' }),
    item('W-102', 'refund', 'Refund: late delivery', { orderId: 'KF-2010', amount: 240, due: '2026-11-29', priority: 'high' }),
    item('W-103', 'refund', 'Refund: wrong goods sent', { orderId: 'KF-2016', amount: 1150, due: '2026-12-04' }),
    item('W-104', 'invoice', 'Invoice: Packaging Direct INV-8841', { amount: 3200, poAmount: 3200, due: '2026-12-03' }),
    item('W-105', 'invoice', 'Invoice: Pallet Wrap Ltd INV-552', { amount: 410, poAmount: 380, due: '2026-12-02', status: 'awaiting_approval', owner: 'maya', requestedBy: 'maya', level: 'admin', priority: 'high' }),
    item('W-106', 'address', 'Address fix: postcode', { orderId: 'KF-2013', newValue: 'OX1 2JE', due: '2026-12-02' }),
    item('W-107', 'address', 'Address fix: postcode', { orderId: 'KF-2005', newValue: 'NE1 4SU', due: '2026-12-01', priority: 'high' }),
    item('W-108', 'refund', 'Refund: wrong item', { orderId: 'KF-2007', amount: 85, due: '2026-12-02', status: 'approved', owner: 'maya', requestedBy: 'maya', level: 'lead', decidedBy: 'leo' }),
    item('W-109', 'refund', 'Refund: missing parcel', { orderId: 'KF-2015', amount: 120, due: '2026-12-03', status: 'in_progress', owner: 'leo' }),
    item('W-110', 'address', 'Address fix: postcode', { orderId: 'KF-2008', newValue: 'CF10 1EQ', due: '2026-11-30', status: 'done', owner: 'maya', result: 'Postcode on KF-2008 changed from CF10 1EP to CF10 1EQ.' }),
  ];
}
export function newState() {
  const S = { orders: seedOrders(), items: seedItems(), batches: [], rules: { autoApprove: 50, leadLimit: 500 }, audit: [], seq: 0, clock: 9 * 60 + 8 };
  S.audit.push(
    { t: 'Yesterday 17:02', userId: 'leo', who: 'Leo Martins', kind: 'approve', text: 'Approved W-108 (refund of $85 for KF-2007).' },
    { t: 'Yesterday 15:40', userId: 'maya', who: 'Maya Chen', kind: 'item', text: 'Completed W-110: postcode on KF-2008 changed from CF10 1EP to CF10 1EQ.' },
  );
  return S;
}
const stamp = (S) => { S.clock += 2; return `Today ${String(Math.floor(S.clock / 60)).padStart(2, '0')}:${String(S.clock % 60).padStart(2, '0')}`; };
const log = (S, user, kind, text, ref) => S.audit.unshift({ t: stamp(S), userId: user.id, who: user.name, kind, text, ref });
const blocked = (S, user, text) => { log(S, user, 'blocked', text); return { ok: false, reason: text }; };
const nameOf = (id) => USERS[id]?.short || 'nobody';
const rankOf = (u) => RANK[u.type];

// ---- approval rules
export function approvalLevel(S, it) {
  const { autoApprove, leadLimit } = S.rules;
  if (it.type === 'address') return null;
  if (it.type === 'invoice' && it.amount !== it.poAmount) return 'admin';
  if (it.amount > leadLimit) return 'admin';
  if (it.amount > autoApprove) return 'lead';
  return null;
}
export const canDecide = (user, level) => rankOf(user) >= (level === 'admin' ? 2 : 1);
export const levelLabel = (level) => (level === 'admin' ? 'the operations manager' : 'a team lead');
export function whyLevel(S, it) {
  const { autoApprove, leadLimit } = S.rules;
  if (it.type === 'invoice' && it.amount !== it.poAmount) return `The invoice (${money(it.amount)}) does not match its purchase order (${money(it.poAmount)}), so the manager decides.`;
  if (it.amount > leadLimit) return `Over ${money(leadLimit)}: the manager decides.`;
  if (it.amount > autoApprove) return `Over ${money(autoApprove)}: a team lead decides.`;
  return it.type === 'address' ? 'Address fixes need no approval.' : `${money(autoApprove)} or less: no approval needed.`;
}
export function nextStep(S, it) {
  const lvl = approvalLevel(S, it);
  switch (it.status) {
    case 'new': return 'Claim it to start.';
    case 'in_progress': return it.rejection ? 'Rejected. Fix the problem and ask again.' : lvl ? `Ask ${levelLabel(lvl)} to approve.` : 'No approval needed: complete it.';
    case 'awaiting_approval': return `Waiting for ${levelLabel(it.level)} to decide.`;
    case 'approved': return 'Approved: complete it.';
    default: return it.result ? 'Done.' : 'Closed.';
  }
}
export const STATUS_LABEL = { new: 'To do', in_progress: 'In progress', awaiting_approval: 'Awaiting approval', approved: 'Ready to complete', done: 'Done' };
export const overdue = (it) => it.status !== 'done' && daysLate(it.due) > 0;

export function queueCounts(S) { const c = { all: 0 }; for (const k of Object.keys(STATUS_LABEL)) c[k] = 0; for (const it of S.items) { c[it.status]++; if (it.status !== 'done') c.all++; } return c; }
export function queue(S, filter = 'all', mine = null) {
  return S.items.filter((it) => (filter === 'all' ? it.status !== 'done' : it.status === filter) && (!mine || it.owner === mine))
    .sort((a, b) => (overdue(b) - overdue(a)) || ((b.priority === 'high') - (a.priority === 'high')) || (a.due > b.due ? 1 : a.due < b.due ? -1 : 0) || (a.id > b.id ? 1 : -1));
}
export const itemHistory = (S, id) => S.audit.filter((e) => e.ref === id);
export const orderOf = (S, id) => S.orders.find((o) => o.id === id);

// ---- work items
const POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]? \d[A-Z]{2}$/;
const find = (S, id) => S.items.find((x) => x.id === id);
const mayWork = (user, it) => user.type !== 'agent' || it.owner === user.id;

function complete(S, user, it) {
  if (it.type === 'address') {
    const o = orderOf(S, it.orderId);
    if (!o) return { ok: false, reason: 'That order no longer exists.' };
    if (LOCKED.includes(o.status)) return { ok: false, reason: `${o.id} is ${o.status.toLowerCase()}, so its address is locked. Close this item with a reason instead.` };
    if (!POSTCODE.test(it.newValue)) return { ok: false, reason: `"${it.newValue}" is not a valid UK postcode.` };
    const was = o.postcode; o.postcode = it.newValue; it.result = `Postcode on ${o.id} changed from ${was} to ${it.newValue}.`;
  } else if (it.type === 'refund') it.result = `Refund of ${money(it.amount)} issued for ${it.orderId} (sample: no money moves).`;
  else it.result = `Invoice ${it.title.split(' ').at(-1)} for ${money(it.amount)} scheduled for payment (sample: no money moves).`;
  it.status = 'done'; log(S, user, 'item', `Completed ${it.id}: ${it.result}`, it.id);
  return { ok: true, message: it.result };
}

// ---- bulk updates
export const OPS = {
  'tidy-carrier': { label: 'Tidy carrier names', field: 'carrier', value: null, help: 'Fixes spelling and capitals, for example "dhl express" becomes "DHL Express".' },
  'tidy-postcode': { label: 'Tidy postcodes', field: 'postcode', value: null, help: 'Capital letters and one space before the last three characters.' },
  carrier: { label: 'Set carrier', field: 'carrier', value: CARRIERS },
  warehouse: { label: 'Move to warehouse', field: 'warehouse', value: WAREHOUSES },
  hold: { label: 'Hold or release', field: 'status', value: ['hold', 'release'] },
  cancel: { label: 'Cancel orders', field: 'status', value: null, destructive: true, help: 'Cannot be undone in this demo.' },
};
export const standardCarrier = (c) => { const k = String(c).trim().toLowerCase().replace(/\s+/g, ' '); return CARRIERS.find((x) => x.toLowerCase() === k) || null; };
export const tidyPostcode = (p) => { const t = String(p).toUpperCase().replace(/\s+/g, ''); const out = t.length > 3 ? `${t.slice(0, -3)} ${t.slice(-3)}` : t; return POSTCODE.test(out) ? out : null; };
export const needsTidy = (o) => o.carrier !== standardCarrier(o.carrier) || o.postcode !== tidyPostcode(o.postcode);
export const needsTidyCarrier = (o) => o.carrier !== standardCarrier(o.carrier);

export function previewBulk(S, user, { op, value, ids }) {
  const def = OPS[op]; const rows = [];
  if (!def) return { rows, willChange: 0, skipped: 0, error: 'Choose what to change.' };
  if (def.value && !def.value.includes(value)) return { rows, willChange: 0, skipped: 0, error: 'Choose a value.' };
  for (const id of ids || []) {
    const o = orderOf(S, id); if (!o) continue;
    const row = { id, customer: o.customer, field: def.field, from: o[def.field], to: null, ok: false, reason: '' };
    if (LOCKED.includes(o.status)) row.reason = `Already ${o.status.toLowerCase()}: locked`;
    else if (op === 'tidy-carrier') { const s = standardCarrier(o.carrier); if (!s) row.reason = 'Unknown carrier'; else if (s === o.carrier) row.reason = 'Already correct'; else { row.to = s; row.ok = true; } }
    else if (op === 'tidy-postcode') { const s = tidyPostcode(o.postcode); if (!s) row.reason = 'Not a valid postcode'; else if (s === o.postcode) row.reason = 'Already correct'; else { row.to = s; row.ok = true; } }
    else if (op === 'carrier') { if (o.carrier === value) row.reason = 'Already ' + value; else { row.to = value; row.ok = true; } }
    else if (op === 'warehouse') { if (o.status === 'Picking') row.reason = 'Being picked: cannot move'; else if (o.warehouse === value) row.reason = 'Already ' + value; else { row.to = value; row.ok = true; } }
    else if (op === 'hold') { if (value === 'hold') { if (o.status === 'Processing') { row.to = 'Held'; row.ok = true; } else row.reason = o.status === 'Held' ? 'Already held' : 'Cannot hold while ' + o.status.toLowerCase(); } else if (o.status === 'Held') { row.to = 'Processing'; row.ok = true; } else row.reason = 'Not held'; }
    else if (op === 'cancel') { row.to = 'Cancelled'; row.ok = true; }
    rows.push(row);
  }
  const willChange = rows.filter((r) => r.ok).length;
  return { rows, willChange, skipped: rows.length - willChange, limit: BULK_LIMIT[user.type], over: willChange > BULK_LIMIT[user.type], confirm: def.destructive && willChange ? `CANCEL ${willChange}` : null };
}
export const batchLevel = (n) => (n > BULK_LIMIT.lead ? 'admin' : 'lead');

function applyRows(S, rows) {
  const done = [], skipped = [];
  for (const r of rows) {
    const o = orderOf(S, r.id); const cur = o && o[r.field];
    if (!o || LOCKED.includes(o.status) || cur !== r.from) { skipped.push({ ...r, reason: !o ? 'Order not found' : cur !== r.from ? 'Changed since the review' : `Already ${o.status.toLowerCase()}: locked` }); continue; }
    o[r.field] = r.to; done.push(r);
  }
  return { done, skipped };
}
const summary = (b) => `${b.label}: ${b.rows.length} order${b.rows.length === 1 ? '' : 's'}${b.skippedAtApply ? ` (${b.skippedAtApply} skipped at apply)` : ''}`;

function bulkApply(S, user, p) {
  const def = OPS[p.op]; const pv = previewBulk(S, user, p);
  if (pv.error) return { ok: false, reason: pv.error };
  if (def.destructive && user.type === 'agent') return blocked(S, user, `${user.short} tried to cancel orders. Agents cannot cancel orders; ask a team lead.`);
  if (!pv.willChange) return { ok: false, reason: 'Nothing would change, so there is nothing to apply.' };
  if (def.destructive && String(p.confirm || '').trim() !== pv.confirm) return { ok: false, reason: `Type ${pv.confirm} to confirm. Cancelling orders cannot be undone.` };
  const rows = pv.rows.filter((r) => r.ok).map(({ id, customer, field, from, to }) => ({ id, customer, field, from, to }));
  const label = value(def, p.value); const id = `B-${++S.seq}`;
  const batch = { id, op: p.op, label, rows, by: user.id, status: 'pending', t: stamp(S), skippedAtPreview: pv.skipped, destructive: !!def.destructive };
  if (pv.over) {
    const need = batchLevel(pv.willChange);
    if (rankOf(user) === 2) return { ok: false, reason: `You can change up to ${BULK_LIMIT.admin} orders at once.` };
    batch.level = need; S.batches.unshift(batch);
    log(S, user, 'bulk', `Submitted ${id} for approval by ${levelLabel(need)}: ${summary(batch)}. Over ${user.short}'s limit of ${pv.limit}.`, id);
    return { ok: true, message: `That is ${pv.willChange} orders, over your limit of ${pv.limit}. Sent to ${levelLabel(need)} for approval as ${id}.`, batch };
  }
  const r = applyRows(S, rows); batch.status = 'applied'; batch.applied = r.done; batch.skippedAtApply = r.skipped.length; batch.appliedBy = user.id; S.batches.unshift(batch);
  log(S, user, def.destructive ? 'destructive' : 'bulk', `Applied ${id}: ${summary(batch)}. ${r.done.length} changed.`, id);
  return { ok: true, message: `${r.done.length} order${r.done.length === 1 ? '' : 's'} updated (${id}).`, batch };
}
const value = (def, v) => (def.value ? `${def.label}: ${v}` : def.label);

// ---- actions
export function act(S, userId, action, p = {}) {
  const user = typeof userId === 'string' ? USERS[userId] : userId;
  const it = p.itemId ? find(S, p.itemId) : null;
  if (['claim', 'assign', 'requestApproval', 'decide', 'complete', 'close'].includes(action) && !it) return { ok: false, reason: 'That item does not exist.' };
  switch (action) {
    case 'claim': {
      if (it.status !== 'new') return { ok: false, reason: `${it.id} has already been claimed.` };
      it.status = 'in_progress'; it.owner = user.id; log(S, user, 'item', `Claimed ${it.id} (${it.title}).`, it.id);
      return { ok: true, message: `${it.id} is yours.` };
    }
    case 'assign': {
      if (user.type === 'agent') return blocked(S, user, `${user.short} tried to assign ${it.id}. Only a team lead or the manager can assign work.`);
      if (!USERS[p.to] || it.status === 'done') return { ok: false, reason: 'Choose someone to assign it to.' };
      it.owner = p.to; if (it.status === 'new') it.status = 'in_progress'; log(S, user, 'item', `Assigned ${it.id} to ${nameOf(p.to)}.`, it.id);
      return { ok: true, message: `${it.id} assigned to ${nameOf(p.to)}.` };
    }
    case 'requestApproval': {
      if (it.status !== 'in_progress') return { ok: false, reason: 'Only an item in progress can be sent for approval.' };
      if (!mayWork(user, it)) return blocked(S, user, `${user.short} tried to change ${it.id}, which belongs to ${nameOf(it.owner)}.`);
      const lvl = approvalLevel(S, it); if (!lvl) return { ok: false, reason: `${whyLevel(S, it)} Complete it instead.` };
      it.status = 'awaiting_approval'; it.level = lvl; it.requestedBy = user.id; it.rejection = null;
      log(S, user, 'item', `Asked ${levelLabel(lvl)} to approve ${it.id}. ${whyLevel(S, it)}`, it.id);
      return { ok: true, message: `Sent to ${levelLabel(lvl)}. ${whyLevel(S, it)}` };
    }
    case 'decide': {
      if (it.status !== 'awaiting_approval') return { ok: false, reason: `${it.id} is not waiting for a decision.` };
      if (!canDecide(user, it.level)) return blocked(S, user, `${user.short} tried to decide ${it.id}. It needs ${levelLabel(it.level)}.`);
      if (it.requestedBy === user.id) return blocked(S, user, `${user.short} tried to approve their own request (${it.id}). Someone else must decide.`);
      if (p.decision === 'reject') {
        const reason = String(p.reason ?? '').trim(); if (reason.length < 5) return { ok: false, reason: 'Give a reason (at least 5 characters). The requester will see it.' };
        it.status = 'in_progress'; it.rejection = `${user.short}: ${reason}`; it.decidedBy = user.id; log(S, user, 'reject', `Rejected ${it.id}: ${reason}`, it.id);
        return { ok: true, message: `${it.id} sent back with your reason.` };
      }
      it.status = 'approved'; it.decidedBy = user.id; log(S, user, 'approve', `Approved ${it.id} (${it.type === 'address' ? it.title : money(it.amount)}).`, it.id);
      return { ok: true, message: `${it.id} approved.` };
    }
    case 'complete': {
      if (!mayWork(user, it)) return blocked(S, user, `${user.short} tried to complete ${it.id}, which belongs to ${nameOf(it.owner)}.`);
      if (it.status === 'new') return { ok: false, reason: 'Claim the item first.' };
      if (it.status === 'awaiting_approval') return blocked(S, user, `${user.short} tried to complete ${it.id} before it was approved.`);
      if (it.status === 'done') return { ok: false, reason: 'Already done.' };
      if (it.status === 'in_progress' && approvalLevel(S, it)) return blocked(S, user, `${user.short} tried to complete ${it.id} without approval. ${whyLevel(S, it)}`);
      return complete(S, user, it);
    }
    case 'close': {
      if (!mayWork(user, it)) return blocked(S, user, `${user.short} tried to close ${it.id}, which belongs to ${nameOf(it.owner)}.`);
      const reason = String(p.reason ?? '').trim(); if (it.status === 'done') return { ok: false, reason: 'Already done.' }; if (reason.length < 5) return { ok: false, reason: 'Give a reason (at least 5 characters).' };
      it.status = 'done'; it.result = null; it.closedReason = reason; log(S, user, 'item', `Closed ${it.id} without doing it: ${reason}`, it.id);
      return { ok: true, message: `${it.id} closed.` };
    }
    case 'bulkApply': return bulkApply(S, user, p);
    case 'batchDecide': {
      const b = S.batches.find((x) => x.id === p.batchId); if (!b || b.status !== 'pending') return { ok: false, reason: 'That batch is not waiting for a decision.' };
      if (!canDecide(user, b.level)) return blocked(S, user, `${user.short} tried to decide ${b.id}. It needs ${levelLabel(b.level)}.`);
      if (b.by === user.id) return blocked(S, user, `${user.short} tried to approve their own batch (${b.id}). Someone else must decide.`);
      if (p.decision === 'reject') { const reason = String(p.reason ?? '').trim(); if (reason.length < 5) return { ok: false, reason: 'Give a reason (at least 5 characters).' }; b.status = 'rejected'; b.reason = reason; log(S, user, 'reject', `Rejected ${b.id}: ${reason}`, b.id); return { ok: true, message: `${b.id} rejected.` }; }
      const r = applyRows(S, b.rows); b.status = 'applied'; b.applied = r.done; b.skippedAtApply = r.skipped.length; b.appliedBy = user.id;
      log(S, user, 'approve', `Approved and applied ${b.id}: ${summary(b)}. ${r.done.length} changed.`, b.id);
      return { ok: true, message: `${b.id} approved: ${r.done.length} order${r.done.length === 1 ? '' : 's'} updated${r.skipped.length ? `, ${r.skipped.length} skipped because they changed` : ''}.` };
    }
    case 'undo': {
      const b = S.batches.find((x) => x.id === p.batchId); if (!b) return { ok: false, reason: 'That batch does not exist.' };
      if (user.type === 'agent') return blocked(S, user, `${user.short} tried to undo ${b.id}. Only a team lead or the manager can.`);
      if (b.status !== 'applied') return { ok: false, reason: `${b.id} was not applied, so there is nothing to undo.` };
      if (b.destructive) return blocked(S, user, `${user.short} tried to undo ${b.id}. Cancelled orders cannot be restored in this demo.`);
      let n = 0, skipped = 0; for (const r of b.applied) { const o = orderOf(S, r.id); if (o && o[r.field] === r.to && !LOCKED.includes(o.status)) { o[r.field] = r.from; n++; } else skipped++; }
      b.status = 'undone'; log(S, user, 'undo', `Undid ${b.id}: ${n} order${n === 1 ? '' : 's'} restored${skipped ? `, ${skipped} left as they are because they changed since` : ''}.`, b.id);
      return { ok: true, message: `${b.id} undone: ${n} restored${skipped ? `, ${skipped} skipped` : ''}.` };
    }
    case 'rules': {
      if (user.type !== 'admin') return blocked(S, user, `${user.short} tried to change the approval rules. Only the operations manager can.`);
      const a = Number(p.autoApprove), l = Number(p.leadLimit);
      if (!Number.isFinite(a) || !Number.isFinite(l) || a < 0 || a > 200) return { ok: false, reason: 'No-approval limit must be between $0 and $200.' };
      if (l < 100 || l > 2000 || l <= a) return { ok: false, reason: 'The team lead limit must be between $100 and $2,000, and above the no-approval limit.' };
      const was = { ...S.rules }; S.rules = { autoApprove: a, leadLimit: l };
      log(S, user, 'rules', `Changed approval rules: no approval up to ${money(a)} (was ${money(was.autoApprove)}), team lead up to ${money(l)} (was ${money(was.leadLimit)}). Applies to new requests.`);
      return { ok: true, message: 'Rules saved. They apply to new approval requests.' };
    }
    default: return { ok: false, reason: 'Unknown action.' };
  }
}

// ---- guided walk-throughs
const carrierIds = (S) => S.orders.filter(needsTidyCarrier).map((o) => o.id);
export const SCENARIOS = [
  { id: 'queue', title: 'Work a queue item', blurb: 'From new to done, with a clear next step.', steps: [
    { as: 'maya', tab: 'queue', select: 'W-101', action: 'claim', payload: { itemId: 'W-101' }, caption: 'Maya claims a $38.50 refund. The item now says what comes next.' },
    { as: 'maya', tab: 'queue', select: 'W-101', action: 'complete', payload: { itemId: 'W-101' }, caption: 'Under $50 needs no approval, so she completes it straight away.' },
    { as: 'maya', tab: 'queue', select: 'W-102', action: 'claim', payload: { itemId: 'W-102' }, caption: 'The next refund is $240, and already overdue.' },
    { as: 'maya', tab: 'queue', select: 'W-102', action: 'requestApproval', payload: { itemId: 'W-102' }, caption: 'Over $50, so it goes to a team lead.' },
    { as: 'leo', tab: 'approvals', select: 'W-102', action: 'decide', payload: { itemId: 'W-102', decision: 'approve' }, caption: 'Leo approves it from his approvals list.' },
    { as: 'maya', tab: 'queue', select: 'W-102', action: 'complete', payload: { itemId: 'W-102' }, caption: 'Now Maya can complete it. Every step is in the record.' },
  ] },
  { id: 'approval', title: 'Approval rules', blurb: 'Amount limits, and nobody approves their own.', steps: [
    { as: 'maya', tab: 'queue', select: 'W-104', action: 'claim', payload: { itemId: 'W-104' }, caption: 'Maya picks up a $3,200 supplier invoice.' },
    { as: 'maya', tab: 'queue', select: 'W-104', action: 'requestApproval', payload: { itemId: 'W-104' }, caption: 'Over $500, so it needs the operations manager, not a team lead.' },
    { as: 'leo', tab: 'approvals', select: 'W-104', action: 'decide', payload: { itemId: 'W-104', decision: 'approve' }, caption: 'Leo tries to approve it. The rule stops him.' },
    { as: 'leo', tab: 'queue', select: 'W-109', action: 'requestApproval', payload: { itemId: 'W-109' }, caption: 'Leo raises his own $120 refund for approval.' },
    { as: 'leo', tab: 'approvals', select: 'W-109', action: 'decide', payload: { itemId: 'W-109', decision: 'approve' }, caption: 'He tries to approve it himself. Not allowed: someone else must.' },
    { as: 'priya', tab: 'approvals', select: 'W-109', action: 'decide', payload: { itemId: 'W-109', decision: 'approve' }, caption: 'Priya, the manager, approves it.' },
    { as: 'priya', tab: 'approvals', select: 'W-105', action: 'decide', payload: { itemId: 'W-105', decision: 'reject', reason: 'Invoice is $30 above the purchase order.' }, caption: 'This invoice does not match its purchase order. She sends it back with a reason.' },
  ] },
  { id: 'bulk', title: 'Bulk update with a review', blurb: 'See every change before it is applied.', steps: [
    { as: 'maya', tab: 'bulk', action: 'bulkApply', payload: { op: 'tidy-postcode', ids: ['KF-2001', 'KF-2003', 'KF-2005', 'KF-2013'] }, caption: 'Maya tidies four postcodes. The review shows three changes, and skips a shipped order that is locked.' },
    { as: 'maya', tab: 'bulk', action: 'bulkApply', payload: { op: 'tidy-carrier', ids: carrierIds }, caption: 'Now every carrier name that needs fixing. That is over her limit of five orders, so it goes for approval instead.' },
    { as: 'leo', tab: 'approvals', action: 'batchDecide', payload: { batch: 'last', decision: 'approve' }, caption: 'Leo checks the before-and-after list and approves. The changes are applied.' },
    { as: 'leo', tab: 'activity', action: 'undo', payload: { batch: 'last' }, caption: 'If it was wrong, one click restores the old values.' },
  ] },
  { id: 'destructive', title: 'Confirm before destructive actions', blurb: 'Cancelling needs the right role and a typed check.', steps: [
    { as: 'maya', tab: 'bulk', action: 'bulkApply', payload: { op: 'cancel', ids: ['KF-2004', 'KF-2012'] }, caption: 'Maya tries to cancel two held orders. Agents cannot cancel.' },
    { as: 'leo', tab: 'bulk', action: 'bulkApply', payload: { op: 'cancel', ids: ['KF-2004', 'KF-2012'] }, caption: 'Leo can, but the system asks him to type the count to confirm.' },
    { as: 'leo', tab: 'bulk', action: 'bulkApply', payload: { op: 'cancel', ids: ['KF-2004', 'KF-2012'], confirm: 'CANCEL 2' }, caption: 'He types it. The orders are cancelled and recorded.' },
    { as: 'leo', tab: 'activity', action: 'undo', payload: { batch: 'last' }, caption: 'Cancelled orders cannot be restored here, and the attempt is recorded too.' },
  ] },
  { id: 'rules', title: 'Roles and rules', blurb: 'Only the manager changes the limits.', steps: [
    { as: 'maya', tab: 'approvals', action: 'rules', payload: { autoApprove: 50, leadLimit: 100 }, caption: 'Maya tries to change the approval limits. She cannot.' },
    { as: 'priya', tab: 'approvals', action: 'rules', payload: { autoApprove: 50, leadLimit: 200 }, caption: 'Priya lowers the team lead limit from $500 to $200.' },
    { as: 'maya', tab: 'queue', select: 'W-102', action: 'claim', payload: { itemId: 'W-102' }, caption: 'Maya picks up the $240 refund again.' },
    { as: 'maya', tab: 'queue', select: 'W-102', action: 'requestApproval', payload: { itemId: 'W-102' }, caption: 'With the new limit, it now needs the manager.' },
  ] },
];

export function runStep(S, st) {
  if (!st.action) return { ok: true };
  const p = { ...(st.payload || {}) };
  if (typeof p.ids === 'function') p.ids = p.ids(S);
  if (p.batch === 'last') { p.batchId = S.batches[0]?.id; delete p.batch; }
  return act(S, st.as, st.action, p);
}


// ---- plain-English commands: a plan {op, value, filter} is checked strictly here, then shown in the normal review before anything changes
export const ORDER_STATUSES = ['Processing', 'Held', 'Picking', 'Shipped', 'Delivered', 'Cancelled'];
const oneOf = (v, list) => list.find((x) => x.toLowerCase() === String(v ?? '').trim().toLowerCase()) || null;
const listOf = (v, list) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => oneOf(x, list)).filter(Boolean);
export function planOrders(S, plan) {
  if (!plan || !OPS[plan.op]) return { ok: false, reason: 'I could not tell what to change. Try "tidy carrier names" or "put held orders on DHL Express".' };
  const def = OPS[plan.op]; let value = null;
  if (def.value) { value = oneOf(plan.value, def.value); if (!value) return { ok: false, reason: `Say which value to use: ${def.value.join(', ')}.` }; }
  const f = plan.filter || {};
  const statuses = listOf(f.statuses, ORDER_STATUSES), warehouses = listOf(f.warehouses, WAREHOUSES), carriers = listOf(f.carriers, CARRIERS);
  const ids = (Array.isArray(f.ids) ? f.ids : []).map((x) => String(x).trim().toUpperCase()).filter((x) => /^[A-Z]{1,4}-?\d{1,6}$/.test(x));
  const vmin = Number.isFinite(Number(f.value_min)) && f.value_min !== null && f.value_min !== '' ? Number(f.value_min) : null;
  const vmax = Number.isFinite(Number(f.value_max)) && f.value_max !== null && f.value_max !== '' ? Number(f.value_max) : null;
  const cust = f.customer_contains ? String(f.customer_contains).toLowerCase().slice(0, 40) : null;
  const match = S.orders.filter((o) => (!ids.length || ids.includes(o.id.toUpperCase())) && (!statuses.length || statuses.includes(o.status)) && (!warehouses.length || warehouses.includes(o.warehouse))
    && (!carriers.length || carriers.includes(standardCarrier(o.carrier))) && (vmin === null || o.value >= vmin) && (vmax === null || o.value <= vmax) && (!cust || o.customer.toLowerCase().includes(cust))
    && (!f.needs_tidy || needsTidy(o)) && (!f.needs_tidy_carrier || needsTidyCarrier(o)));
  const parts = [ids.length ? ids.join(', ') : null, statuses.length ? statuses.join(' or ').toLowerCase() : null, warehouses.length ? `${warehouses.join(' or ')} warehouse` : null, carriers.length ? `on ${carriers.join(' or ')}` : null,
    vmin !== null ? `worth $${vmin} or more` : null, vmax !== null ? `worth $${vmax} or less` : null, cust ? `customer contains "${cust}"` : null, f.needs_tidy || f.needs_tidy_carrier ? 'that need tidying' : null].filter(Boolean);
  return { ok: true, op: plan.op, value, ids: match.map((o) => o.id), label: `${def.label}${value ? `: ${value}` : ''}`, scope: parts.length ? `orders ${parts.join(', ')}` : 'all orders' };
}

// built-in parser, used when the AI is off: handles the common phrasings
export function ruleParse(text) {
  const t = ` ${String(text || '').toLowerCase()} `; const filter = {}; let op = null, value = null;
  const ids = (text.match(/\b[A-Za-z]{1,4}-\d{2,6}\b/g) || []).map((x) => x.toUpperCase()); if (ids.length) filter.ids = ids;
  if (/\bcancel/.test(t)) op = 'cancel';
  else if (/\b(release|unhold|un-hold|take off hold)\b/.test(t)) { op = 'hold'; value = 'release'; }
  else if (/\b(put|place)\b.*\bon hold\b|\bhold\b/.test(t) && !/\bheld\b.*\b(to|on)\b (dhl|ups|royal|fedex|north|south)/.test(t)) { op = 'hold'; value = 'hold'; }
  else if (/postcode/.test(t)) op = 'tidy-postcode';
  else if (/(tidy|fix|clean|standardi[sz]e).*(carrier|courier)|carrier names?/.test(t)) op = 'tidy-carrier';
  else if (/\b(move|transfer|send)\b.*\b(north|south)\b/.test(t)) { op = 'warehouse'; value = /\bto (the )?north\b/.test(t) ? 'North' : /\bto (the )?south\b/.test(t) ? 'South' : (t.match(/\b(north|south)\b(?!.*\b(north|south)\b)/) || [])[1]; }
  const carrierRe = { 'DHL Express': /\bdhl\b/, UPS: /\bups\b/, 'Royal Mail': /\broyal mail\b/, FedEx: /\bfed ?ex\b/ };
  const to = t.match(/\b(?:to|on|onto|with|via|use|using)\s+(dhl( express)?|ups|royal mail|fed ?ex)\b/);
  if (!op && to) op = 'carrier';
  if (op === 'carrier' && to) value = Object.keys(carrierRe).find((k) => carrierRe[k].test(to[1]));
  if (op === 'warehouse' && value) value = value[0].toUpperCase() + value.slice(1);
  const st = ORDER_STATUSES.filter((s) => new RegExp(`\\b${s.toLowerCase()}\\b`).test(t) || (s === 'Held' && /\bheld\b/.test(t) && !(op === 'hold' && value === 'hold')));
  if (st.length) filter.statuses = st;
  const wh = WAREHOUSES.filter((w) => new RegExp(`\\b${w.toLowerCase()}\\b(?! warehouse\\b)`).test(t) || new RegExp(`\\b${w.toLowerCase()} (warehouse|orders)\\b`).test(t)).filter((w) => !(op === 'warehouse' && w === value));
  if (wh.length) filter.warehouses = wh;
  const from = t.match(op === 'carrier' ? /\b(?:from|currently on|shipping with|that use|using)\s+(dhl( express)?|ups|royal mail|fed ?ex)\b/ : /\b(?:from|on|currently on|shipping with|that use|using|with)\s+(dhl( express)?|ups|royal mail|fed ?ex)\b/); if (from) filter.carriers = [Object.keys(carrierRe).find((k) => carrierRe[k].test(from[1]))];
  const over = t.match(/\b(?:over|above|more than|at least)\s*\$?\s*([\d,]+)/); if (over) filter.value_min = Number(over[1].replace(/,/g, ''));
  const under = t.match(/\b(?:under|below|less than|at most)\s*\$?\s*([\d,]+)/); if (under) filter.value_max = Number(under[1].replace(/,/g, ''));
  if (op && op.startsWith('tidy') && !ids.length && !st.length && !wh.length) filter[op === 'tidy-carrier' ? 'needs_tidy_carrier' : 'needs_tidy'] = true;
  return { op, value, filter, explanation: 'Read by the built-in parser.' };
}

// ---- bring your own orders (CSV)
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false; const s = String(text || '').replace(/\r/g, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}
export function importOrders(S, userId, csv) {
  const user = typeof userId === 'string' ? USERS[userId] : userId; const rows = parseCSV(csv);
  if (rows.length < 2) return { ok: false, reason: 'Paste a header row and at least one order.' };
  const head = rows[0].map((h_) => h_.trim().toLowerCase().replace(/[^a-z]/g, ''));
  const col = (names) => head.findIndex((h_) => names.includes(h_));
  const ci = { id: col(['id', 'order', 'orderid', 'ordernumber', 'reference']), customer: col(['customer', 'client', 'name', 'company']), status: col(['status', 'state']), warehouse: col(['warehouse', 'site', 'location', 'depot']), carrier: col(['carrier', 'courier', 'shipper']), postcode: col(['postcode', 'zip', 'zipcode', 'postalcode']), value: col(['value', 'amount', 'total', 'ordervalue']) };
  if (ci.id < 0) return { ok: false, reason: 'The CSV needs an order ID column (for example "id" or "order").' };
  const out = [], issues = [];
  for (const [i, r] of rows.slice(1, 201).entries()) {
    const g = (k) => (ci[k] >= 0 ? String(r[ci[k]] ?? '').trim() : '');
    const id = g('id').slice(0, 20); if (!id) { issues.push(`Row ${i + 2}: no order ID, skipped.`); continue; }
    const status = oneOf(g('status'), ORDER_STATUSES) || 'Processing'; if (g('status') && !oneOf(g('status'), ORDER_STATUSES)) issues.push(`Row ${i + 2}: unknown status "${g('status')}", set to Processing.`);
    const wh = oneOf(g('warehouse'), WAREHOUSES) || WAREHOUSES[0];
    out.push({ id, customer: g('customer').slice(0, 50) || 'Customer', status, warehouse: wh, carrier: g('carrier').slice(0, 30), postcode: g('postcode').slice(0, 12), value: Number(String(g('value')).replace(/[^0-9.]/g, '')) || 0 });
  }
  if (!out.length) return { ok: false, reason: 'No orders could be read from that CSV.' };
  S.orders = out; S.imported = true; log(S, user, 'bulk', `Loaded ${out.length} order${out.length === 1 ? '' : 's'} from a pasted CSV${issues.length ? ` (${issues.length} note${issues.length === 1 ? '' : 's'})` : ''}.`);
  return { ok: true, count: out.length, issues: issues.slice(0, 8), message: `Loaded ${out.length} order${out.length === 1 ? '' : 's'}. ${rows.length - 1 > 200 ? 'Only the first 200 are used. ' : ''}Try a command or a bulk update on them.` };
}
export function restoreOrders(S, userId) { const user = typeof userId === 'string' ? USERS[userId] : userId; S.orders = seedOrders(); S.imported = false; log(S, user, 'bulk', 'Restored the sample orders.'); return { ok: true, message: 'Sample orders restored.' }; }

// ---- context for an AI briefing on a work item
export function briefContext(S, it) {
  const o = it.orderId ? orderOf(S, it.orderId) : null;
  return { id: it.id, type: it.type, title: it.title, status: STATUS_LABEL[it.status], priority: it.priority, overdue_days: Math.max(0, daysLate(it.due)), due: fmtDate(it.due), owner: it.owner ? USERS[it.owner].name : 'unassigned',
    currency: 'USD', amount: it.amount ?? null, purchase_order: it.poAmount ?? null, new_postcode: it.newValue ?? null, rejection: it.rejection, order: o ? { id: o.id, customer: o.customer, status: o.status, value: o.value, postcode: o.postcode } : null,
    approval_rule: whyLevel(S, it), next_step: nextStep(S, it), rules: { no_approval_up_to: S.rules.autoApprove, team_lead_up_to: S.rules.leadLimit }, history: itemHistory(S, it.id).slice(0, 6).map((e) => `${e.t} ${e.who}: ${e.text}`) };
}
