import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, act, approvalLevel, previewBulk, queue, queueCounts, nextStep, standardCarrier, tidyPostcode, needsTidyCarrier, orderOf, USERS, SCENARIOS, runStep, itemHistory } from '../public/engine.js';

const item = (S, id) => S.items.find((i) => i.id === id);
const ok = (r) => { assert.ok(r.ok, r.reason); return r; };
const no = (r, re) => { assert.equal(r.ok, false); if (re) assert.match(r.reason, re); return r; };
const lastAudit = (S) => S.audit[0];

test('approval level follows the amount, the purchase order and the rules', () => {
  const S = newState();
  assert.equal(approvalLevel(S, item(S, 'W-101')), null);      // $38.50
  assert.equal(approvalLevel(S, item(S, 'W-102')), 'lead');     // $240
  assert.equal(approvalLevel(S, item(S, 'W-103')), 'admin');    // $1,150
  assert.equal(approvalLevel(S, item(S, 'W-104')), 'admin');    // $3,200
  assert.equal(approvalLevel(S, item(S, 'W-105')), 'admin');    // $410 but does not match its PO
  assert.equal(approvalLevel(S, item(S, 'W-106')), null);       // address fix
});

test('every item says what happens next', () => {
  const S = newState();
  assert.match(nextStep(S, item(S, 'W-101')), /Claim/);
  assert.match(nextStep(S, item(S, 'W-105')), /manager/);
  assert.match(nextStep(S, item(S, 'W-108')), /complete/);
  assert.match(nextStep(S, item(S, 'W-109')), /team lead/);
  assert.equal(nextStep(S, item(S, 'W-110')), 'Done.');
});

test('queues sort overdue and high priority first, and count by status', () => {
  const S = newState();
  const q = queue(S, 'all');
  assert.ok(!q.some((i) => i.status === 'done'));
  assert.equal(q[0].id, 'W-102');   // overdue
  const c = queueCounts(S);
  assert.equal(c.new, 6); assert.equal(c.awaiting_approval, 1); assert.equal(c.approved, 1); assert.equal(c.done, 1); assert.equal(c.all, 9);
  assert.deepEqual(queue(S, 'in_progress', 'leo').map((i) => i.id), ['W-109']);
});

test('a small refund needs no approval: claim then complete', () => {
  const S = newState();
  ok(act(S, 'maya', 'claim', { itemId: 'W-101' }));
  assert.equal(item(S, 'W-101').owner, 'maya');
  no(act(S, 'maya', 'requestApproval', { itemId: 'W-101' }), /no approval needed/);
  ok(act(S, 'maya', 'complete', { itemId: 'W-101' }));
  assert.equal(item(S, 'W-101').status, 'done');
  no(act(S, 'maya', 'claim', { itemId: 'W-101' }), /already/);
});

test('an item that needs approval cannot be completed first', () => {
  const S = newState();
  ok(act(S, 'maya', 'claim', { itemId: 'W-102' }));
  no(act(S, 'maya', 'complete', { itemId: 'W-102' }), /without approval/);
  assert.equal(lastAudit(S).kind, 'blocked');
  ok(act(S, 'maya', 'requestApproval', { itemId: 'W-102' }));
  assert.equal(item(S, 'W-102').level, 'lead');
  no(act(S, 'maya', 'complete', { itemId: 'W-102' }), /before it was approved/);
  ok(act(S, 'leo', 'decide', { itemId: 'W-102', decision: 'approve' }));
  ok(act(S, 'maya', 'complete', { itemId: 'W-102' }));
  assert.equal(item(S, 'W-102').status, 'done');
});

test('nobody approves their own request, and amount limits decide who can approve', () => {
  const S = newState();
  ok(act(S, 'leo', 'requestApproval', { itemId: 'W-109' }));
  no(act(S, 'leo', 'decide', { itemId: 'W-109', decision: 'approve' }), /their own/);
  ok(act(S, 'priya', 'decide', { itemId: 'W-109', decision: 'approve' }));
  ok(act(S, 'maya', 'claim', { itemId: 'W-104' }));
  ok(act(S, 'maya', 'requestApproval', { itemId: 'W-104' }));
  no(act(S, 'leo', 'decide', { itemId: 'W-104', decision: 'approve' }), /operations manager/);
  no(act(S, 'maya', 'decide', { itemId: 'W-104', decision: 'approve' }), /operations manager/);
  ok(act(S, 'priya', 'decide', { itemId: 'W-104', decision: 'approve' }));
});

