# OccultNow changelog

## v0.1.0-beta.3

- Share concurrent requests for the same data and limit time, volume, cache size and provider traffic.
- Reject invalid filters and incomplete or duplicate events before caching. Retain previous valid results after a failed refresh.
- Respect provider backoff, handle startup HTML and bound waits for data.
- Publish GitHub Pages manually after the backend, using a cache per version and commit.

## v0.1.0-beta.2

- Choose local start and end times and filter predictions by dynamic class or subclass.
- Adjust maximum uncertainty with a slider or enter an exact value.
- Add and select an observing site directly from Search.
- Use more compact event cards and search filters. The menu now credits the LIneA Solar System Portal.
- Open the native date and time controls directly on touch devices to address the iOS picker issue.
- Refresh predictions on demand. Automatic refresh has been removed.
- Prepare the interface for optional static hosting with a separate Python API.
- Use the same version identifier in the menu and the offline cache.

## v0.1.0-beta.1

- Show results progressively during sequential searches.
- Cancel superseded searches and reuse cached results for longer.
