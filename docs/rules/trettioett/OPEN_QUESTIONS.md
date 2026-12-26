# 31 — open questions and house rules

> Where the owner's text (2026-12-26) is silent or ambiguous. The analysis, alternatives and what outside sources say (pagat.com *Scat* and *Schwimmen*, a Nordic rules page, Wikipedia *Thirty-one*) are in `PLAN.md` §9i. **Owner's decision (2026-12-26): their rules text for the turn (take from the stock or the discard pile), three of a kind = 30, the knocker risks more, and every other proposed default.** Settled rules go into `RULES_SPEC.md`; rules that stay selectable become house rules, shown in the lobby.

| OQ | Question (short) | Decision | Where |
|---|---|---|---|
| TT-1 | What a turn is | The owner's text: take from the stock or the discard pile, then discard (Schwimmen's three table cards not offered) | R-TT-TURN |
| TT-2 | Knocker strictly lowest | Loses 2 (pagat); 1 as an option | `knockerPenalty` |
| TT-3 | Knocker ties for lowest | The knocker is safe; "all tied lose" (the owner's text) as an option | `knockerTie` |
| TT-4 | Three of a kind | 30 (the owner's answer); nothing special or 30½ as options | `threeOfAKind` |
| TT-5 | Aces in any suit | No: one suit only | R-TT-VALUE |
| TT-6 | Out at zero or "on the brink" first | On the brink first; out at zero as an option | `brink` |
| TT-7 | A minimum hand to knock | None; 21 as an option | `knockMinimum` |
| TT-8 | 31 after a knock | Everyone else loses 1, the knocker too | R-TT-31 |
| TT-9 | The stock runs out | Everyone else has one more turn, then the showdown | R-TT-STOCK |
| TT-10 | Players and packs | 2–8, one pack (the owner's text says 3–7) | R-TT-SETUP |
| TT-11 | Who deals next | The deal passes left | R-TT-DEAL |
| TT-12 | Points at the start | 3 (the owner's text); 5 as an option | `lives` |
| TT-13 | May you throw back the card you took from the discard pile? | No (otherwise a turn could change nothing) | R-TT-TURN |
| TT-14 | Every player still in would go out in one deal | The deal doesn't count and is played again | R-TT-BRINK |

TT-13 and TT-14 were settled while writing the spec (2026-12-26); they can be changed.

## House rules (all selectable in the lobby)

| Key | Values | Default | OQ | Meaning |
|---|---|---|---|---|
| `knockerPenalty` | `2`, `1` | `2` | TT-2 | Points a knocker loses when lowest alone |
| `knockerTie` | `"safe"`, `"loses"` | `"safe"` | TT-3 | A knocker tied for lowest is safe, or loses like the others |
| `threeOfAKind` | `"thirty"`, `"none"`, `"thirtyHalf"` | `"thirty"` | TT-4 | Three of a kind is worth 30, nothing special, or 30½ |
| `brink` | `true`, `false` | `true` | TT-6 | With no points left you are on the brink, out at the next loss |
| `knockMinimum` | `0`, `21` | `0` | TT-7 | The lowest hand you may knock with |
| `lives` | `3`, `5` | `3` | TT-12 | Points everyone starts with |
