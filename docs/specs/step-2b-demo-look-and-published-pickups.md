# Feature spec: Step 2b — demo look and owner-published pickup times

**Status:** Approved 2026-11-30 (decisions below) · **Owner decision needed:** Qurbani sizes only ·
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
   | `rust` | `#ab401f` | same | primary buttons ("View menu"), Truck tag |
   | `leaf` | `#3c8b37` | same | halal tick circle |
   | `cream` | `#f9e2bf` | same | specials strip, hero gradient |

   Light or dark follows the visitor's device setting (`prefers-color-scheme`), as in the demo. Fonts stay
   Archivo (headings, prices) and Source Sans 3 (body). Every text/background pair meets WCAG AA.
2. **Pickup times come only from owner-published windows** (ADR-0002). A window is: location, Arizona calendar
   date, start time, end time. Slots inside a window follow the location's `slot_minutes`, `lead_minutes` and
   `max_per_slot` exactly as Step 2 rule 5. A date with no window is **Not available**. No date beyond
   today + `days_ahead`.
3. Weekly hours stop deciding availability. They are no longer shown as opening hours; a location tile shows
   its **next published pickup** ("Sat, Dec 6 · 10:00 AM–4:00 PM") or "Pickup times: set in admin" (rule 8).
4. Copy must not promise WhatsApp messages: we do not send WhatsApp. Step 3 of "Order in three steps" says we
   confirm the order (by email/text, Step 3 messaging).
5. **Seasonal sale** (Qurbani now, any large-scale sale later) is one setting, `seasonal_sale`, as in the demo's
   `preorder` setting. When `on`, the storefront shows the sale strip and home panel from the same data:
   - the **sale strip** below the header and any announcement shows "<title> · Reserve now" and jumps to the home panel;
   - the **home-page panel** after the hero shows the title and short text. B7 adds its "Reserve now" button;
   - in B7, the panel's button opens the **Reserve form**. The customer picks an item, quantity, pickup location and
     preferred day/time, and "Send on WhatsApp" opens a chat with the **business WhatsApp number** with all of
     that prefilled, including the item's expected weight range and "final price is set when we weigh it at
     pickup". Nothing is stored and we send no message; the customer sends it.

   The sale is fully owner-defined: **name, description and items**, each item with a label, an **expected
   weight range** (min–max lb) and an optional price per lb. It is a pre-order, not a fixed-price sale: the final
   price is agreed in person after weighing. The owner switches it on/off and edits it in **Admin → Settings**
   (Step 4 admin console, as in the demo); until then it comes from the seed (`packages/core/seed/preorder.json`). Saving reservations,
   an email copy to the owner and a confirmation email to the customer come with Step 3, through the outbox.
   Turning the sale off hides the sale strip and panel. The independent `announcement` setting shows a short
   text bar directly under the header when set.
6. **Quantity selection** (live with the cart in Step 3; shown disabled in 2b): a − / + stepper, starting at the
   product's `min_qty` and moving by `step_qty` — ½ lb for `lb` items, 1 for `pc` and `pack`. No dropdowns.
7. Unchanged from Step 2: prices and specials are decided by the API; hidden/deleted locations 404; ordering
   (cart, checkout) is still not open — Add buttons stay disabled with "Ordering opens soon".
8. **Values the owner sets in admin say so while empty**, on the test site and in production alike (decision
   2026-12-07), instead of "coming soon":
   - no pickup times published for a location → "Pickup times: set in admin";
   - seasonal-sale item without weight or price → "Weight and price: set in admin";
   - any other owner setting that is empty (announcement excepted: empty = hidden) → "<Field>: set in admin".
   Keep the wording in one place in `apps/web` (e.g. `lib/placeholders.ts`) so it can change in one edit.

## Scope
**In:**
- Theme: demo tokens in `globals.css`, light/dark, every Step 2 component restyled.
- Home page, in order: header, announcement, seasonal sale strip, hero with halal badge, seasonal sale panel,
  location cards, "Order in three steps", footer. The hero's "Choose your location" jumps to the cards on the
  same page, and its truck artwork is smaller at 390 px.
- Home and `/locations` cards show the type tag, name, address, "Sample address, to be confirmed" when applicable,
  next pickup, "View menu" while online ordering is off, and Directions. A location carrying an active special
  gets a "Special" badge beside its name. The badge wraps below long names.
