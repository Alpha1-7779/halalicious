# Test cases for B5 home and locations

## /site down: home still renders without panel and bar

1. Point the web app at a local fixture API. With a seasonal sale and announcement enabled and at least one location available, open `/` and verify the sale panel, sale bar, and announcement are visible.
2. Make only `GET /api/v1/site` return HTTP 503. Keep `GET /api/v1/locations` returning the same locations with HTTP 200.
3. Reload `/`. Verify the hero, ordering steps, and location tiles render. The seasonal sale panel, seasonal sale bar, and announcement bar should be absent.
