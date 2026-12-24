import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {agents} from '../worker/agents.ts';
import {toolsFor} from '../public/js/agent-tools.js';

export async function checkDiscovery(){
  const raw=await readFile(new URL('../dist-production/agent-catalog.json',import.meta.url),'utf8');
  const catalog=JSON.parse(raw);
  const output=async file=>readFile(new URL('../dist-production/'+file,import.meta.url),'utf8');
  const [plain,html,script]=await Promise.all(['llms-full.txt','sitemap.html','js/agent-example.js'].map(output));
  assert(!plain.includes('[object Object]')&&!plain.includes('undefined'));
  assert(script.includes('const text = content.textContent;')&&!script.includes('.question-sources'));
  for(const entry of [...catalog.items,...(catalog.records||[])]){
    for(const url of [entry.url,entry.interviewUrl,entry.transcriptUrl,entry.citationUrl].filter(Boolean)){
      assert(plain.includes(url),url);
      assert(html.includes('>'+url+'<'),url);
    }
  }
  const assets={fetch:async req=>{
    assert.equal(req.url,catalog.origin+'/agent-catalog.json');
    return new Response(raw);
  }};
  const request=path=>agents(new Request(catalog.origin+path),assets,false);
  const paths=['/.well-known/api-catalog','/agent-tools.json'];
  const description=await (await request(paths[0])).json();
  const manifest=await (await request(paths[1])).json();
  assert.equal(description.linkset[0].anchor,catalog.origin+'/mcp');
  assert.equal(description.linkset[0]['service-desc'][0].href,catalog.origin+paths[1]);
  assert.equal(manifest.endpoint,description.linkset[0].anchor);
  assert.equal(manifest.catalog,catalog.origin+'/agent-catalog.json');
  assert.deepEqual(manifest.tools.map(t=>t.name),toolsFor(catalog).map(t=>t.name));
  assert(manifest.tools.every(t=>t.annotations.readOnlyHint));
  const map=await readFile(new URL('../dist-production/sitemap.xml',import.meta.url),'utf8');
  for(const item of [...catalog.items,...(catalog.records||[]),{url:catalog.origin+'/assistant-tools'}]){
    assert(map.includes('<loc>'+item.url+'</loc>'),item.url);
  }
  return new Set(paths);
}

await checkDiscovery();
