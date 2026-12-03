# orthodox-chess
New England Pan-Orthodox Chess Tournament — schedule and player rules

## Tournament-day publishing

The director only operates Chess Caddy: generate the round, enter results, and use **Publish / Update** to update the same Chess Caddy public link.

The event's GitHub Pages site uses `chesscaddy-source.json` to select the active publication. Set `enabled` to `true` and `url` to the exact public `https://chesscaddy.com/t/...` link (without query parameters) once the real event is ready. A config commit triggers a one-time relay before tournament day or starts the live relay on tournament day.

The **Chess Caddy tournament sync** GitHub Actions workflow is scheduled for December 5, 2026 at 9:23 AM Eastern. It reads the public page every 20 seconds until the event ends, publishes a data-only snapshot when it changes, and never changes the Chess Caddy tournament. GitHub Pages checks the repository every 15 seconds; actual visibility can vary with network and GitHub caching. The website retains the last successful snapshot if a refresh fails.

- **Probe**: validates a public link without committing results. Supply a URL in the workflow's optional input.
- **Once**: syncs the configured publication once.
- **Live**: starts polling on the event day. Use this to restart the relay if needed.
- Do not publish sample or practice game results to the event's real publication.

The website continues to map the three designated proctors to separate physical boards; original Chess Caddy board numbers, colors and game results are retained.

## Manual fallback

If the relay is unavailable, set `enabled` to `false` in `chesscaddy-source.json` and upload the native Chess Caddy export as `New England Pan-Orthodox Chess Tournament.json`. The site will use the JSON export instead. Keep local backups after each round regardless of publishing method.

## Tests

Run `python3 -m unittest -v test_chesscaddy_sync.py`. The tests cover the published page parser, whitespace normalization, game outcomes, missing round data and source validation.
