# Feature spec: Step 2b — demo look and owner-published pickup times

**Status:** Draft · **Owner decision needed:** Yes (see Open questions; defaults let work start) ·
**Design doc section:** "Decisions from the customer demo" · **Decision record:** [ADR-0002](../adr/0002-owner-published-pickup-windows.md)

## Problem
The owner reviewed the Step 2 test site (hal.tst.wedigitiz.com) against the WeDigitiz demo they approved
(halalicious-app.onrender.com) and said:
1. The colours are not the demo's colours.
2. The home page is missing the demo's "Order in three steps", the "Zabiha halal, every cut" badge and the
   Qurbani "Reserve now" bar.
3. The shop page (location chips + category list) is confusing. They want the demo flow: choose a location
   from tiles, then that location's store page.
4. Pickup hours per weekday are guesswork. Truck stops change every week, so the owner wants to publish the
   actual dates and times each week; customers may only pick those, and any other date shows "Not available".

## Outcome
The site looks and flows like the demo the owner approved, and the pickup dates a customer sees are exactly
the ones the owner published for that location.

## User stories
- As a customer, I want the site to look like the Halalicious brand I know so that I trust it.
- As a customer, I want to see in three steps how ordering works so that I know what happens after I order.
- As a customer, I want to pick my store or truck from clear tiles, then shop that location only.
- As a customer, I want to see which days a truck is actually coming, and "Not available" for other days.
- As the owner, I want to publish each week the dates and times each truck and the store take pickups.
- As the owner, I want to announce Qurbani pre-orders (and later other news) in a banner I can switch on and off.

## Rules
1. **Colours and type are the demo's tokens, exactly** (taken from the demo's `styles.css`):

   | Token | Light | Dark | Use |
   |---|---|---|---|
   | `bg` | `#fffaf0` | `#1a120e` | page background |
   | `ink` | `#1f1612` | `#f8eedc` | text |
   | `mute` | `#6b5444` | `#cbb49a` | secondary text |
   | `card` | `#ffffff` | `#2a1c15` | cards |
   | `line` | `#ecdcbf` | `#4a3226` | borders |
   | `ox` / `ox2` | `#361e14` / `#1f1612` | same | header, banner, dark surfaces |
   | `saf` | `#f7c21e` | same | step bars, Storefront tag, Special badge, focus ring, "Reserve now" |
   | `rust` | `#ab401f` | same | primary buttons ("Order from here"), Truck tag |
   | `leaf` | `#3c8b37` | same | halal tick circle |
   | `cream` | `#f9e2bf` | same | specials strip, hero gradient |

   Light or dark follows the visitor's device setting (`prefers-color-scheme`), as in the demo. Fonts stay
   Archivo (headings, prices) and Source Sans 3 (body). Every text/background pair meets WCAG AA.
2. **Pickup times come only from owner-published windows** (ADR-0002). A window is: location, Arizona calendar
   date, start time, end time. Slots inside a window follow the location's `slot_minutes`, `lead_minutes` and
   `max_per_slot` exactly as Step 2 rule 5. A date with no window is **Not available**. No date beyond
   today + `days_ahead`.
3. Weekly hours stop deciding availability. They are no longer shown as opening hours; a location tile shows
   its **next published pickup** ("Sat, Dec 6 · 10:00 AM–4:00 PM") or "Pickup times coming soon".
4. Copy must not promise WhatsApp messages: we do not send WhatsApp. Step 3 of "Order in three steps" says we
   confirm the order (by email/text, Step 3 messaging).
5. The banner is data, not code: on/off, text, link, from settings (seeded from `packages/core/seed/preorder.json`).
6. Unchanged from Step 2: prices and specials are decided by the API; hidden/deleted locations 404; ordering
   (cart, checkout) is still not open — Add buttons stay disabled with "Ordering opens soon".

## Scope
**In:**
- Theme: demo tokens in `globals.css`, light/dark, every Step 2 component restyled.
- Home page: header (logo, Locations, How it works), site banner, hero, "Order in three steps", halal badge,
  footer — demo layout and copy (step 3 reworded).
- `/locations`: demo tiles (tag, name, address, "to be confirmed" note, next pickup, Order from here, Directions).
- `/shop?location=`: demo store page — "Ordering for pickup at X · Change location · Directions", this week's
  specials strip, category tabs with "All" + search, item rows (name, PLU · category, price/unit or Ask for price,
  Special badge, option dropdowns, disabled Add), and a **Pickup day / Time** picker that shows published days,
  "Not available" for the rest.
- Data + API for pickup windows; slot generation from windows.
- A way for the owner's pickup windows to get into the database before the admin console exists (Open question 2).

**Out:** cart and checkout (Step 3); the Qurbani reservation form itself (banner links to WhatsApp/phone until
then); admin console UI (Step 4, which adds a "Publish pickups" screen); product photos.

