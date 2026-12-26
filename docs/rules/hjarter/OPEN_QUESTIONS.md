# Hjärter — open questions and house rules

> Where the owner's text (2026-12-21) is silent or ambiguous. The analysis, alternatives and what outside sources say (pagat.com, Store norske leksikon, Wikipedia) are in `PLAN.md` §9f. **Owner's decision (2026-12-26): all proposed defaults accepted, including the owner's rule for 3 and 5 players.** Settled rules go into `RULES_SPEC.md`; rules that stay selectable become house rules, shown in the lobby.

| OQ | Question (short) | Decision | Where |
|---|---|---|---|
| HJ-1 | May hearts be led before a heart has been played? | No, unless the leader holds only hearts; "any time" as an option | `heartsBroken` |
| HJ-2 | First trick: a player who holds only point cards (and can't follow)? | May play one | R-HJ-FIRST |
| HJ-3 | May the queen of spades be led any time? | Yes | R-HJ-BREAK |
| HJ-4 | Pass order | The owner's: right, left, across, hold; pagat's as an option | `passOrder` |
| HJ-5 | Passed cards chosen face down, received together | Yes | R-HJ-PASS |
| HJ-6 | Moon scoring | 0 for the shooter, 26 to the others; −26 to the shooter as an option | `moon` |
| HJ-7 | Game end and ties | 100 or more at the end of a deal; ties share; "play on" as an option | `tieBreak` |
| HJ-8 | 3 players | The owner's rule (one player 18 cards, two in trick 1); passing left, right, hold; pagat's (remove ♦2) as an option | `threePlayer` |
| HJ-9 | 5 players | The owner's rule (two players 11 cards, two in trick 1); passing left, right, hold; pagat's (remove ♣2 and ♦2, ♣3 leads) as an option | `fivePlayer` |
| HJ-10 | 6+ players with two packs | Later (Phase 15) | — |
| HJ-11 | Who deals | The deal passes left | R-HJ-DEAL |
| HJ-12 | Who gets the extra cards with 3 or 5 players? | Dealing starts left of the dealer, so the first one (or two) to the dealer's left | R-HJ-DEAL |
| HJ-13 | Does the queen of spades break hearts? | No: only a heart does | R-HJ-BREAK |

HJ-12 and HJ-13 were settled while writing the spec (2026-12-26), as the closest reading of the owner's text; they can be changed.

## House rules (all selectable in the lobby)

| Key | Values | Default | OQ | Meaning |
|---|---|---|---|---|
| `heartsBroken` | `true`, `false` | `true` | HJ-1 | Hearts may not be led until a heart has been played |
| `passOrder` | `"owner"`, `"pagat"` | `"owner"` | HJ-4 | With 4 players: right, left, across, hold; or left, right, across, hold |
| `moon` | `"othersGet26"`, `"minus26"` | `"othersGet26"` | HJ-6 | Taking all points: the others get 26 each, or the shooter gets −26 |
| `tieBreak` | `"share"`, `"playOn"` | `"share"` | HJ-7 | Equal lowest totals share the win, or deals go on until one is lowest |
| `threePlayer` | `"extraCard"`, `"removeTwo"` | `"extraCard"` | HJ-8 | 3 players: one has 18 cards and plays two in the first trick, or the 2 of diamonds is removed |
| `fivePlayer` | `"extraCards"`, `"removeTwos"` | `"extraCards"` | HJ-9 | 5 players: two have 11 cards and play two in the first trick, or the 2s of clubs and diamonds are removed |