test('rejecting needs a reason, sends the item back, and the requester sees why', () => {
  const S = newState();
  no(act(S, 'priya', 'decide', { itemId: 'W-105', decision: 'reject', reason: 'no' }), /reason/);
  ok(act(S, 'priya', 'decide', { itemId: 'W-105', decision: 'reject', reason: 'Invoice is $30 above the purchase order.' }));
  assert.equal(item(S, 'W-105').status, 'in_progress');
  assert.match(item(S, 'W-105').rejection, /Priya: Invoice is \$30/);
  assert.match(nextStep(S, item(S, 'W-105')), /Rejected/);
});

test('agents cannot work on someone else’s item or assign work; leads can', () => {
  const S = newState();
  no(act(S, 'maya', 'complete', { itemId: 'W-109' }), /belongs to Leo/);
  no(act(S, 'maya', 'assign', { itemId: 'W-103', to: 'maya' }), /Only a team lead/);
  ok(act(S, 'leo', 'assign', { itemId: 'W-103', to: 'maya' }));
  assert.equal(item(S, 'W-103').owner, 'maya'); assert.equal(item(S, 'W-103').status, 'in_progress');
});

test('completing an address fix updates the order, and is refused for a shipped order', () => {
  const S = newState();
  ok(act(S, 'maya', 'claim', { itemId: 'W-106' }));
  ok(act(S, 'maya', 'complete', { itemId: 'W-106' }));
  assert.equal(orderOf(S, 'KF-2013').postcode, 'OX1 2JE');
  ok(act(S, 'maya', 'claim', { itemId: 'W-107' }));
  no(act(S, 'maya', 'complete', { itemId: 'W-107' }), /locked/);
  assert.equal(orderOf(S, 'KF-2005').postcode, 'ne1 4st');
  no(act(S, 'maya', 'close', { itemId: 'W-107', reason: 'x' }), /reason/);
  ok(act(S, 'maya', 'close', { itemId: 'W-107', reason: 'Order already shipped.' }));
  assert.equal(item(S, 'W-107').status, 'done');
});

test('tidying helpers', () => {
  assert.equal(standardCarrier('dhl express'), 'DHL Express');
  assert.equal(standardCarrier(' royal  mail '), 'Royal Mail');
  assert.equal(standardCarrier('Parcelforce'), null);
  assert.equal(tidyPostcode('bs14dj'), 'BS1 4DJ');
  assert.equal(tidyPostcode('OX1  2JD'), 'OX1 2JD');
  assert.equal(tidyPostcode('nonsense'), null);
});

test('bulk preview shows each change and skips with a reason', () => {
  const S = newState();
  const pv = previewBulk(S, USERS.maya, { op: 'tidy-postcode', ids: ['KF-2001', 'KF-2003', 'KF-2005', 'KF-2013', 'KF-2002'] });
  assert.equal(pv.willChange, 3); assert.equal(pv.skipped, 2);
  assert.deepEqual(pv.rows.find((r) => r.id === 'KF-2003'), { id: 'KF-2003', customer: 'Orchid Florists', field: 'postcode', from: 'bs14dj', to: 'BS1 4DJ', ok: true, reason: '' });
  assert.match(pv.rows.find((r) => r.id === 'KF-2005').reason, /locked/);
  assert.match(pv.rows.find((r) => r.id === 'KF-2002').reason, /Already correct/);
  assert.equal(S.orders[0].postcode, 'm1 2ab');  // a preview never changes anything
  assert.match(previewBulk(S, USERS.maya, { op: 'warehouse', value: 'North', ids: ['KF-2007'] }).rows[0].reason, /picked/);
  assert.equal(previewBulk(S, USERS.maya, { op: 'carrier', ids: ['KF-2001'] }).error, 'Choose a value.');
  assert.equal(previewBulk(S, USERS.maya, { op: 'hold', value: 'release', ids: ['KF-2001', 'KF-2004'] }).willChange, 1);
});

test('within the limit a bulk update applies at once and is recorded', () => {
  const S = newState();
  const r = ok(act(S, 'maya', 'bulkApply', { op: 'tidy-postcode', ids: ['KF-2001', 'KF-2003', 'KF-2005', 'KF-2013'] }));
  assert.equal(r.batch.status, 'applied');
  assert.equal(orderOf(S, 'KF-2001').postcode, 'M1 2AB');
  assert.equal(orderOf(S, 'KF-2005').postcode, 'ne1 4st');
  assert.equal(S.batches[0].applied.length, 3);
  assert.match(lastAudit(S).text, /Applied B-1/);
  no(act(S, 'maya', 'bulkApply', { op: 'tidy-postcode', ids: ['KF-2001'] }), /Nothing would change/);
});

