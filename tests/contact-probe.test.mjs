import assert from 'node:assert/strict';
import { test } from 'node:test';
import worker from '../worker/index.ts';
import { sendMail } from '../worker/contact.ts';

const recipient = 'carrie@carriegabaree.com';
const run = (time, env) => worker.scheduled({ scheduledTime: Date.parse(time) }, env);
const base = {
  ENVIRONMENT: 'production', PRODUCTION_ENABLED: 'true', CONTACT_PROBE_ENABLED: 'true',
  CONTACT_MODE: 'resend', CONTACT_FROM: 'probe-fixture@example.test', CONTACT_TO: recipient, RESEND_API_KEY: 'fixture-only',
};
test('production scheduled entry point sends only at 08:15 CT, with stable id, production routing, and isolated application tag', async t => {
  const provider = t.mock.method(globalThis, 'fetch', async () => Response.json({id:'fixture-id'}));
  for (const date of ['2026-01-02T13:15Z','2026-06-02T14:15Z','2026-01-02T14:16Z']) await run(date,base);
  for (const env of [{...base,CONTACT_PROBE_ENABLED:'false'},{...base,ENVIRONMENT:'staging'},{...base,PRODUCTION_ENABLED:'false'}]) await run('2026-01-02T14:15Z',env);
  assert.equal(provider.mock.callCount(),0);
  await run('2026-01-02T14:15Z',base);
  await run('2026-01-02T14:15Z',base);
  await run('2026-06-02T13:15Z',base);
  assert.equal(provider.mock.callCount(),3);
  const [[url, request],[_, retry],[__, summer]] = provider.mock.calls.map(x => x.arguments);
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(request.headers['Idempotency-Key'],'contact-probe-carriegabaree.com-2026-01-02');
  assert.equal(retry.headers['Idempotency-Key'],request.headers['Idempotency-Key']);
  assert.equal(retry.body,request.body);
  assert.equal(summer.headers['Idempotency-Key'],'contact-probe-carriegabaree.com-2026-06-02');
  const mail=JSON.parse(request.body);
  assert.equal(mail.from,base.CONTACT_FROM);
  assert.deepEqual(mail.to,[recipient]);
  assert.equal(mail.subject,'[TEST] carriegabaree.com contact delivery | 2026-01-02');
  assert.deepEqual(mail.tags,[{name:'application',value:'carrie-contact-probe'},{name:'environment',value:'production'}]);
  await sendMail({csrf_token:'normal-fixture',email:'reply@example.test',topic:'',message:'real path fixture'},base);
  const normal=provider.mock.calls.at(-1).arguments[1];
  assert.equal(normal.headers['Idempotency-Key'],'contact-normal-fixture');
  assert.equal(JSON.parse(normal.body).tags[0].value,'carrie-contact');
  assert.match(JSON.parse(normal.body).subject,/^Website inquiry:/);
});
test('probe failures never write a production incident or send to the wrong mailbox', async t => {
  let storeWrites=0;
  const env={...base,DELIVERY_STATUS:{idFromName(){storeWrites++; throw Error('no status writes allowed');}}};
  const provider=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:429}));
  for (const bad of [{...env,CONTACT_TO:'wrong@example.test'},{...env,RESEND_API_KEY:undefined},env]) {
    await assert.rejects(run('2026-01-02T14:15Z',bad),/not accepted/);
  }
  assert.equal(storeWrites,0);
  assert.equal(provider.mock.callCount(),1);
});
