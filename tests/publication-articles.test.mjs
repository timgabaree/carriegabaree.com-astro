import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import articles from '../src/data/articles.json' with {type:'json'};
import pages from '../src/data/pages.json' with {type:'json'};

test('ANC republications retain distinct source credits and full article content',()=>{
 assert.equal(articles.length,2);
 assert.deepEqual(articles.map(a=>a.paragraphs.length),[13,11]);
 assert.deepEqual(articles.map(a=>a.images.length),[4,5]);
 assert.equal(articles[0].sourceByline,'Carrie Gabaree');
 assert.equal(articles[1].sourceByline,'Army National Military Cemeteries Public Affairs Office');
 assert.match(articles[1].editorialNote,/Written by Carrie Gabaree, with editing/);
 for(const article of articles){
  const page=pages.find(p=>p.slug==='publications/'+article.slug);
  assert.equal(page.noindex,false);assert.equal(page.publicArticle,true);
  assert.equal(page.schema[0].author.name,'Carrie Gabaree');
  assert.equal(page.schema[0].isBasedOn.url,article.sourceUrl);
  assert.ok(article.images.every(p=>p.alt.length>30&&p.width>0&&p.height>0));
  assert.ok(article.paragraphs.every(p=>!/<script|<iframe/i.test(p)));
 }
});
test('article templates keep complete text and accessible source/navigation links',()=>{
 const html=readFileSync(new URL('../src/components/PublicationArticle.astro',import.meta.url),'utf8');
 assert.match(html,/article.paragraphs.map/);assert.match(html,/Back to Publications/);
 assert.match(html,/rel="author"/);assert.match(html,/article.editorialNote/);
 assert.doesNotMatch(html,/set:html/);
});
