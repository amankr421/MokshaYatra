# MokshaYatra tourism expansion

## Public pages

The explorer and travel packages extend the existing Gaya Ji and Bodh Gaya website. The home page and navigation link to both services and to the existing Pind Daan packages. Search works in the browser, including alternate spellings, location, categories, thumbnails and keyboard selection. The map loads when a visitor requests it. Each destination has visitor guidance, a credited gallery and directions. Tour detail pages show the itinerary, service options and a quote form.

| Area | Published destination routes under `/destinations/` |
| --- | --- |
| Gaya Ji | `vishnupad-temple`, `mangala-gauri-temple`, `brahmayoni-hill`, `falgu-river-dev-ghat` |
| Bodh Gaya and immediate circuit | `mahabodhi-temple`, `great-buddha-statue`, `wat-thai-buddhagaya`, `royal-bhutan-monastery`, `metta-buddharam-temple`, `tibetan-monastery`, `indosan-nippon-japanese-temple`, `daijokyo-buddhist-temple`, `chinese-buddhist-temple`, `sujata-stupa`, `dungeshwari-cave-temple`, `muchalinda-sarovar`, `archaeological-museum-bodhgaya` |

| Tour route under `/travel-packages/` | Suggested itinerary |
| --- | --- |
| `gaya-ji-darshan` | One day around Vishnupad, the Falgu riverfront and Mangala Gauri, with hill options subject to mobility and time |
| `bodh-gaya-explorer` | One day around Mahabodhi and the Great Buddha, with a selection of monasteries |
| `gaya-bodh-gaya-complete-tour` | Two days, one in Gaya Ji and one in Bodh Gaya |
| `buddhist-spiritual-journey` | Three days for Mahabodhi, monasteries and a Sujata Stupa and Dungeshwari excursion adjusted for access |
| `customized-private-tour` | A flexible private itinerary based on the traveller’s selected places, pace and requirements |

## Enquiries, admin and payment

Signed-in customers request a quote and track it in **My bookings → Tourism enquiries and bookings**. The admin can search and filter the inbox, review requirements, confirm the availability of services, prepare an itemized quotation and manage the customer’s response. Quote revisions prevent a customer from accepting a superseded offer. A payment link can be opened after acceptance, admin conversion and valid live payment configuration. The existing verification and PDF receipt flow handles the transfer. Tourism and pilgrimage have separate booking views and statistics. The dashboard shows confirmation and receipt downloads. The existing admin WhatsApp sharing flow can be used to send the confirmation and receipt.

The admin can edit and publish destinations, galleries, attribution, hotels, source links and visitor details. Package management includes itinerary, inclusions, a verified price and enablement. The price is informational until the admin issues and the customer accepts a quotation. Tourism questions in the chatbot use destination and package information and link to the relevant pages. The original Pind Daan recommendation flow and ML model remain in place.

## Architecture and changes

- `shared/tourism/` holds the default catalog and SEO rendering shared by the Worker and the static build. `client/src/tourism/`, `client/src/styles/tourism.css` and the existing navigation, homepage, account, admin, booking and chatbot integrations provide the UI.
- `backend/routes/tourism.js`, `backend/services/tourismCatalog.js` and the D1 and Mongo models provide validation, moderation, quote lifecycle and payment conversion. `backend/d1/migrations/0004_tourism.sql` adds `tourism_destinations`, `tourism_packages` and `tourism_enquiries`, with owner and inbox indexes. Existing payment and receipt storage serves accepted tours.
- `backend/tourismPublic.mjs`, `backend/worker.mjs`, `wrangler.jsonc` and `scripts/prerender-tourism.cjs` serve rendered HTML, canonical and social metadata, structured breadcrumbs, attraction and trip data, and the XML sitemap. Direct refreshes work on individual routes. Public catalog and rendering responses use short caches. Large media is served as static assets, with route-level splitting, responsive WebP sizes and lazy loading below the fold.
- The feature uses the existing Worker, Pages gateway, D1 and Workers AI. It adds no paid dependency or storage service. The 96 photo derivatives total about 14 MB across the catalog, with a largest file of about 525 KiB. They are loaded as needed and cached independently. Public route rendering on a cache miss and private operations use Worker and D1 quota. No production load test or concurrent-visitor capacity claim was made. [Workers Limits](https://developers.cloudflare.com/workers/platform/limits/) · [Workers static asset limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

## Sources and publication limits

The 17 published destinations use authentic photographs. Each gallery lists the original file, photographer, license and WebP resize. The full attribution register is in `shared/tourism/destinations.json`. Photos are sourced from Wikimedia Commons under their individual licenses. Content and transport guidance use the source links on the pages. [Bihar Tourism · Gaya](https://tourism.bihar.gov.in/en/destinations/gaya) · [Gaya District · Places of interest](https://gaya.nic.in/places-of-interest/) · [Gaya District · Culture and heritage](https://gaya.nic.in/culture-heritage/) · [UNESCO · Mahabodhi Temple and maps](https://whc.unesco.org/en/list/1056/maps/) · [Directory of Indian Museums](https://bitm.gov.in/wp-content/uploads/2023/06/Directory_of_Indian_Museums_08062023.pdf)

Pretshila Hill, Ramshila Hill, Sita Kund, Akshayavat, the Vietnamese Buddhist Temple and Maya Sarovar remain unpublished while their photography or identity is verified. Mangala Gauri has one verified photograph. Nearby stays use verified listings and directions. Hotel photo permissions, additional coordinates, timed road routes, current opening times where listings conflict, and detailed accessibility information still need primary confirmation. These fields are editable. The site uses addresses and maps where exact coordinates or distances are unavailable.

## Verification and deployment

- The production build pre-renders 24 tourism pages. Local Worker checks cover rendered pages, metadata, sitemap and the 404 response for a draft. Chrome checks cover the directory and details pages at desktop, tablet and mobile widths.
- The local D1 checks cover auth and TOTP, pilgrimage booking and payments, tourism quotes and conversion, customer isolation, UTR verification, receipts, catalog publication and pricing, unsafe image URL rejection, and the existing reviews, enquiry and booking-archive workflow. All 32 frontend tests and 19 backend tests passed. Two backend suites require the optional Mongo integration environment.
- The additive D1 migration was applied on Cloudflare. Public checks covered [Destinations](https://mokshayatra.pages.dev/destinations), [Travel packages](https://mokshayatra.pages.dev/travel-packages) and [Sitemap](https://mokshayatra.pages.dev/sitemap.xml), application assets, health and access restrictions. The release keeps the existing payment and authentication configuration. The rollback point is `checkpoint/pre-tourism` at `44523df`. The additive migration can remain in place if application code is rolled back.
