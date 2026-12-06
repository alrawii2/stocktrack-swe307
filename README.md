# StockTrack

Browser-based inventory and order-tracking system for micro and small retail shops.
Term project for **SWE307 Software Systems Analysis and Design**, İstinye University, Fall 2026 (instructor: Dr. Alper ÖNER).

| | Address |
|---|---|
| Customer storefront | https://anasravioglu.pages.dev |
| Admin panel | https://admin.anasravioglu.pages.dev |

**Demo logins**

| Site | Email | Password |
|---|---|---|
| Storefront | `customer@stocktrack.demo` | `demo123` |
| Admin panel | `admin@stocktrack.demo` | `admin123` |

Both sites also have a one-click "demo" button on the sign-in screen. The data is demo data and anyone can change it; **Settings → Reset demo** in the admin panel restores the baseline (8 products, 130 units, ₺13.049,00 at unit cost).

## What it does

- **Dashboard KPIs:** products, units in stock, low-stock items, inventory value (TRY), a 14-day revenue chart.
- **Low-stock detection:** a product is flagged *Reorder* when `stock ≤ min`.
- **Reorder suggestions:** suggested quantity `max(min × 2 − stock, 1)`; one click creates the draft supplier orders.
- **Sale validation:** a counter sale is blocked when the quantity is larger than the stock.
- **Storefront:** browse, search, categories, saved items, bag, checkout, order tracking; customer accounts.
- **Orders and purchasing:** order statuses (cancelling restores stock once, delivering records the sale once), suppliers, purchase orders, receiving stock, sales report with CSV export.
- **One shared dataset:** an order placed in the store shows up in the admin panel within seconds.

## How it is built

```
public/                 static sites served by Cloudflare Pages
  index.html            customer storefront
  admin/                admin panel (index.html, admin.css, admin.js)
  assets/
    data.js             the ST module: business rules, validation, sessions, password hashing, storage, cloud sync
    store.js, store.css storefront interface
    base.css            shared design tokens
    icons.js            Lucide icons (inline SVG)
    img/                product photographs
    vendor/             GSAP, ScrollTrigger, Lenis (animation and smooth scrolling)
functions/api/state.js  Cloudflare Pages Function: GET/PUT /api/state, stores the shared data in D1
wrangler.toml           Cloudflare configuration (Pages output folder, D1 binding)
deploy.sh               deploys the storefront and the admin panel
tests/                  test page (TC01–TC14), phone-width check (TC16), notes for TC15
```

Plain HTML, CSS and JavaScript with no build step. The shared data lives in one JSON object in the browser (`localStorage`) and is mirrored to a
Cloudflare D1 table (`state`) through `/api/state`; the bag and saved items stay in each browser. Passwords are stored only as hashes.

## Run it locally

No installation is needed. Either double-click `public/index.html` (storefront) or `public/admin/index.html` (admin panel), or use a small web server:

```bash
cd public
python3 -m http.server 4173
# open http://localhost:4173 and http://localhost:4173/admin/
```

Locally the data stays in your browser. The cloud database is only used by the deployed sites.

## Tests

Open `tests/run-tests.html` in a browser: it runs 14 test cases (TC01–TC14) against the real data module on a private copy of the data and shows
the result of each. `tests/README.md` explains the phone-width check (TC16) and the live-site sync check (TC15).

## Deploy (optional)

Needs a Cloudflare account and [Wrangler](https://developers.cloudflare.com/workers/wrangler/):

```bash
npx wrangler d1 create stocktrack-state   # put the printed database_id into wrangler.toml
npx wrangler pages project create <name> --production-branch main
./deploy.sh                               # edit the project name inside first
```

## Credits and licences of third-party parts

GSAP and ScrollTrigger (GreenSock, standard no-charge licence), Lenis (MIT), Lucide icons (ISC), Google Fonts families Bricolage Grotesque, Geist,
Geist Mono and Instrument Serif (SIL Open Font Licence). The product photographs were generated with ChatGPT image generation.

## AI use

AI tools were used in this project: for the original prototype, and for the redesigned storefront and admin panel, the shared data module,
the cloud sync and the deployment. The full declaration, naming every tool and what it was used for, is in the report, section 5.14.

## Team

Anas Ravioğlu, Mohanad Abar, Abdullah Al shawaf, Mustafa Alani, Kerem Şahin, Majd Aakoulah (tester) (Group 4).
