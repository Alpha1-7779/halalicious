# Change request: <title>

**Requested by:** … · **Implementer:** … · **Approver:** … · **Planned window:** YYYY-MM-DD HH:MM (Arizona time)

Avoid Friday to Sunday truck hours unless it is an emergency fix.

## Change
What will change in production (code release, migration, setting, Render config, DNS).

## Reason
Why now; link to PR, issue or incident.

## Risk
**Level:** Low / Medium / High
What could break, for whom, and how we would notice.

## Pre-checks
- [ ] CI green on the commit to deploy
- [ ] Migration reviewed and backward compatible
- [ ] Database backup taken (for data or schema changes)
- [ ] Owner informed if customers may notice

## Steps
1.

## Verification
- [ ] Footer shows System OK and the new version
- [ ] `/health` 200
- [ ] Changed flow tested on a phone

## Rollback
Exact steps to undo, and how long it takes.

## Outcome
Completed / Rolled back · Notes:
