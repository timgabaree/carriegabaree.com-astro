import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {parse} from 'node-html-parser';
import articles from '../src/data/articles.json' with {type:'json'};

const production=process.argv.includes('--production');
const root=new URL(production?'../dist-production/':'../dist/',import.meta.url);
const clean=text=>text.replace(/\s+/g,' ').trim();
const advanced=JSON.parse(await readFile(new URL('archive-index/advanced-search.json',root),'utf8'));
const xml=await readFile(new URL('sitemap.xml',root),'utf8');
const listing=parse(await readFile(new URL('publications.html',root),'utf8'));
const guide=await readFile(new URL('llms.txt',root),'utf8');
for(const article of articles){
 const route='/publications/'+article.slug;
 const doc=parse(await readFile(new URL(route.slice(1)+'.html',root),'utf8'));
 assert.equal(doc.querySelectorAll('h1').length,1);
 assert.equal(doc.querySelector('h1').textContent,article.title);
 assert.equal(doc.querySelector('.article-byline').textContent,'By Carrie Gabaree');
 assert.equal(doc.querySelector('link[rel="canonical"]').getAttribute('href'),'https://carriegabaree.com'+route);
 const robots=doc.querySelector('meta[name="robots"]').getAttribute('content');
 assert.match(robots,production?/^index, follow/:/^noindex/);
 assert.equal(doc.querySelector('meta[property="og:type"]').getAttribute('content'),'article');
 assert.ok(listing.querySelector('a[href="'+route+'"]'),'Discoverable from Publications');
 assert.ok(xml.includes('<loc>https://carriegabaree.com'+route+'</loc>'));
 assert.ok(guide.includes('https://carriegabaree.com'+route));
 assert.equal(doc.querySelectorAll('script:not([src]):not([type="application/ld+json"]),[style]').length,0);
 for(const link of doc.querySelectorAll('.publication-article a')){
  if(/^https?:\/\//.test(link.getAttribute('href'))){
   assert.equal(link.getAttribute('target'),'_blank');
   assert.match(link.getAttribute('rel'),/noopener/);
  }else assert.notEqual(link.getAttribute('target'),'_blank');
 }
 assert.deepEqual(doc.querySelectorAll('.article-body > p').map(p=>clean(p.textContent)),article.paragraphs);
 const figures=doc.querySelectorAll('.article-photo');
 assert.equal(figures.length,article.images.length);
 for(const [index,photo] of article.images.entries()){
  const img=figures[index].querySelector('img');
  assert.equal(img.getAttribute('src'),photo.src);
  assert.equal(img.getAttribute('alt'),photo.alt);
  assert.equal(img.getAttribute('width'),String(photo.width));
  assert.equal(img.getAttribute('height'),String(photo.height));
  assert.ok((await stat(new URL(photo.src.slice(1),root))).size<200_000);
  assert.ok(xml.includes('https://carriegabaree.com'+photo.src));
 }
 const schema=doc.querySelectorAll('script[type="application/ld+json"]').map(s=>JSON.parse(s.textContent)).find(s=>s['@type']==='Article');
 assert.equal(schema.author.name,'Carrie Gabaree');
 assert.equal(schema.isBasedOn.url,article.sourceUrl);
 assert.equal(schema.isBasedOn.author.name,article.sourceByline);
 assert.equal(schema.datePublished,article.datePublished);
 const approved=JSON.parse(await readFile(new URL('../src/data/archive-approved.json',import.meta.url),'utf8')).records.find(r=>r.public_url==='https://carriegabaree.com'+route);
 const entry=advanced.records.find(r=>r.url===(approved?'/search/'+approved.id:route));
 assert.ok(entry,'Entire-site search includes article');
 assert.ok(entry.segments.some(s=>s.content.includes(article.paragraphs.at(-1))));
 if(approved){assert.equal(entry.kind,'Publication');assert.ok(!advanced.records.some(r=>r.url===route),'No duplicate website-page result');}
 if(article.editorialNote)assert.ok(doc.querySelector('.article-source').textContent.includes(article.editorialNote));
 if(process.argv.includes('--source')){
  const response=await fetch(article.sourceUrl);assert.equal(response.status,200);
  const source=parse(await response.text()).querySelector('.vbBody');
  assert.deepEqual(source.querySelectorAll('p').filter(p=>!p.closest('li')).map(p=>clean(p.textContent)).filter(Boolean),article.paragraphs,'Full text matches ANC');
  assert.deepEqual(source.querySelectorAll('img').map(i=>new URL(i.getAttribute('src'),article.sourceUrl).href),article.images.map(i=>i.sourceUrl),'All original photos preserved in order');
  assert.deepEqual(source.querySelectorAll('li a').map(a=>a.getAttribute('href')),article.resources.map(r=>r.url),'Original resource links preserved');
 }
}
console.log('Verified both full articles, nine credited photos, attribution, production indexing metadata, sitemaps, AI guide and entire-site search.'+(process.argv.includes('--source')?' Live ANC text and image parity passed.':''));
