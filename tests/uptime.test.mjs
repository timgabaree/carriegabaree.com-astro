import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkKeyword, checkMonitorLive} from '../WEBSITE-WORKFLOW/uptime.mjs';

test('UptimeRobot rejects the previous title even on an otherwise healthy page', () => {
  assert.throws(() => checkKeyword('<title>Updated</title>', '<title>Previous</title>', 'Home'), /UptimeRobot/);
  checkKeyword('<TITLE>Updated</TITLE>', '<title>Updated</title>', 'Home');
});

test('Monitor checks reject test mode and never submit an inquiry', async () => {
  const settings = {domain:'example.test', uptimeRobot:{home:'Home',contact:'name="csrf_token"',pdf:'/book.pdf'}};
  let testMode = false;
  const get = async (url, options) => {
    assert.ok(['GET','HEAD'].includes(options.method ?? 'GET'));
    assert.equal(options.redirect,'manual');
    switch (url) {
      case 'https://example.test/': return new Response('Home');
      case 'https://example.test/contact': return new Response('<input name="csrf_token">');
      case 'https://www.example.test/': return Response.redirect('https://example.test/',308);
      case 'https://example.test/contact-token': return Response.json({csrf_token:'a'.repeat(64), test_mode:testMode});
      case 'https://example.test/book.pdf': return new Response(null,{headers:{'Content-Type':'application/pdf'}});
      default: assert.fail('Unexpected monitor target');
    }
  };
  await checkMonitorLive(settings,get);
  testMode = true;
  await assert.rejects(checkMonitorLive(settings,get), /test mode/);
});
