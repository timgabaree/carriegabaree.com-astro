import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root = process.env.PUBLIC_SITE_ENV === 'local' ? 'dist' : 'dist-production';
const local = process.argv[2];
const read = path => readFileSync(root+path,'utf8');
const {origin} = JSON.parse(read('/agent-catalog.json'));
async function verify(path, type) {
  const response = await fetch((local || origin)+path, {redirect:'error',signal:AbortSignal.timeout(20000)});
  assert.equal(response.status,200,path);
  assert(response.headers.get('content-type')?.includes(type),path);
  if (type === 'text/plain') assert.match(response.headers.get('content-type'), /charset=utf-8/i, path);
  const digest = text => createHash('sha256').update(text).digest('hex');
  assert.equal(digest(await response.text()),digest(read(path)),path);
}
await verify('/sources/index.json','application/json');
await verify('/text/index.txt','text/plain');
const queue = JSON.parse(read('/sources/index.json'));
async function check() {
  while (queue.length) {
    const page = queue.shift();
    const path = new URL(page.source).pathname;
    await verify(path,'application/json');
    await verify(new URL(page.text).pathname,'text/plain');
    const {passages} = JSON.parse(read(path));
    if (passages) {
      const html = await (await fetch((local||origin)+new URL(page.url).pathname,{signal:AbortSignal.timeout(20000)})).text();
      for(const part of passages) {
        assert(html.includes('id="'+new URL(part.url).hash.slice(1)+'"'),part.url);
        await verify(new URL(part.text).pathname,'text/plain');
      }
    }
  }
}
await Promise.all(Array.from({length:3},check));
console.log('Verified source indexes, all page formats and passage files over HTTP.');