test('over the limit, an agent’s bulk update waits for approval and nothing changes meanwhile', () => {
  const S = newState();
  const ids = S.orders.filter(needsTidyCarrier).map((o) => o.id);
  assert.ok(ids.length > 5);
  const r = ok(act(S, 'maya', 'bulkApply', { op: 'tidy-carrier', ids }));
  assert.equal(r.batch.status, 'pending'); assert.equal(r.batch.level, 'lead');
  assert.equal(orderOf(S, 'KF-2001').carrier, 'dhl express');
  no(act(S, 'maya', 'batchDecide', { batchId: r.batch.id, decision: 'approve' }), /needs a team lead/);
  ok(act(S, 'leo', 'batchDecide', { batchId: r.batch.id, decision: 'approve' }));
  assert.equal(orderOf(S, 'KF-2001').carrier, 'DHL Express');
  assert.equal(S.orders.filter(needsTidyCarrier).length, 0);
  assert.equal(S.batches[0].status, 'applied');
});

test('a lead cannot approve their own batch; rejecting needs a reason', () => {
  const S = newState();
  const ids = S.orders.filter((o) => !['Shipped', 'Delivered', 'Cancelled', 'Picking'].includes(o.status)).map((o) => o.id);
  const r = ok(act(S, 'maya', 'bulkApply', { op: 'warehouse', value: 'North', ids }));
  assert.equal(r.batch.status, 'pending');
  no(act(S, 'maya', 'batchDecide', { batchId: r.batch.id, decision: 'reject', reason: 'long enough' }), /needs a team lead/);
  no(act(S, 'leo', 'batchDecide', { batchId: r.batch.id, decision: 'reject', reason: '' }), /reason/);
  ok(act(S, 'leo', 'batchDecide', { batchId: r.batch.id, decision: 'reject', reason: 'Check the South orders first.' }));
  assert.equal(S.batches[0].status, 'rejected');
  assert.equal(orderOf(S, 'KF-2003').warehouse, 'South');
});

test('rows that changed after the review are skipped when the batch is approved', () => {
  const S = newState();
  const ids = S.orders.filter(needsTidyCarrier).map((o) => o.id);
  const r = ok(act(S, 'maya', 'bulkApply', { op: 'tidy-carrier', ids }));
  orderOf(S, 'KF-2001').carrier = 'FedEx';
  const d = ok(act(S, 'leo', 'batchDecide', { batchId: r.batch.id, decision: 'approve' }));
  assert.match(d.message, /1 skipped/);
  assert.equal(orderOf(S, 'KF-2001').carrier, 'FedEx');
});

test('undo restores old values, but not rows that changed since, and agents cannot undo', () => {
  const S = newState();
  const r = ok(act(S, 'leo', 'bulkApply', { op: 'tidy-postcode', ids: ['KF-2001', 'KF-2003', 'KF-2013'] }));
  orderOf(S, 'KF-2003').postcode = 'BS1 4DK';
  no(act(S, 'maya', 'undo', { batchId: r.batch.id }), /Only a team lead/);
  const u = ok(act(S, 'leo', 'undo', { batchId: r.batch.id }));
  assert.match(u.message, /2 restored, 1 skipped/);
  assert.equal(orderOf(S, 'KF-2001').postcode, 'm1 2ab');
  assert.equal(orderOf(S, 'KF-2003').postcode, 'BS1 4DK');
  no(act(S, 'leo', 'undo', { batchId: r.batch.id }), /not applied/);
});

