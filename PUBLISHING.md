# Publishing pairings and standings

The player website reads the repository's public `tournament.json` every 15 seconds. Chess Caddy remains the pairing engine. No database or credentials in the website.

1. Generate pairings and enter results in Chess Caddy; export the tournament JSON.
2. Keep the original export locally. The optional `import_chess_caddy.py` converter recognizes common player/round/game field names, but must be verified against a real Chess Caddy export before tournament use. It stops on unknown data and does not guess tiebreak scores.
3. Run `python3 import_chess_caddy.py ~/Downloads/export.json --rooms rooms.json` in this repository (omit --rooms if not configured). If the export lacks standings, use `--standings standings.json` with verified values. Review the result with Chess Caddy before publishing.
4. Commit only `tournament.json` (not the raw backup): `git add tournament.json && git commit -m "Publish tournament update" && git push`. Alternatively edit that file in GitHub and commit to main.
5. Verify both Live pairings and Standings on the public site. The site follows the latest published round unless the viewer selects a previous round.

For a manual snapshot, publish physical board numbers. The guide places boards 1–6 in Room 1, boards 7–10 in Room 2, and boards 11–16 in Room 3. An explicit room in the game or the board-to-room mapping overrides that default.

Public snapshot format (illustrative, do not publish these sample players):

```json
{
  "schemaVersion": 1,
  "updatedAt": "2026-12-05T16:00:00Z",
  "rooms": {"1":"Room 1"},
  "rounds": [
    {"number":1,"games":[{"board":1,"white":"Player A","black":"Player B","result":"Pending"}]}
  ],
  "standings": [
    {"rank":1,"name":"Player A","points":0,"buchholz":0,"sonnebornBerger":0,"buchholzCut1":0}
  ]
}
```

Use a new ISO timestamp for each publication, include all published rounds, and keep standings ordered by points, Buchholz, Sonneborn–Berger, then Buchholz Cut 1. A bye has a null board and null opponent; the result should reflect the official decision. Championship playoffs are separate from Swiss standings; round number 6 may be labeled "Playoff" and contain the playoff games.

Publish only agreed display names (initials if appropriate), pairings, room assignments and standings. Do not commit registration details, phone numbers, emails, dates of birth, or raw private backups to the public repository. Git history is public too.

If the raw repository URL cannot be reached, the dashboard falls back to the GitHub Pages copy after deployment.
