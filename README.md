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

Room 1 has boards 1–6 (Angelos Boules), Room 2 has boards 7–10 (Othon Pagounes), and Room 3 has boards 11–16 (Mica Khalil). When two of them play each other, their game stays in the lower-numbered home room. Philip Gaetano covers the other room and plays there if paired. If Philip is playing the third regular proctor in the same round, the room list flags where another proctor is needed. The original Chess Caddy game number appears alongside the physical board.

## Manual fallback

If the relay is unavailable, set `enabled` to `false` in `chesscaddy-source.json` and upload the native Chess Caddy export as `New England Pan-Orthodox Chess Tournament.json`. The site will use the JSON export instead. Keep local backups after each round regardless of publishing method.

## Tests

Run `python3 -m unittest -v test_chesscaddy_sync.py`. The tests cover the published page parser, whitespace normalization, game outcomes, missing round data and source validation.

## Event-day views

Players can select **Remember me** on the event page. Their device follows the latest published round and physical board. Open **Upper Room display & print** from Live pairings for the alphabetical wall list. The print button includes every player, including byes, even when the screen is rotating between pages.

After five completed Swiss rounds, **Standings → Championship** shows qualification and playoff pairings. **Tiebreakers → Organizer playoff controls** records drawn colors when needed, results, and the confirmed champion. Copy the generated publication, open the linked GitHub editor, replace `championship.json`, and commit to `main`. A repository writer must publish each update. The public panel checks the file every 20 seconds. Keep playoff games in this publication so they do not alter the five-round Swiss standings.

## Install and offline use

Visit the tournament guide online once. Its service worker saves the guide, scripts, styles and icons for offline reopening. Online navigation requests fresh files. Live feeds, configuration and playoff results bypass the service worker. The guide keeps a timestamped copy of the last successful Swiss and playoff publications on each device, labels it when used, and refreshes on reconnection. The chess clock keeps its own worker under `/clock/`.
