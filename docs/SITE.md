# Carrie Gabaree · Design and operations

[Overview](../README.md) · [Page guide](PAGES.md) · [Release workflow](../WEBSITE-WORKFLOW/00-START-HERE.md)

## What a visitor needs

The site brings public history services, publications and an oral history archive together. Sixteen service pages lead to the same consultation form. Researchers can reach the recording, transcript and citation guide independently, even if an assistant only finds one record.

The archive separates an interview from its finding aid. A search record ID such as AOBJ-0002 identifies the catalog entry. CORHC-0002 identifies the August 10, 2007 Welch and Albin interview. CORHC-0003 identifies the October 1, 2008 follow-up. Use the dated guide for each citation. The last transcript timestamps of 1:29:57 and 2:30:07 do not establish recording lengths. Preserve unknown dates and rights as unknown. Public access alone does not establish permission to reuse materials.

### A source a researcher can verify

Start with [the 2007 interview](https://carriegabaree.com/portfolio/oralhistories/CORHC-0002-clark-welch-ray-albin). The [05:11 passage](https://carriegabaree.com/portfolio/oralhistories/CORHC-0002-clark-welch-ray-albin-transcript#t-311) links directly to a speaker turn. The [citation guide](https://carriegabaree.com/portfolio/citations/CORHC-0002-clark-welch-ray-albin-citation) identifies the participants and repository. Check the recording when the exact wording matters.

**Implementation.** [Archive processing](../scripts/archive-sources.mjs) converts a timestamp to elapsed seconds. A second turn at the same second gets a numeric suffix. Five-minute windows use the first actual turn as their link, which explains why a window starting at 300 seconds can link to 311. The build checks speaker turns and requires Chicago, MLA and APA entries. Seven transcript pages produced 3,230 unique within-page anchors and 119 excerpts. The approved public snapshot contains eleven searchable records. Side A and Side B can have separate transcript pages without requiring separate catalog records.

The search interface can filter results in the browser. Direct record pages and transcripts already contain HTML when requested without JavaScript. Keep private scans, unapproved text and internal review notes out of the sitemap and public catalog.

## How it works

### Public information and assistant access

A person can use the [assistant guide](https://carriegabaree.com/assistant-tools) without a connection. The example runs in the browser. The copy button copies the displayed question, including its starting URL. A web assistant still decides whether to retrieve a page. A connected client can instead request a structured result.

1. Astro builds public HTML and [catalog data](../src/pages/agent-catalog.json.js). [The source generator](../scripts/render-sources.mjs) follows the canonical sitemap and reads the main content. It omits forms, scripts and hidden elements. It writes a text copy, a JSON description and two indexes. This avoids a second editorial copy drifting from the page.
2. [WebMCP registration](../public/js/webmcp.js) detects browser support and registers tools from [the shared implementation](../public/js/agent-tools.js). Browsers without that interface still have regular links and the interactive example.
3. [The Worker](../worker/agents.ts) exposes `/.well-known/api-catalog`, `/agent-tools.json` and `/mcp`. The stateless MCP endpoint accepts JSON POST requests with a 16 KiB body limit. It rejects a supplied cross-origin Origin header. Responses use `no-store`. The public catalog contains no customer intake data.
4. The inquiry tool prepares a draft. The person reviews it and uses the normal contact form. Tool execution does not send mail, reserve time or authorize a purchase.

**Available tools** — `list_services`, `get_service_details`, `recommend_services`, `prepare_inquiry`, `search_archive`, `get_source`.

### Reproducing the release checks

Run `npm run site:check` under the pinned Node version. Review the production output in `dist-production/`. Check that each sitemap URL has an HTML page, a text alternate and a JSON source. For example, the homepage maps to `/text/home.txt` and `/sources/home.json`. The XML feed contains canonical HTML pages only.

After publication, [source verification](../scripts/verify-sources.mjs) compares live alternate files with the build using SHA-256 and checks response types. A byte match once passed while Chrome displayed broken punctuation. The response lacked a character encoding, so the Worker now declares UTF-8 and the check asserts it. Open a text page with curly punctuation in a browser as a final check.

On December 23, 2026, two MCP clients exercised every listed tool and read the public catalog. The visible copy question matched the pasted text. Repeat public search tests independently of connected tests so access through one route cannot mask failure on another.

### Archive permissions

The Google-Extended restriction remains in place. Access to public transcripts is separate from permission to train a model, republish testimony or reuse a recording. Verify current rights with the holding institution before reuse. In December testing, ChatGPT returned both sets of interview links. Gemini did not verify the records. Compare the answer with the source even when all links are present.

### Disambiguating a record

Call `get_source` with `{"record":"CORHC-0002"}` and again with `{"record":"AOBJ-0002"}`. Both inputs should resolve to the same public record. The date should be `2007-08-10`. Check `interviewUrl`, `transcriptUrl` and `citationUrl` separately. A link to the collection page alone cannot establish which item was used.

Then repeat for CORHC-0003 and check for `2008-10-01`. If both dates resolve to the same transcript, investigate identifier mapping before requesting another crawl.

### Focused verification

Check catalog lookup and archive display behavior. Run from the project root with the pinned Node version and dependencies installed.

```sh
node --test tests/agent-tools.test.mjs tests/archive-display.test.mjs
```

## What the checks establish

On December 23, 2026, all 64 entries in [the live sitemap](https://carriegabaree.com/sitemap.xml) returned 200 without following redirects. Canonical URLs matched and the HTML matched the local output after trimming surrounding whitespace. This check covers the page response. It cannot establish ranking, inbox delivery or whether an assistant will cite a page.

When a page changes, update [the page guide](PAGES.md), its inbound links, metadata and sitemap together. Verify publication before notifying search engines. Compare sitemap processing with individual URL inspection. Keep historical results dated and record any exceptions separately.

## Dependency security

Astro 7.5.3 includes fixes for [dynamic tag handling](https://github.com/advisories/GHSA-mh32-jxcr-mh9f) and [Node image paths](https://github.com/advisories/GHSA-r3h5-4585-7x3w). Overrides within SVGO keep its CSS selector dependencies on patched versions. Reassess these pins when upgrading SVGO. Verify with `npm ci --ignore-scripts`, `npm audit`, `node --test tests/svg-security.test.mjs` and the production build before release.
