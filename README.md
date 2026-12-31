# expresspathology.com.au

The Express Pathology website: patient pages, partner pages and a build-your-own-test builder that reads products from Shopify and sends patients to Shopify checkout.

- **Hosting:** Vercel (static pages plus one serverless function for enquiry forms)
- **Shop and checkout:** Shopify, moved to `shop.expresspathology.com.au`. Checkout, Afterpay and Order Printer Pro keep working as they do now.
- **No framework.** Plain HTML, CSS and JavaScript, so the site is fast and easy to edit.

## Structure

| Path | What it is |
|---|---|
| `src/*.html` | One file per page: home, book (home visit request), tests, partners, telehealth, about, careers, prepare, contact, 404 |
| `src/assets/site.css` | Shared styles, header, footer, mobile rules |
| `src/assets/site.js` | Mobile menu and enquiry forms |
| `src/assets/builder.js` | Build-your-own-test (Shopify Storefront API) |
| `api/enquiry.js` | Receives partner and contact forms and sends them to HubSpot or by email |
| `site.config.json` | Every fact used on the site: fees, contact details, Shopify settings |
| `build.mjs` | Fills in the config, adds the sitemap and robots file, and **refuses to build if anything is missing or any placeholder text remains** |
| `vercel.json` | Clean URLs, security headers, and redirects for every old Shopify URL |

## 1. Fill in `site.config.json`

| Key | Example | Notes |
|---|---|---|
| `bookingUrl` | `/book` | Where "Book a nurse" goes. Currently the home visit request page. Postcode forms add `?postcode=2000` |
| `metroFee`, `regionalFee` | `$99` | Shown exactly as written |
| `cancellationPolicy` | One or two sentences | Shown in pricing and in the FAQ |
| `phone`, `phoneTel`, `email` | | Contact page, footer and structured data |
| `supportHours`, `abn` | | Optional. Hidden from the site when empty |
| `gaMeasurementId`, `metaPixelId` | | Optional analytics |

Each value can also be set in Vercel as an environment variable named `SITE_` plus the key in capitals with underscores, for example `SITE_METRO_FEE`.


## 2. Forms

In Vercel, under Project, Settings, Environment Variables, set up one of these:

- **HubSpot (recommended):** `HUBSPOT_PORTAL_ID` and `HUBSPOT_FORM_ID`. Create a form in HubSpot with the fields email, firstname, lastname, company and message.
- **Email:** `RESEND_API_KEY`, `ENQUIRY_TO` (comma-separated) and `ENQUIRY_FROM` (an address on a domain verified in Resend).

## 3. Deploy

1. Push this repository to GitHub.
2. In Vercel, add a new project and import the repository. The build settings are read from `vercel.json`.
3. Check the preview URL Vercel gives you, including test checkout with one cheap test.

## 4. Go live (domain switch). Do this at a quiet time

1. **Shopify:** go to Settings, Domains. Connect `shop.expresspathology.com.au` and make it the **primary** domain. Checkout then runs on the shop subdomain.
2. **Vercel:** add `expresspathology.com.au` and `www.expresspathology.com.au` to the project.
3. **DNS** (at your domain registrar): point the root and `www` records to Vercel, using the values Vercel shows you. Point `shop` to Shopify (`shops.myshopify.com`).
4. **Shopify:** check that Order Printer Pro, Klaviyo and any app links still use the right domain.
5. **Google Search Console:** add the new site and submit `https://expresspathology.com.au/sitemap.xml`.

Every old link under `/products`, `/collections`, `/pages`, `/blogs`, `/policies`, `/cart` and `/account` redirects to the shop subdomain automatically, so existing links, ads and search results keep working.

## Local preview

```
npm run preview
```

You need a filled-in `site.config.json` first.

## Live booking (Doorstep)

The /book page books home visits straight into Doorstep through the site's own server functions (`api/doorstep/*`, shared code in `lib/doorstep.js`). Credentials never reach the browser.

Set these in Vercel under Settings, then Environment Variables:

| Name | Value |
|---|---|
| `DOORSTEP_CLIENT_ID` | Client ID for the website's own partner account in Doorstep |
| `DOORSTEP_CLIENT_SECRET` | Its client secret |
| `DOORSTEP_API_BASE` | Leave unset to use the **sandbox**. For live bookings set `https://api.bookings.expresspathology.com.au` and use production credentials |

Without the two credentials, /book shows the "request a home visit" form instead. In sandbox mode the page shows a notice that no nurse will be sent.

Booking flow: postcode, then coverage check, then 14 days of live slots shown in the patient's local time, then patient details. The site creates or updates the patient, creates the booking with an idempotency key, and attaches the referral if one was uploaded. If a slot is taken in the meantime, the patient is asked to pick another time.

### PROTCL page

/protcl has its own Doorstep account, so its bookings show under PROTCL and turning it on doesn't change /book.

| Name | Value |
|---|---|
| `DOORSTEP_PROTCL_CLIENT_ID` | Client ID for PROTCL's account |
| `DOORSTEP_PROTCL_CLIENT_SECRET` | Its client secret |
| `DOORSTEP_PROTCL_API_BASE` | `https://api.bookings.expresspathology.com.au` for real bookings. Unset means the sandbox, which the live site ignores |

With these set, home visit patients choose a live morning time, and the visit is booked after payment with the request form attached. Without them, or where a postcode isn't covered, patients give a preferred time and the team confirms by phone.

## Tests, prices and test pages (Shopify)

Every build reads the store's public product feed (`expresspathology.myshopify.com/products.json`), so names, prices and what each test includes always match Shopify. No token is needed. If the store can't be reached, the build uses `data/products.snapshot.json`.

