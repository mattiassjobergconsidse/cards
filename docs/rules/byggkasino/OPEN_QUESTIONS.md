# Byggkasino — open questions and house rules

> Where the owner's source (unoregler.net, *Byggkasino regler*) is silent or unclear. The analysis, alternatives and the other sources (pagat.com *Nordic Casino*, Wikipedia) are in `PLAN.md` §9j. **Owner's answers (2026-12-26): BK-1 yes (high values from the hand), BK-2 picture cards 11/12/13, BK-6 1 point for the last take, BK-8 2 points for most spades, BK-9 play to 16; every other proposed default accepted.** Settled rules go into `RULES_SPEC.md`; rules that stay selectable become house rules, shown in the lobby.

| OQ | Question (short) | Decision | Where |
|---|---|---|---|
| BK-1 | High values (14, 15, 16) | From the hand either value; on the table the low one (owner) | R-BK-VALUE |
| BK-2 | Picture cards | 11, 12, 13 (owner); "pair only" as an option | `courtValues` |
| BK-3 | Must you take? | No | R-BK-TAKE |
| BK-4 | Raising a build's value | Not allowed; double builds only | R-BK-BUILD |
| BK-5 | Your own build | Keep a card that takes it — a different card for each value of your builds; no laying out while you own one | R-BK-BUILD, R-BK-LAY |
| BK-6 | A point for the last take | 1 (owner); none as an option | `lastPoint` |
| BK-7 | A sweep with the last card | Counts | R-BK-SWEEP |
| BK-8 | Most spades | 2 points (owner); 1 as an option | `spadesPoints` |
| BK-9 | Game length | To 16 (owner); 21 or a single pack as options | `target` |
| BK-10 | Equal highest totals | Most spades in that pack, then another pack | R-BK-END |
| BK-11 | Four players | Partners opposite; everyone for themselves as an option | `partners` |
| BK-12 | Who deals | The deal passes left | R-BK-DEAL |
| BK-13 | Several builds at once | Allowed | R-BK-BUILD |
| BK-14 | Building with picture cards | Allowed with 11/12/13 (BK-2), not with "pair only" | R-BK-VALUE |

## House rules (all selectable in the lobby)

| Key | Values | Default | OQ | Meaning |
|---|---|---|---|---|
| `courtValues` | `"numbers"`, `"pairOnly"` | `"numbers"` | BK-2 | Picture cards are 11, 12, 13, or can only be taken by the same rank |
| `lastPoint` | `1`, `0` | `1` | BK-6 | Points for the last take |
| `spadesPoints` | `2`, `1` | `2` | BK-8 | Points for most spades |
| `target` | `16`, `21`, `"onePack"` | `16` | BK-9 | Play to 16 or 21 points, or a single pack |
| `partners` | `true`, `false` | `true` | BK-11 | With 4 players, partners opposite score together |
