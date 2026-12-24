import { WorkerEntrypoint } from 'cloudflare:workers';
import {agents} from './agents.ts';
import {queueTraffic} from './geo-traffic.ts';
import { handleContact } from './contact.ts';
import { runContactProbe } from './contact-probe.ts';
import type { Env } from './contact.ts';
import { persistMailIssue } from './monitoring.ts';
import legacyRedirects from '../src/data/legacy-redirects.json' with { type: 'json' };
export { ContactState } from './state.ts';

// Only Cloudflare Workers with an explicit service binding can invoke this named RPC.
export class ContactProbe extends WorkerEntrypoint<Env> {
  async run(scheduledTime: unknown): Promise<'skipped' | 'accepted-for-delivery' | 'send-failed'> {
    if (typeof scheduledTime !== 'number' || !Number.isSafeInteger(scheduledTime) || scheduledTime % 60_000 !== 0) return 'skipped';
    return runContactProbe(scheduledTime, this.env);
  }
}

const pages = 'publications|oral-histories|services|contact|privacy|sitemap|thank-you|search';
const legacyPage = new RegExp(`^/(${pages})(?:/index)?\\.(?:php|html)$`, 'i');
const trailingPage = new RegExp(`^/(${pages})/$`, 'i');
const csp = "default-src 'self'; object-src 'none'; script-src 'self' https://www.googletagmanager.com https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data: https://customer-txz6xqq5qm2ofi03.cloudflarestream.com; media-src 'self' https://media.carriegabaree.com; font-src 'self'; connect-src 'self' https://www.googletagmanager.com https://*.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://cloudflareinsights.com; frame-src https://customer-txz6xqq5qm2ofi03.cloudflarestream.com; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";

async function equalSecret(a: string, b: string): Promise<boolean> {
  const encode = (value: string) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const [left, right] = await Promise.all([encode(a), encode(b)]);
  let difference = 0;
  const l = new Uint8Array(left), r = new Uint8Array(right);
  for (let i = 0; i < l.length; i++) difference |= l[i] ^ r[i];
  return difference === 0;
}