## Settings / owner decisions
| Setting | Values | Default until decided |
|---|---|---|
| `site_banner` | `{ on, text, linkText, href }` | on, "Qurbani pre-orders are open", "Reserve now", WhatsApp link |
| `color_scheme` | `device` · `light` · `dark` | `device` (as in the demo) |
| `storefront_pickups` | `published` · `weekly_hours` | `published` (same as trucks) |

## Data changes
New migration (never edit 0000–0002):
- `pickup_windows`: id uuid pk, location_id fk → locations (cascade), date (date, Arizona), starts_at_time
  (time), ends_at_time (time), note text null, created_at, updated_at. Unique (location_id, date, starts_at_time).
  Check `ends_at_time > starts_at_time`. Index (location_id, date).
- `settings` rows: `site_banner`, `color_scheme`, `storefront_pickups` (table exists since 0000).
- `location_pickup_rules.weekly_hours` stays (no destructive change) but is no longer used for availability.

## API changes
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/locations` | service | Adds `nextPickup {date, from, to} \| null` from windows; drops `todayHours` |
| GET | `/api/v1/locations/{id}/pickup-days` | service | Next `days_ahead` days: `{date, label, available, windows:[{from,to}]}` |
| GET | `/api/v1/locations/{id}/slots?date=` | service | Unchanged shape; empty when the date has no window |
| GET | `/api/v1/site` | service | Banner, colour scheme, phone/WhatsApp contact |
| PUT | `/api/v1/admin/locations/{id}/pickup-windows` | owner (Step 4) | Publish a week's windows (shape fixed now, route ships with admin) |

## UI changes
| Route | Content |
|---|---|
| `/` | Banner bar, hero "Fresh Zabiha halal meat, on wheels." with "Choose your location" + "How it works", "Order in three steps", "Zabiha halal, every cut", footer |
| `/locations` | "Choose your location" + tiles grid; empty: "No locations are open right now" |
| `/shop?location=` | Store header, specials strip, tabs + search, item rows, Pickup day/Time picker (unavailable days disabled and labelled "Not available"), disabled Add |

States: loading skeletons, empty, error with retry, 404 for hidden locations. Check at 390 px and in both colour
schemes.

## Messages
None in Step 2b.

## Acceptance criteria
- [ ] Given the demo and the test site side by side in light and in dark mode, the colours match the token table.
- [ ] Every text/background pair in both schemes passes WCAG AA (body text 4.5:1, large text and UI 3:1).
- [ ] Given the owner published Chandler Sat Dec 6 10:00–16:00, when a customer opens Chandler's store, then
      Dec 6 is selectable with 30-minute times and Sun Dec 7 shows "Not available".
- [ ] Given no windows published for a location, its tile says "Pickup times coming soon" and its picker has no
      available day.
- [ ] Given a window today and now within the lead time of every slot, today shows no times (and is labelled
      "Not available today").
- [ ] Given `site_banner.on = false`, no banner renders.
- [ ] The home page has no WhatsApp promise in "Order in three steps".
- [ ] `pnpm check:agents && pnpm typecheck && pnpm test && pnpm build` pass.

## Delivery plan
Each task: own worktree (`docs/agents-worktrees.md`), `feature-development`, PR reviewed by the other agent.
Frontend tasks finish with `/impeccable audit` and `/impeccable polish` on the changed pages (both colour schemes,
390 px) and list what was fixed or deliberately skipped in the PR.

| Wave | Task | Who | Touches |
|---|---|---|---|
| 1 | **B1** Pickup windows: migration, core service, slots from windows, `pickup-days` + `site` routes, contracts, loader script, ADR-0002 accepted | Claude Code | `packages/*`, `apps/api` |
| 1 | **B2** Theme: demo tokens light/dark in `globals.css`, restyle Step 2 components | Codex | `apps/web/src/app/globals.css`, `apps/web/src/components/ui` |
| 2 | **B3** Home + banner + `/locations` tiles | Codex | `apps/web/src/app/(storefront)/(home)`, `locations`, header/footer |
| 2 | **B4** Store page + pickup day/time picker | Claude Code | `apps/web/src/app/(storefront)/shop`, `components/shop` |
| 3 | **B5** Owner review on hal.tst.wedigitiz.com with the demo side by side | You | — |

## Open questions
1. **Light, dark or device?** The demo follows the phone's setting; the owner's screenshots were dark. Default:
   follow the device (exact demo behaviour).
2. **How does the owner publish windows before the admin console (Step 4)?** Options: (a) owner sends the week's
   schedule and we load it with a script (`pnpm --filter @halalicious/core pickups:publish <file>`); (b) pull a
   small owner-only "Publish pickups" page forward from Step 4 (needs owner sign-in). Default: (a) for the test
   site, (b) before launch.
3. **Mesa storefront:** publish its days too, or keep fixed weekly hours? Default: publish, with a "repeat last
   week" action in the admin later.
4. **Qurbani "Reserve now"** goes where until the reservation form exists? Default: WhatsApp chat with a
   prefilled message.
5. **Step 3 wording:** "Place your order online. We confirm your pickup time, cut it fresh and have it ready when
   you arrive." OK?