- **Which products appear:** `data/catalog.config.json`. Products tagged "Shop All" are public, minus the `exclude` list (partner panels, duplicates, drafts). Products tagged "hidden" are the build-your-own add-ons.
- **Each public product** gets its own page at `/tests/<handle>`, with what's included, walk-in and home visit options, and structured data for Google.
- **Checkout** uses Shopify cart links (`/cart/<variant>:1`), so Afterpay, Order Printer Pro and order emails keep working unchanged.
- **Corrections** to Shopify content for the website go in `data/product-overrides.json`.
- To change a price or what a test includes, edit it in Shopify and redeploy in Vercel (or wait for the next deploy).

## Home visit request form (until live Doorstep booking is connected)

`/book` shows a request form. The patient uploads their doctor's request form (photos are compressed in the browser) and it is emailed to you as an attachment.

- **Email delivery:** set `RESEND_API_KEY`, `ENQUIRY_TO` (for example express@expresspathology.com.au) and `ENQUIRY_FROM` (an address on a domain verified in Resend) in Vercel.
- **Postcode check:** add postcodes to `data/coverage.json` (`metro` and `regional` lists). The form then shows whether home visits are available, and the metro or regional fee.

## Checkout (Stripe)

Checkout runs on Stripe. Prices are calculated on the server from `lib/price-index.mjs`, which the build generates from the catalogue and coverage data; the browser never sets a price.

- `/checkout` collects patient details, then `api/checkout.js` creates a Stripe Checkout Session.
- `api/stripe-webhook.js` emails the paid order to the team and a confirmation to the patient.

Vercel environment variables:

| Variable | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe secret key (live or test) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook endpoint below |
| `RESEND_API_KEY`, `ENQUIRY_TO`, `ENQUIRY_FROM` | Order and enquiry emails |
| `SITE_URL` | Optional. Fallback origin for Stripe return links |

Stripe webhook: endpoint `https://expresspathology.com.au/api/stripe-webhook`, events `checkout.session.completed` and `checkout.session.async_payment_succeeded`.

## Partner referrals (monthly invoicing)

`/partner-referral` lets invoiced partners upload a referral form with notes, no payment. It is unlisted and protected by an access code. Set `PARTNER_CODES` in Vercel as `Partner name=code`, separated by semicolons, for example `Lifestrands (LSG)=a-long-random-code`.

## Pathology request forms

Every paid panel or Build Your Own order gets a PDF request form, generated in `api/stripe-webhook.js` by `lib/request-form.js` (a port of the Order Printer Pro "Universal Commercial Request Form v13": same sections, lab codes and wording). It is attached to the team's paid-order email. Own-form home visits and partner referrals get no form.

- Lab test lines per panel live in `data/request-form.json`. The build fails if a panel on sale has none. Build Your Own tests print their title, or the rename in `addons`.
- The fasting box is ticked when a line contains a word in `fasting` (fasting insulin, HOMA IR), matching the website's preparation advice.
- Logos and the QR code (to /collection-centres) are in `data/form/` and embedded at build into `lib/form-assets.mjs`.
- Set `FORM_TO_PATIENT=1` in Vercel to also attach the form to the patient's confirmation email.

## Quiz funnel for paid social (`/quiz`)

`/quiz` is the landing page for Meta ads. It runs the same test finder as `/test-finder` in funnel mode: five questions, then first name and email, then the recommendation with the quiz offer and a button straight to checkout. It is not indexed and is not in the sitemap. `/test-finder` is unchanged.

**Offers** are set in `site.config.json` and are priced on the server, never in the browser:

| Key | Effect | Link |
|---|---|---|
| `quizHomeVisitIncludedFrom` (off) | When set to a price, panels at or above it get the nurse home visit included. Currently empty, so the home visit is charged as normal | `/checkout?panel=<handle>&home=1&offer=quiz` |
| `quizDiscountPercent` (`10`) | Percent off the panel, for the follow-up emails | `/checkout?panel=<handle>&offer=quiz10` |

Leave a value empty to turn that offer off. The two offers never combine, and Stripe promotion codes are not accepted on an offer order. The terms shown at `/quiz#offer-terms` are written from the same values.

**Emails.** The first email (the recommendation, with the offer and checkout link) is sent straight away through Resend. For the follow-up emails, set these in Vercel and build a flow in Klaviyo:

| Name | Value |
|---|---|
| `KLAVIYO_PRIVATE_KEY` | A Klaviyo private API key with read and write access to events, lists, profiles and subscriptions. Used by the sign-up forms, checkout tick boxes and paid orders |
| `KLAVIYO_LIST_ID` | The list website sign-ups join. Needed with the key before `signUpForms` can be on |
| `KLAVIYO_QUIZ_SERVER` | Optional. `on` records quiz leads from the server (and stops the team email for each one). Off, the quiz works through the browser as before |

The site then sends two events. `Completed Test Finder` is the flow trigger and carries `panel_title`, `panel_price`, `checkout_url`, `home_visit_included`, `discount_percent`, `discount_price`, `discount_url` and `terms_url`. `Placed Website Order` is sent when any website order is paid: use it as the flow filter so buyers stop receiving follow-ups. Quiz answers are never sent to Klaviyo or to ad platforms.

**Tracking.** Set `metaPixelId` in `site.config.json`. The page sends a bare `Lead` event when the email is captured, with no answers or test names.

**Exit builder.** On `/quiz`, a visitor who looks about to leave is offered a test built around what they want checked and what they want to spend (`src/assets/quiz-exit.js`). It opens once per visit, on any of: the pointer leaving the top of the window (desktop), the back button, or 40 seconds without interaction. It builds from single tests at Build Your Own prices, links straight to checkout, and points to a panel when one covers the same tests for similar money. Open `/quiz?exit=1` to review it. The areas and the tests behind each are listed at the top of that file.
