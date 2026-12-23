import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import test from 'node:test';
import { validateForm, TOPICS } from '../worker/contact.ts';

const file=(path)=>new URL('../'+path,import.meta.url);
const read=(path)=>readFile(file(path),'utf8');
const json=async(path)=>JSON.parse(await read(path));
const [services,groups,pages,media,site,general]=await Promise.all(['services','service-groups','pages','media','site','contact-topics'].map(name=>json('src/data/'+name+'.json')));
const servicePaths=services.map(service=>'services/'+service.slug);
test('each consultation-based service has a unique route, image, contact topic and service schema',async()=>{
  assert.equal(services.length,16);
  assert.equal(new Set(servicePaths).size,16);
  assert.equal(new Set(services.map(s=>s.image)).size,16);
  assert.equal(new Set(services.map(s=>s.topic)).size,16);
  assert.equal(groups.length,4);
  assert.ok(site.navigation.some(link=>link.href==='/services'&&link.label==='Services'));
  for(const service of services){
    const path='services/'+service.slug;
    assert.match(service.slug,/^[a-z0-9-]+$/);
    assert.equal(service.topic,'service-'+service.slug);
    assert.ok(service.topic.length<=80);
    assert.ok(!Object.hasOwn(general,service.topic));
    assert.ok(groups.some(group=>group.category===service.category));
    const page=pages.find(p=>p.slug===path);
    assert.ok(page&&!page.noindex&&page.publicService===true);
    assert.equal(page.component,'service-detail');
    const schema=page.schema.find(s=>s['@type']==='Service');
    assert.equal(schema.name,service.title);
    assert.equal(schema.url,site.url+'/'+path);
    assert.equal(schema.image,site.url+service.image);
    assert.equal(schema.provider.name,'RGE Solutions LLC');
    assert.equal(schema.availableChannel.serviceUrl,site.url+'/contact?topic='+service.topic);
    assert.ok(!Object.hasOwn(schema,'offers')&&!Object.hasOwn(schema,'price'));
    assert.ok(media.some(m=>m.src===service.image&&m.page==='/'+path&&m.alt===service.imageAlt));
    await access(file('public'+service.image));
  }
  const index=pages.find(page=>page.slug==='services');
  assert.ok(index&&!index.noindex);
  assert.equal(index.schema.find(s=>s['@type']==='CollectionPage').mainEntity.itemListElement.length,16);
  const llms=await read('public/llms.txt');
  for(const slug of servicePaths)assert.ok(llms.includes(site.url+'/'+slug));
});
test('consultation links reuse the existing secure contact form and allowlisted topic values',async()=>{
  const [contact,detail,script,worker]=await Promise.all(['src/content/pages/contact.astro','src/content/pages/service-detail.astro','public/js/contact-form.js','worker/contact.ts'].map(read));
  assert.match(contact,/<ContactForm>/);
  assert.match(contact,/id="contact-inquiry"/);
  assert.match(contact,/value=\{service\.topic\}/);
  assert.match(contact,/Object\.entries\(contactTopics\)/);
  assert.doesNotMatch(contact,/Areas of Interest/);
  assert.match(detail,/contact\?topic=/);
  assert.match(detail,/#contact-inquiry/);
  assert.match(script,/Array\.from\(topicField\.options\)\.some/);
  assert.match(script,/topicField\.value = requestedTopic/);
  assert.match(worker,/Object\.fromEntries\(services\.map/);
  assert.match(worker,/Object\.hasOwn\(TOPICS, data\.topic\)/);
});

test('all service selections pass the existing contact validation without broadening the allowlist',()=>{
  const fields={name:'Synthetic Test',email:'test@example.invalid',message:'Test only, do not send.'};
  for(const service of services){
    assert.equal(validateForm(new URLSearchParams({...fields,topic:service.topic})).status,undefined);
    assert.equal(TOPICS[service.topic],service.title);
  }
  for(const topic of ['__proto__','constructor','service-not-real'])assert.equal(validateForm(new URLSearchParams({...fields,topic})).status,'invalid');
});