- B6 store page (`/shop?location=`): show the selected location beside its next published pickup window, one
  "Change location" link, and Directions. Show the location's active specials above the catalog. In B6, the
  "Special" badge on each location card links directly to that shop's specials section. The catalog includes
  category tabs with "All" and search, item rows (name, PLU and category, price/unit or Ask for price, Special
  badge, disabled Add), and a **Pickup day / Time** picker that shows published days and "Not available" for the rest.
- Data + API for pickup windows; slot generation from windows.
- Sample pickup windows for the test site, so the new flow can be demonstrated: a seed file generates windows
  relative to the day it runs (Mesa every day for the next 7 days, trucks the next Saturday and Sunday), clearly
  marked as samples. Re-run the seed to refresh them.
- Qurbani panel with prefilled WhatsApp message (rule 5).

**Out:** cart and checkout (Step 3); the owner's "Publish pickups" screen — it ships **with the cart** (Step 3),
because published times only matter once customers can order (ADR-0002); "repeat last week" (Step 4 admin);
saving Qurbani reservations and emailing them (Step 3); product photos.

## Settings / owner decisions
| Setting | Values | Default until decided |
|---|---|---|
| `seasonal_sale` | `{ on, navLabel, name, description, items: [{ label, minLb, maxLb, pricePerLbCents? }] }` | on, Qurbani wording from `preorder.json` with sample weight ranges marked "to confirm"; edited in Admin → Settings (Step 4) |
| `announcement` | text, empty = hidden | empty |
| `BUSINESS_WHATSAPP` (env) | E.164 number | test site: the project lead's test number (set in Render and `.env`, never committed); production: the owner's business number |
| `color_scheme` | `device` · `light` · `dark` | **`device`** (decided) |
| `storefront_pickups` | `published` · `weekly_hours` | **`published`** (decided; "repeat last week" in Step 4 admin) |

## Data changes
New migration (never edit 0000–0002):
- `pickup_windows`: id uuid pk, location_id fk → locations (cascade), date (date, Arizona), starts_at_time
  (time), ends_at_time (time), note text null, created_at, updated_at. Unique (location_id, date, starts_at_time).
  Check `ends_at_time > starts_at_time`. Index (location_id, date).
- `settings` rows: `seasonal_sale`, `announcement`, `color_scheme`, `storefront_pickups` (table exists since 0000).
- `location_pickup_rules.weekly_hours` stays (no destructive change) but is no longer used for availability.

