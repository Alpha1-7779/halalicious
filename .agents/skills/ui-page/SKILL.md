---
name: ui-page
description: Use when creating or changing a Next.js page, layout, component, form or server action in apps/web (storefront, customer account or owner admin), including styling with Tailwind and shadcn/ui. Not for API routes or business rules.
---

# UI page or component (`apps/web`)

Most customers open the site from a WhatsApp link on a phone, often outdoors. Design for that first.

## Data flow

- **Reads:** server components call the server-side api client in `src/lib/api.ts`.
  Never call the api from client components; never import from `@halalicious/core` in web.
- **Writes:** server actions (`"use server"`) validate with the shared Zod contract, call the api,
  then `revalidateTag()` for affected data (`catalog`, `schedule`, `banners`, `orders`).
- **Client state:** only the cart (Zustand + localStorage) and UI state. Prices in the cart are
  display-only; the server reprices at checkout.

## Layout and style

- Mobile-first: design at 375 px wide, then widen. Tap targets at least 44 px high.
- Brand tokens from `globals.css`: `brand-green`, `brand-gold`, `brand-orange`, `brand-cream`.
  No raw hex colors in components.
- Components from shadcn/ui in `src/components/ui`; feature components in `src/components/shop`,
  `src/components/account`, `src/components/admin`.
- Money with `formatUsd(cents)`; times with the Phoenix time helpers. Per-lb items always say "estimated".

## Accessibility

- Every input has a visible label; errors are announced (`aria-live` or field-level messages).
- Color is never the only signal (Sold out shows text, not just grey).
- Contrast at least 4.5:1 for body text; check gold on cream carefully.
- Keyboard and screen reader work for cart, checkout and the admin confirm form.

## States every page needs

- Loading (`loading.tsx` or skeletons), empty ("No stops scheduled this week"), error (`error.tsx`
  with a call/text fallback), and sold-out or closed-slot states where relevant.

## Admin pages

- Live under `src/app/(admin)/admin/`. Every page checks the owner session on the server.
- Big buttons, one primary action per screen, confirm before destructive actions.

## Done when

- [ ] Works at 375 px and on desktop
- [ ] Loading, empty and error states
- [ ] No business rules in the component
- [ ] Labels, contrast, keyboard checked
- [ ] `pnpm typecheck` and `pnpm build` pass
