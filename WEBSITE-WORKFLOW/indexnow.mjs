import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

export function changes(previous, next) {
  return [...new Set([...Object.keys(next), ...Object.keys(previous)])]
    .filter(url => previous[url] !== next[url]);
}

export async function indexNow(root, host, directory = 'dist-production') {
  const base = 'https://' + host;
  const build = join(root, directory);
  const key = readFileSync(join(build, 'indexnow.txt'), 'utf8').trim();
  assert.match(key, /^[a-f0-9]{32}$/);
  const keyLocation = base + '/indexnow.txt';
  async function live(url) {
    const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(20000)});
    assert.equal(response.status, 200, url);
    return response.text();
  }
  assert.equal((await live(keyLocation)).trim(), key, 'IndexNow verification file mismatch');
  const urls = xml => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replaceAll('&amp;', '&')).sort();
  const list = urls(readFileSync(join(build, 'sitemap.xml'), 'utf8'));
  assert(list.includes(base + '/') && list.length === new Set(list).size);
  assert.deepEqual(urls(await live(base + '/sitemap.xml')), list, 'Live sitemap differs from build');
  const snapshot = {};
  for (const url of list) {
    const u = new URL(url);
    assert(u.origin === base && !u.search && !u.hash && u.href === url && !u.username && !u.password);
    const name = u.pathname.slice(1);
    const file = [name + '.html', join(name,'index.html')].map(f => join(build, f)).find(f=>existsSync(f));
    assert(file, 'Missing page ' + url);
    snapshot[url] = createHash('sha256').update(readFileSync(file)).digest('hex');
  }
  const state = join(root, '.website-workflow-local');
  mkdirSync(state, {recursive:true});
  const receipt = join(state, 'indexnow-' + host + '.json');
  const before = existsSync(receipt) ? JSON.parse(readFileSync(receipt, 'utf8')) : {};
  const urlList = changes(before, snapshot);
  assert(urlList.every(url => new URL(url).origin === base));
  if (!urlList.length) return console.log('IndexNow: no changes.');
  const response = await fetch('https://api.indexnow.org/indexnow', {
    method:'POST', headers:{'Content-Type':'application/json; charset=utf-8'},
    body:JSON.stringify({host,key,keyLocation,urlList}), signal:AbortSignal.timeout(30000), redirect:'error'
  });
  assert([200,202].includes(response.status), 'IndexNow HTTP ' + response.status + '. Retry verification after resolving the error.');
  writeFileSync(receipt+'.tmp', JSON.stringify(snapshot,null,2));
  renameSync(receipt+'.tmp',receipt);
  console.log('IndexNow HTTP', response.status, host, urlList.length, 'URLs', response.status===202?'pending key validation':'received');
}