## API changes
| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/v1/locations` | service | Returns `nextPickup {date, from, to} \| null` from windows and `hasSpecials` for the location cards |
| GET | `/api/v1/locations/{id}/pickup-days` | service | Next `days_ahead` days: `{date, label, available, windows:[{from,to}]}` |
| GET | `/api/v1/locations/{id}/slots?date=` | service | Unchanged shape; empty when the date has no window |
| GET | `/api/v1/site` | service | Seasonal sale (on, wording, choices, sizes), announcement, colour scheme, phone/WhatsApp contact |
| PUT | `/api/v1/admin/locations/{id}/pickup-windows` | owner | Publish a week's windows — ships with the cart in Step 3 |

## UI changes
| Route | Content |
|---|---|
| `/` | Header, announcement, seasonal sale strip, hero with halal badge and location jump link, seasonal sale panel, pickup location cards, "Order in three steps", footer |
| `/locations` | "Choose your location" + tiles grid; empty: "No locations are open right now" |
| `/shop?location=` | B6: selected location and next pickup window, one Change location link, specials above the catalog (target of the location-card badge), tabs + search, item rows, Pickup day/Time picker with unavailable days labelled "Not available", disabled Add |

States: loading skeletons, empty, error with retry, 404 for hidden locations. Check at 390 px and in both colour
schemes.

## Messages
None in Step 2b.

## Acceptance criteria
- [ ] Given the demo and the test site side by side in light and in dark mode, the colours match the token table.
- [ ] Every text/background pair in both schemes passes WCAG AA (body text 4.5:1, large text and UI 3:1).
- [ ] Given the owner published Chandler Sat Dec 6 10:00–16:00, when a customer opens Chandler's store, then
      Dec 6 is selectable with 30-minute times and Sun Dec 7 shows "Not available".
- [ ] Given no windows published for a location, its tile says "Pickup times: set in admin" and its picker has no
      available day.
- [ ] Given a window today and now within the lead time of every slot, today shows no times (and is labelled
      "Not available today").
- [ ] Given `seasonal_sale.on = true`, the sale strip's "Reserve now" jumps to the panel below the hero.
      The panel shows the title and description. Its own action ships with B7's WhatsApp form. Given
      `on = false`, the strip and panel are absent.
- [ ] On home, the hero's "Choose your location" jumps to the shared location cards, which appear before
      "Order in three steps". In both colour schemes at 390 px, the smaller truck artwork and long card names
      fit without horizontal scrolling.
- [ ] "Special" appears beside the name of each location that carries an active catalog special. "View menu"
      opens that location's shop. In B6, the badge jumps directly to that shop's specials above the catalog.
- [ ] Given a customer picks "Whole goat (Qurbani)", a size, quantity 1, Mesa and a day in the Qurbani panel, when
      they press "Send on WhatsApp", then a chat opens with the business number and a message listing exactly
      those choices; nothing is saved on our side.
- [ ] The home page has no WhatsApp promise in "Order in three steps".
- [ ] `pnpm check:agents && pnpm typecheck && pnpm test && pnpm build` pass.

## Delivery plan
Each task: own worktree (`docs/agents-worktrees.md`), `feature-development`, PR reviewed by the other agent.
Frontend tasks finish with `/impeccable audit` and `/impeccable polish` on the changed pages (both colour schemes,
390 px) and list what was fixed or deliberately skipped in the PR.

Numbering matches the project tracker (`PROJECT_PLAN.md`, Step 2b).

| Wave | Task | Who | Touches |
|---|---|---|---|
| 0 | **B1** Spec + ADR-0002 merged, ADR index row, this plan aligned to the tracker | Claude Code | `docs/` |
| 1 | **B2** Schema and seed: `pickup_windows`, settings `seasonal_sale` and `announcement`, sample windows relative to run date | Claude Code | `packages/core/src/db`, `packages/core/src/seed`, `packages/core/seed` |
| 1 | **B3** Slots from windows, next published pickup in location summaries (closes tracker R5), `/pickup-days` + `/site` routes, contracts | Claude Code | `packages/contracts`, `packages/core/src/services`, `apps/api` |
| 1 | **B4** Theme: demo tokens light/dark in `globals.css`, restyle Step 2 components, contrast pass | Codex | `apps/web/src/app/globals.css`, `apps/web/src/components/ui` |
| 2 | **B5** Home: hero, "Order in three steps", halal badge, seasonal-sale top bar and home panel, `/locations` tiles | Codex | `apps/web/src/app/(storefront)/(home)`, `locations`, header/footer |
| 2 | **B5b** Home section order and jump links, smaller mobile artwork, location Special badges and View menu actions | Codex | `apps/web`, `packages/contracts`, `packages/core` |
| 2 | **B6** Store page: location with next pickup window, one Change location link, specials above catalog with location badge links, tabs + search, −/+ quantity from ½ lb in ½ lb steps (disabled until Step 3), pickup day/time picker with "Not available" | Codex | `apps/web/src/app/(storefront)/shop`, `components/shop` |
| 2 | **B7** Reserve panel + prefilled WhatsApp; one contact setting from env (`BUSINESS_WHATSAPP`, call number; closes tracker R2) | Codex | `apps/web/src/components/sale`, `apps/web/src/lib` |
| 3 | **B8** Deploy to test, set `BUSINESS_WHATSAPP`, run seed; owner compares with the demo | Project lead + owner | — |

## Decisions (2026-11-30)
1. Colour scheme follows the visitor's device, as in the demo.
2. The owner's "Publish pickups" screen ships with the cart (Step 3); until then the test site uses sample windows
   from the seed. Recorded in ADR-0002.
3. Mesa storefront publishes its days like the trucks; "repeat last week" comes with the Step 4 admin.
4. "Reserve now" opens the Qurbani panel and a prefilled WhatsApp chat to the business number. Email (owner copy
   and customer confirmation) is the secondary channel, built in Step 3 through the outbox.
5. Step 3 of "Order in three steps": "Place your order online. We confirm your pickup time, cut it fresh and have
   it ready when you arrive."

6. WhatsApp number comes from the `BUSINESS_WHATSAPP` environment variable (a test number on the test site).
7. Seasonal-sale items carry owner-entered expected weight ranges; final price at weigh-in.
8. Quantities use a − / + stepper from `min_qty` by `step_qty` (½ lb for meat sold by the pound).
9. Empty owner-set values read "… set in admin" everywhere (rule 8), not "coming soon".

## Open questions
1. **Qurbani weight ranges:** the owner's real expected weights (and optional price per lb) for goat, lamb and
   the cow share. The seed ships sample ranges marked "to confirm" until then.
