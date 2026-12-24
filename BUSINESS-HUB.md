# Carrie Gabaree — business-agent service catalog

> December 23, 2026. The public catalog has sixteen service pages. The six website tools are read-only. The guide and catalog do not establish that a separate business profile or third-party agent has been published. [Design notes](docs/SITE.md) · [Page guide](docs/PAGES.md)

The Services index at https://carriegabaree.com/services and its individual service pages are the canonical public catalog. The legal operator is RGE Solutions LLC; the personal professional brand and portfolio remain Carrie Gabaree.

## Website and consultation flow

- The structured service descriptions and images live in `src/data/services.json` and `public/media/services/`. Route and search metadata are registered in `src/data/pages.json`; images in `src/data/media.json`.
- The shared Services index and detail templates avoid duplicating service descriptions. Each detail page links to the existing secure Contact form with an allowlisted topic. No additional payment, booking or contact endpoint is introduced.
- Contact remains the single destination for service inquiries, portfolio/archival questions, rights and permissions, and professional collaboration.
- Project scope, deliverables, availability, timeline and price are individually agreed after consultation. No fixed-price checkout is presented. Generated service illustrations are labeled and do not depict actual client projects.

## Business Hub, after verification and site publication

1. Confirm the Carrie Gabaree business profile is verified before editing it or publishing an agent. Replace the wide profile banner with the existing 1,254 x 1,254 square branded version.
2. Review Business Agent context and configure it to refer to the live Services index and exact relevant service pages. The site catalog and `/llms.txt` are authoritative, not a duplicated fixed-price product feed.
3. Allow customers to ask about services and identify the best fit. Never invent pricing, availability, credentials, past clients, results or project commitments. Scope and quote depend on a human consultation.
4. Ask only for broad objectives, type of project, desired deliverable, intended audience, approximate timeline and whether materials exist. Do not solicit private records, sensitive testimony, government ID or recordings in the first inquiry.
5. Guide the customer to the appropriate service page and its **Request a consultation** link. For general inquiries, use https://carriegabaree.com/contact. Clearly state that a request is not a purchase or booking confirmation.
6. Test examples: veteran wanting to record military service; family preserving a grandparent's stories; museum seeking exhibit research; nonprofit developing an institutional history; historical audio needing preservation; researcher asking about publications. Verify links, consultation routing and no invented prices. Review agent before publishing.

OpenAI's stable product feed specification currently requires a real price and publicly reachable item/image URLs. Do not fabricate a zero or placeholder price for these non-standard engagements. If a future supported price-free service listing exists, reuse this catalog with the individual public service URLs.

Release the website through the documented WebStorm workflow (validation, commit/push, Cloudflare version upload, explicit publication, and live verification) in `WEBSITE-WORKFLOW/00-START-HERE.md`.
