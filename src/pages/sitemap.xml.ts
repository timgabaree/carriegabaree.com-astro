import type { APIRoute } from 'astro';
import pages from '../data/pages.json';import media from '../data/media.json';import site from '../data/site.json';
import {readArchive} from '../../scripts/archive-data.mjs';
const archive:{id:string}[]=readArchive();
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const GET:APIRoute=()=>new Response('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">'+[...pages.filter(p=>!p.noindex).map(p=>'/'+p.slug),'/assistant-tools','/sitemap','/search',...archive.map(r=>'/search/'+r.id)].map(p=>'<url><loc>'+xml(site.url+p)+'</loc>'+(
  p==='/' || p==='/services' || p.startsWith('/services/') || p==='/contact' || p==='/sitemap'
    ? '<lastmod>2026-12-23</lastmod>' : ''
)+media.filter(m=>m.page===p || m.additionalPages?.includes(p)).map(m=>'<image:image><image:loc>'+xml(site.url+m.src)+'</image:loc></image:image>').join('')+'</url>').join('')+'</urlset>',{headers:{'Content-Type':'application/xml; charset=utf-8'}});
