import test from 'node:test';
import assert from 'node:assert/strict';
import { newState, act, planOrders, ruleParse, importOrders, restoreOrders, parseCSV, briefContext, previewBulk, USERS } from '../public/engine.js';

const plan = (S, text) => planOrders(S, ruleParse(text));

test('the built-in parser turns common commands into exact plans', () => {
  const S = newState();
  let r = plan(S, 'Put all South orders over $300 on hold'); assert.equal(r.op, 'hold'); assert.equal(r.value, 'hold'); assert.deepEqual(r.ids.sort(), ['KF-2004', 'KF-2016']);
  r = plan(S, 'Move held orders to the North warehouse'); assert.equal(r.op, 'warehouse'); assert.equal(r.value, 'North'); assert.deepEqual(r.ids.sort(), ['KF-2004', 'KF-2012']);
  r = plan(S, 'Cancel KF-2004 and KF-2012'); assert.equal(r.op, 'cancel'); assert.deepEqual(r.ids, ['KF-2004', 'KF-2012']);
  r = plan(S, 'switch held orders to DHL'); assert.equal(r.op, 'carrier'); assert.equal(r.value, 'DHL Express');
  r = plan(S, 'Move orders on UPS to South'); assert.equal(r.value, 'South'); assert.equal(r.ids.length, 5);
  r = plan(S, 'Tidy every carrier name'); assert.equal(r.op, 'tidy-carrier'); assert.equal(r.ids.length, 11);
  assert.equal(plan(S, 'make me a sandwich').ok, false);
});

test('plans from the AI are checked strictly: unknown operations, values and filters are refused or ignored', () => {
  const S = newState();
  assert.equal(planOrders(S, { op: 'delete-everything' }).ok, false);
  assert.equal(planOrders(S, { op: 'carrier', value: 'Pigeon Post' }).ok, false);
  const r = planOrders(S, { op: 'warehouse', value: 'north', filter: { statuses: ['held', 'flying'], carriers: ['fedex'], value_min: '200' } });
  assert.ok(r.ok); assert.equal(r.value, 'North'); assert.deepEqual(r.ids, ['KF-2012']);
  assert.equal(planOrders(S, { op: 'hold', value: 'hold', filter: { ids: ['KF-2001; DROP TABLE'] } }).ids.length, S.orders.length);   // a bad id is dropped, not trusted
});

test('a plan never bypasses the review, limits or confirmations', () => {
  const S = newState(); const r = plan(S, 'Cancel KF-2004 and KF-2012');
  assert.equal(act(S, 'maya', 'bulkApply', { op: r.op, ids: r.ids }).ok, false);                       // agents cannot cancel
  assert.equal(act(S, 'leo', 'bulkApply', { op: r.op, ids: r.ids }).ok, false);                        // a lead still has to type CANCEL 2
  const big = plan(S, 'Tidy every carrier name');
  assert.equal(previewBulk(S, USERS.maya, { op: big.op, ids: big.ids }).over, true);                    // over the agent limit: goes for approval
});

test('CSV import reads common column names, quotes and messy values, and can be undone', () => {
  const S = newState();
  assert.deepEqual(parseCSV('a,b\n"x, y","say ""hi"""')[1], ['x, y', 'say "hi"']);
  const r = importOrders(S, 'maya', 'Order ID,Client,State,Site,Courier,Zip,Total\nA-1,"Acme, Inc",held,south,ups,10001,250\nA-2,Beta,weird,north,dhl express,94105,"1,200"\n,No id,held,north,ups,1,1');
  assert.ok(r.ok); assert.equal(S.orders.length, 2); assert.equal(S.orders[0].customer, 'Acme, Inc'); assert.equal(S.orders[0].status, 'Held'); assert.equal(S.orders[1].value, 1200);
  assert.equal(S.orders[1].status, 'Processing'); assert.ok(r.issues.some((x) => /unknown status/.test(x))); assert.ok(r.issues.some((x) => /no order ID/.test(x)));
  assert.equal(plan(S, 'tidy carrier names').ids.length, 2);
  assert.equal(importOrders(S, 'maya', 'customer,status\nAcme,held').ok, false);
  restoreOrders(S, 'maya'); assert.equal(S.orders.length, 16);
});

test('the briefing context carries the facts and the approval rule, not other data', () => {
  const S = newState(); const it = S.items.find((x) => x.id === 'W-102'); const c = briefContext(S, it);
  assert.equal(c.overdue_days, 2); assert.equal(c.order.id, 'KF-2010'); assert.match(c.approval_rule, /team lead/); assert.equal(c.rules.team_lead_up_to, 500);
});
