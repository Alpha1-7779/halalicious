# Test plan: <feature or release>

**Build / version:** sha-… · **Tester:** … · **Date:** YYYY-MM-DD · **Devices:** iPhone Safari, Android Chrome, WhatsApp in-app browser, desktop

## Scope
What is being tested and what is not.

## Test data
Products, stops, slots and test customers used (no real customer data).

## Cases
| # | Area | Steps | Expected | Result | Notes |
|---|---|---|---|---|---|
| 1 | Checkout | Add goat 5 lb curry cut, choose Gilbert Sat, place order | Order #… Pending; customer email; owner email + Telegram | | |
| 2 | Owner confirm | Open Telegram link, set 12:15pm, confirm | Customer gets confirmation with .ics | | |
| 3 | Cut-off | Try to order after slot cut-off | Slot not offered / clear message | | |
| 4 | Stock | Order more than available | Out of stock message; no order created | | |

## Settings covered
- [ ] `customer_cancel`: call_only / pending_only / until_cutoff
- [ ] `stock_mode`: weekly_pool / per_stop

## Result
Pass / Pass with issues / Fail. Issues raised: …