async function authorize(request: Request, env: Env): Promise<Response | undefined> {
  const url = new URL(request.url);
  if (env.ENVIRONMENT === 'local' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return;
  if (env.ENVIRONMENT === 'production') {
    // Preparation is not launch. Missing configuration must never expose a partial site.
    if (env.PRODUCTION_ENABLED !== 'true' || env.CONTACT_MODE !== 'resend' ||
        !env.RESEND_API_KEY || !env.CONTACT_FROM || !env.CONTACT_TO) {
      return new Response('Site not yet enabled.', { status: 503 });
    }
    if (!['carriegabaree.com', 'www.carriegabaree.com'].includes(url.hostname)) {
      return new Response('Not found', { status: 404 });
    }
    if (url.origin !== 'https://carriegabaree.com') {
      // Preserve paths, queries and POST bodies. Never trust forwarded-host headers.
      url.protocol = 'https:';
      url.hostname = 'carriegabaree.com';
      url.port = '';
      return Response.redirect(url.href, 308);
    }
    return;
  }
  if (env.ENVIRONMENT !== 'staging' || !env.STAGING_USER || !env.STAGING_PASSWORD || env.STAGING_PASSWORD.length < 20) {
    return new Response('Staging is locked until access is configured.', { status: 503 });
  }
  if (url.protocol !== 'https:') {
    url.protocol = 'https:';
    return Response.redirect(url.href, 308);
  }
  // Authenticate before serving HTML, downloads, assets, or any form endpoints.
  const expected = `Basic ${btoa(`${env.STAGING_USER}:${env.STAGING_PASSWORD}`)}`;
  if (!await equalSecret(request.headers.get('Authorization') ?? '', expected)) {
    return new Response('Private staging site', {
      status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Astro staging", charset="UTF-8"' },
    });
  }
}

function secure(response: Response, request: Request, env: Env): Response {
  const result = new Response(response.body, response);
  result.headers.set('X-Content-Type-Options', 'nosniff');
  const source = new URL(request.url).pathname.match(/^\/(?:text|sources)\/([\w/-]+)\.(?:txt|json)$/);
  if (result.ok && result.headers.get('Content-Type')?.split(';')[0].toLowerCase() === 'text/plain') {
    result.headers.set('Content-Type', 'text/plain; charset=utf-8');
  }
  if (source && source[1] !== 'index' && result.ok) {
    const page = source[1].replace(/\/part-\d+$/, '');
    result.headers.append('Link', '<https://carriegabaree.com/' + (page === 'home' ? '' : page) + '>; rel="canonical"');
  }
  result.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  result.headers.set('X-Frame-Options', 'SAMEORIGIN');
  result.headers.set('Permissions-Policy', 'camera=(), geolocation=(), microphone=()');
  // Pagefind's dedicated worker has its own CSP; permit WASM there and on the search page fallback.
  // JavaScript eval stays blocked everywhere.
  const searchRuntime=['/search','/archive-index/pagefind-worker.js'].includes(new URL(request.url).pathname);
  // Native browser XML viewers use inline styles to hide the raw source and format the tree.
  const sitemapXml = new URL(request.url).pathname === '/sitemap.xml' && [200, 304].includes(result.status) && /^application\/xml(?:;|$)/i.test(result.headers.get('Content-Type') ?? '');
  // A complete HTML transcript is preferred to its downloadable copy.
  // The standalone Army publication has no equivalent full HTML edition.
  const path = new URL(request.url).pathname;
  if (env.ENVIRONMENT === 'production' && [200,206,304].includes(result.status) &&
      /^application\/pdf(?:;|$)/i.test(result.headers.get('Content-Type') ?? '')) {
    const canonical = /^\/portfolio\/oralhistories\/[A-Za-z0-9-]+-transcript\.pdf$/.test(path)
      ? path.slice(0,-4) : path === '/portfolio/armypubs/cmhPub_70-128.pdf' ? path : null;
    if (canonical) result.headers.append('Link', '<https://carriegabaree.com' + canonical + '>; rel="canonical"');
  }
  const policy = sitemapXml ? csp.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'") : csp;
  result.headers.set('Content-Security-Policy', searchRuntime ? policy.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'") : policy);
  if (new URL(request.url).protocol === 'https:') result.headers.set('Strict-Transport-Security', 'max-age=31536000');
  if (env.ENVIRONMENT !== 'production') {
    result.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    result.headers.set('Cache-Control', 'private, no-store');
    result.headers.append('Vary', 'Authorization');
  } else if (result.status >= 400 || /^\/thank-you(?:[/.]|$)/.test(new URL(request.url).pathname)) {
    result.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    result.headers.set('Cache-Control', 'no-store');
  } else if (/^\/contact-(?:token|submit|conversion)/.test(new URL(request.url).pathname)) {
    result.headers.set('Cache-Control', 'no-store');
  } else if (/text\/html|text\/css|javascript/.test(result.headers.get('Content-Type') ?? '')) {
    result.headers.set('Cache-Control', 'no-cache');
  }
  if (result.headers.get('Content-Type')?.includes('text/html') && result.ok)
    result.headers.append('Link','</.well-known/api-catalog>; rel="api-catalog"; type="application/linkset+json"');
  return result;
}

async function route(request: Request, env: Env): Promise<Response> {
  const blocked = await authorize(request, env);
  if (blocked) return blocked;
  const url = new URL(request.url);
  const agentResponse=await agents(request, env.ASSETS, env.ENVIRONMENT==='local');
  if(agentResponse) return agentResponse;
  let path: string;
  try { path = decodeURIComponent(url.pathname); }
  catch { return new Response('Bad request', { status: 400 }); }
  if (/(^|\/)(?:\.|_notes(?:\/|$)|error_log$)/i.test(path) ||
      /^\/(?:includes|server-php|worker|src|scripts|node_modules|tmp)(?:\/|$)/i.test(path)) {
    return new Response('Not found', { status: 404 });
  }

  const endpoint = /^\/contact-(token|submit|conversion)(?:\.php|\/)?$/.exec(path);
  if (endpoint) return handleContact(request, env, endpoint[1]);
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  // Only these public access and preservation recordings may be downloaded; never proxy a supplied URL.
  const download = /^\/downloads\/(CGDA-0001-walter-mendygral-side-([ab])\.mp3|CGDA-0001_MASTER_Walter_Mendygral_0[12]\.wav)$/.exec(path);
  if (download) {
    const wav = download[1].endsWith('.wav');
    const source = 'https://media.carriegabaree.com/oral-histories/' + (wav ? 'preservation/' : '') + download[1] +
      (download[2] === 'b' ? '?v=20261106-loudness' : '');
    const headers = new Headers();
    for (const name of ['Range', 'If-Range']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    const upstream = await fetch(source, { method: request.method, headers, redirect: 'manual' });
    if (![200, 206, 416].includes(upstream.status)) {
      await upstream.body?.cancel();
      return new Response('Download unavailable. Please try again.', { status: 502 });
    }
    const response = new Response(upstream.body, upstream);
    response.headers.set('Content-Type', wav ? 'audio/wav' : 'audio/mpeg');
    response.headers.set('Content-Disposition', `attachment; filename="${download[1]}"`);
    response.headers.set('Cache-Control', 'no-cache');
    response.headers.set('X-Robots-Tag', 'noindex');
    return response;
  }
  // Preserve old bookmarks, queries and browser-inherited passage fragments.
  const archiveAlias=/^\/archive(?:\/([A-Za-z0-9_-]+))?(?:\.html|\/)?$/i.exec(path);
  if(archiveAlias)return new Response(null,{status:301,headers:{Location:'/search'+(archiveAlias[1]?'/'+archiveAlias[1]:'')+url.search}});
  const page = legacyPage.exec(path) ?? trailingPage.exec(path);
  const alias=(legacyRedirects as Record<string,string>)[path];
  if(alias)return new Response(null,{status:301,headers:{Location:alias+url.search}});
  if(path==='/sitemap.xsl')return new Response(null,{status:301,headers:{Location:'/sitemap'+url.search}});
  const resource = /^\/((?:portfolio\/(?:citations|oralhistories)|publications|services)\/[A-Za-z0-9-]+)(?:\.html|\/)$/.exec(path);
  if (resource) return new Response(null, {status:301,headers:{Location:'/'+resource[1]+url.search}});
  if (page || /^\/index\.(php|html)$/i.test(path)) {
    return new Response(null, { status: 301, headers: { Location: `${page ? `/${page[1].toLowerCase()}` : '/'}${url.search}` } });
  }
  if (/\.php(?:\/|$)/i.test(path)) return new Response('Not found', { status: 404 });
  if (env.ENVIRONMENT !== 'production' && path === '/robots.txt') {
    return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain' } });
  }
  return env.ASSETS.fetch(request);
}

export default {
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const outcome = await runContactProbe(controller.scheduledTime, env);
    if (outcome === 'send-failed') throw new Error('Scheduled contact probe was not accepted');
  },
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    try { const response=secure(await route(request, env), request, env); queueTraffic(request,response,env,ctx); return response; }
    catch {
      if (/^\/contact-(token|submit|conversion)(?:\.php|\/)?$/.test(new URL(request.url).pathname)) {
        try { await persistMailIssue(env, 'contact_runtime_error'); } catch { /* Return failure, never fake success. */ }
      }
      return secure(new Response('Temporarily unavailable. Please try again later.', { status: 503 }), request, env);
    }
  },
};
