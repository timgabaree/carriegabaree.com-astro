import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

// These checks mirror the public production probes. No API credentials or messages.
export function checkKeyword(html, expected, label) {
  assert.ok(html.toLowerCase().includes(expected.toLowerCase()),
    label + ' no longer matches UptimeRobot. Check the rendered page first. If intentional, coordinate the new keyword in site.json and UptimeRobot at release. Keep alerts and TLS enabled.');
}

export function checkMonitorBuild(dir, monitor) {
  checkKeyword(readFileSync(join(dir, 'index.html'), 'utf8'), monitor.home, 'Homepage');
  checkKeyword(readFileSync(join(dir, 'contact.html'), 'utf8'), monitor.contact, 'Contact page');
  if (monitor.pdf) assert.ok(existsSync(join(dir, monitor.pdf)), 'UptimeRobot PDF is missing: ' + monitor.pdf);
  console.log('UptimeRobot build checks passed. Reconcile intentional changes with the dashboard at release.');
}

export async function checkMonitorLive({ domain, uptimeRobot: monitor }, get = fetch) {
  const origin = 'https://' + domain;
  const request = (url, options = {}) => get(url, {redirect:'manual', signal:AbortSignal.timeout(20000), ...options});
  for (const [route, expected] of [['/', monitor.home], ['/contact', monitor.contact]]) {
    const response = await request(origin + route);
    assert.equal(response.status, 200, 'Monitor status for ' + route);
    checkKeyword(await response.text(), expected, route);
  }
  const redirect = await request('https://www.' + domain + '/', {method:'HEAD'});
  assert.ok([301,308].includes(redirect.status), 'Expected a permanent WWW redirect');
  assert.equal(redirect.headers.get('location'), origin + '/', 'WWW redirect destination');
  const ready = await request(origin + '/contact-token');
  assert.equal(ready.status, 200, 'Contact readiness');
  const token = await ready.json();
  assert.ok(typeof token.csrf_token === 'string' && /^[a-f0-9]{64}$/.test(token.csrf_token), 'Invalid contact readiness response');
  assert.equal(token.test_mode, false, 'Production form is in test mode');
  if (monitor.pdf) {
    const pdf = await request(origin + monitor.pdf, {method:'HEAD'});
    assert.equal(pdf.status, 200, 'PDF status');
    assert.match(pdf.headers.get('content-type') ?? '', /^application\/pdf/i, 'PDF content type');
  }
  console.log('Public monitor checks passed. Confirm ' + domain + ' in UptimeRobot after its next poll, including email and TLS checks. Repair any stale condition and confirm recovery.');
}
