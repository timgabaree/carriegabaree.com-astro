import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker, {ContactProbe} from '../worker/index.ts';
import { sendMail } from '../worker/contact.ts';

const recipient = 'carrie@carriegabaree.com';
const run = (time, env) => worker.scheduled({ scheduledTime: Date.parse(time) }, env);
const base = {
  ENVIRONMENT: 'production', PRODUCTION_ENABLED: 'true', CONTACT_PROBE_ENABLED: 'true', CONTACT_PROBE_PILOT_DAY: '2026-12-13',
  CONTACT_MODE: 'resend', CONTACT_FROM: 'probe-fixture@example.test', CONTACT_TO: recipient, RESEND_API_KEY: 'fixture-only',
};
test('production scheduled entry point sends only at 08:15 CT, with stable id, production routing, and isolated application tag', async t => {
  const provider = t.mock.method(globalThis, 'fetch', async () => Response.json({id:'fixture-id'}));
  let now;
  t.mock.method(Date, 'now', () => now);
  const runAt = (time, env = base, clock = time) => { now = Date.parse(clock); return run(time, env); };
  for (const date of ['2026-12-13T13:15Z','2026-12-13T14:16Z','2026-12-12T14:15Z','2026-12-14T14:15Z','2027-12-13T14:15Z']) await runAt(date);
  for (const pilot of [undefined, '', '2026-12-3', '2026-02-30', '2027-12-13', '2026-12-13 ']) {
    await runAt('2026-12-13T14:15Z', {...base, CONTACT_PROBE_PILOT_DAY: pilot});
  }
  await runAt('2026-12-13T14:15Z', base, '2027-12-13T14:15Z');
  await runAt('2026-12-13T14:15Z', base, '2026-12-13T14:25:01Z');
  await runAt('2026-12-13T14:15Z', base, '2026-12-13T14:14:59Z');
  for (const env of [{...base,CONTACT_PROBE_ENABLED:'false'},{...base,ENVIRONMENT:'staging'},{...base,PRODUCTION_ENABLED:'false'}]) await runAt('2026-12-13T14:15Z',env);
  assert.equal(provider.mock.callCount(),0);
  await runAt('2026-12-13T14:15Z');
  await runAt('2026-12-13T14:15Z');
  assert.equal(provider.mock.callCount(),2);
  const [[url, request],[_, retry]] = provider.mock.calls.map(x => x.arguments);
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(request.headers['Idempotency-Key'],'contact-probe-carriegabaree.com-2026-12-13');
  assert.equal(retry.headers['Idempotency-Key'],request.headers['Idempotency-Key']);
  assert.equal(retry.body,request.body);
  const mail=JSON.parse(request.body);
  assert.equal(mail.from,base.CONTACT_FROM);
  assert.deepEqual(mail.to,[recipient]);
  assert.equal(mail.subject,'[TEST] carriegabaree.com contact delivery | 2026-12-13');
  assert.deepEqual(mail.tags,[{name:'application',value:'carrie-contact-probe'},{name:'environment',value:'production'}]);
  await sendMail({csrf_token:'normal-fixture',email:'reply@example.test',topic:'',message:'real path fixture'},base);
  const normal=provider.mock.calls.at(-1).arguments[1];
  assert.equal(normal.headers['Idempotency-Key'],'contact-normal-fixture');
  assert.equal(JSON.parse(normal.body).tags[0].value,'carrie-contact');
  assert.match(JSON.parse(normal.body).subject,/^Website inquiry:/);
});
test('probe failures never write a production incident or send to the wrong mailbox', async t => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-13T14:15Z'));
  let storeWrites=0;
  const env={...base,DELIVERY_STATUS:{idFromName(){storeWrites++; throw Error('no status writes allowed');}}};
  const provider=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:429}));
  for (const bad of [{...env,CONTACT_TO:'wrong@example.test'},{...env,RESEND_API_KEY:undefined},env]) {
    await assert.rejects(run('2026-12-13T14:15Z',bad),/not accepted/);
  }
  assert.equal(storeWrites,0);
  assert.equal(provider.mock.callCount(),1);
});

test('private RPC targets only its own recipient, accepts an exact minute and cannot bypass the one-day or disabled gate', async t => {
  const tick = Date.parse('2026-12-13T14:15:00Z');
  t.mock.method(Date, 'now', () => tick + 1000);
  const provider = t.mock.method(globalThis, 'fetch', async () => Response.json({id:'fixture-id'}));
  const rpc = new ContactProbe({}, base);
  for (const value of [undefined, null, String(tick), {scheduledTime:tick}, NaN, Infinity, tick+1, tick-60000]) {
    assert.equal(await rpc.run(value),'skipped');
  }
  assert.equal(await new ContactProbe({}, {...base,CONTACT_PROBE_ENABLED:'false'}).run(tick),'skipped');
  assert.equal(provider.mock.callCount(),0);
  assert.equal(await rpc.run(tick),'accepted-for-delivery');
  await run('2026-12-13T14:15Z',base);
  assert.equal(provider.mock.callCount(),2);
  const [[, rpcOptions],[, cronOptions]]=provider.mock.calls.map(c=>c.arguments);
  assert.deepEqual(JSON.parse(rpcOptions.body).to,[recipient]);
  assert.equal(rpcOptions.headers['Idempotency-Key'],cronOptions.headers['Idempotency-Key']);
  assert.equal(rpcOptions.body,cronOptions.body);
});