test('cancelling is for leads and managers, needs a typed confirmation, and cannot be undone', () => {
  const S = newState();
  no(act(S, 'maya', 'bulkApply', { op: 'cancel', ids: ['KF-2004'] }), /Agents cannot cancel/);
  assert.equal(lastAudit(S).kind, 'blocked');
  const pv = previewBulk(S, USERS.leo, { op: 'cancel', ids: ['KF-2004', 'KF-2012', 'KF-2005'] });
  assert.equal(pv.confirm, 'CANCEL 2');
  assert.match(pv.rows.find((r) => r.id === 'KF-2005').reason, /locked/);
  no(act(S, 'leo', 'bulkApply', { op: 'cancel', ids: ['KF-2004', 'KF-2012', 'KF-2005'] }), /Type CANCEL 2/);
  no(act(S, 'leo', 'bulkApply', { op: 'cancel', ids: ['KF-2004', 'KF-2012', 'KF-2005'], confirm: 'cancel 3' }), /Type CANCEL 2/);
  assert.equal(orderOf(S, 'KF-2004').status, 'Held');
  const r = ok(act(S, 'leo', 'bulkApply', { op: 'cancel', ids: ['KF-2004', 'KF-2012', 'KF-2005'], confirm: 'CANCEL 2' }));
  assert.equal(orderOf(S, 'KF-2004').status, 'Cancelled'); assert.equal(orderOf(S, 'KF-2005').status, 'Shipped');
  assert.equal(lastAudit(S).kind, 'destructive');
  no(act(S, 'leo', 'undo', { batchId: r.batch.id }), /cannot be restored/);
  assert.equal(orderOf(S, 'KF-2004').status, 'Cancelled');
});

test('only the manager changes the approval rules, and a change affects new requests', () => {
  const S = newState();
  no(act(S, 'leo', 'rules', { autoApprove: 50, leadLimit: 300 }), /Only the operations manager/);
  no(act(S, 'priya', 'rules', { autoApprove: 50, leadLimit: 40 }), /between/);
  no(act(S, 'priya', 'rules', { autoApprove: 500, leadLimit: 900 }), /between/);
  ok(act(S, 'priya', 'rules', { autoApprove: 50, leadLimit: 200 }));
  assert.equal(approvalLevel(S, item(S, 'W-102')), 'admin');
  ok(act(S, 'maya', 'claim', { itemId: 'W-102' }));
  assert.equal(ok(act(S, 'maya', 'requestApproval', { itemId: 'W-102' })).message.includes('manager'), true);
  assert.equal(lastAudit(S).kind, 'item');
  assert.equal(S.audit.find((e) => e.kind === 'rules').who, 'Priya Nair');
});

test('each item keeps its own history', () => {
  const S = newState();
  ok(act(S, 'maya', 'claim', { itemId: 'W-102' })); ok(act(S, 'maya', 'requestApproval', { itemId: 'W-102' }));
  assert.equal(itemHistory(S, 'W-102').length, 2);
  assert.equal(itemHistory(S, 'W-101').length, 0);
});

test('unknown items and actions are refused', () => {
  const S = newState();
  no(act(S, 'maya', 'claim', { itemId: 'W-999' }), /does not exist/);
  no(act(S, 'maya', 'nope'), /Unknown/);
});

test('every guided walk-through runs and ends as described', () => {
  const expect = {
    queue: (S) => assert.equal(item(S, 'W-102').status, 'done') && 0,
    approval: (S) => { assert.equal(item(S, 'W-109').status, 'approved'); assert.equal(item(S, 'W-104').status, 'awaiting_approval'); assert.equal(item(S, 'W-105').status, 'in_progress'); },
    bulk: (S) => { assert.equal(S.batches.length, 2); assert.equal(S.batches[0].status, 'undone'); assert.equal(S.batches[1].status, 'applied'); assert.equal(orderOf(S, 'KF-2001').carrier, 'dhl express'); assert.equal(orderOf(S, 'KF-2001').postcode, 'M1 2AB'); },
    destructive: (S) => { assert.equal(orderOf(S, 'KF-2004').status, 'Cancelled'); assert.equal(S.audit.filter((e) => e.kind === 'blocked').length, 2); },
    rules: (S) => { assert.equal(item(S, 'W-102').level, 'admin'); assert.equal(S.rules.leadLimit, 200); },
  };
  const expected = { bulk: [true, true, true, true], queue: [1, 1, 1, 1, 1, 1] };
  for (const sc of SCENARIOS) {
    const S = newState(); const results = [];
    for (const st of sc.steps) results.push(runStep(S, st).ok);
    const exp = { queue: [1, 1, 1, 1, 1, 1], approval: [1, 1, 0, 1, 0, 1, 1], bulk: [1, 1, 1, 1], destructive: [0, 0, 1, 0], rules: [0, 1, 1, 1] }[sc.id].map(Boolean);
    assert.deepEqual(results, exp, `${sc.id} step results`);
    expect[sc.id](S);
  }
});
