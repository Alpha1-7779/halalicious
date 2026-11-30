# ADR-0002: Pickup times come from owner-published windows, not weekly hours

**Status:** Proposed · **Date:** 2026-11-30 · **Deciders:** project lead, owner (pending)

## Context
Step 2 generates pickup slots from each location's weekly hours (`location_pickup_rules.weekly_hours`) minus
closed dates. The owner says truck stops are not regular: which trucks run, on which dates and at what times
changes week to week. Weekly hours therefore show times the truck is not there, and customers could order for
them in Step 3. The owner wants to publish each week's actual pickup dates and times; anything else is
"Not available".

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Keep weekly hours + closed dates | Already built; no owner work each week | Wrong whenever the schedule changes; owner must remember to add closures |
| Weekly hours, owner "confirms" each week | Default schedule plus a check | Two sources of truth; unconfirmed weeks are ambiguous |
| **Owner-published windows per date** | Exactly what the owner described; one source of truth; simple rule for customers | Owner must publish every week (mitigated by "repeat last week" in admin); empty until published |

## Decision
Availability comes only from `pickup_windows` rows (location, Arizona date, start, end). Slots inside a window use
the location's slot length, lead time and per-slot limit. Dates without a window are "Not available". Weekly hours
remain stored but no longer decide availability.

## Consequences
- New table and migration; `generateSlots` takes a window instead of weekly hours; locations API reports the next
  published pickup instead of today's hours.
- The owner needs a way to publish windows: a loader script until the Step 4 admin console, then a "Publish
  pickups" screen with "repeat last week".
- A location with nothing published shows "Pickup times coming soon" and cannot take orders.
- Step 3 order validation checks the chosen slot is inside a published window.

## Revisit when
The owner runs a fixed weekly schedule for months and finds publishing a chore: add a recurring-window template
that pre-fills each week.
