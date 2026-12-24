# Hollywood — open questions and house rules

> Where the original rules (a one-page Swedish sheet from 2013) are silent or ambiguous. The analysis, alternatives and what outside sources say are in `PLAN.md` §9c. **Owner's decision (2026-12-21): all proposed defaults accepted.** Rules that are settled appear in `RULES_SPEC.md`; rules that stay selectable are house rules (table at the end), shown in the lobby.

| OQ | Question (short) | Decision | Where |
|---|---|---|---|
| HW-1 | How many jokers? | As many as players; 4, 5 or 6 selectable | `jokers` |
| HW-2 | First discard face down? | Face up (the original's "face down" is a slip) | R-HW-SETUP-3 |
| HW-3 | Does a turn end with a discard? | Yes | R-HW-DISCARD |
| HW-4 | Going out by discarding the last card (rounds 1–5)? | Allowed | `goOutByDiscard` |
| HW-5 | Round 6: lay down the whole hand after drawing, no discard? | Yes | `round6NoDiscard` |
| HW-6 | Contract melds longer than required? | Allowed | `contractMeldsMayBeLonger` |
| HW-7 | Extra melds when laying down the contract? | Not allowed | `extraMeldsAtFirstMeld` |
| HW-8 | Lay off in the same turn as laying down? | Allowed | `layOffSameTurn` |
| HW-9 | New melds after the contract? | Not allowed (only laying off) | `newMeldsAfterContract` |
| HW-10 | Buy order and who draws first | Nearest after the player in turn; the player in turn draws first, then the buyer takes the discard + penalty card | R-HW-BUY |
| HW-11 | Limit on buys per round? | No limit | `maxBuysPerRound` |
| HW-12 | Buying after laying down? | Allowed | `buyAfterMeld` |
| HW-13 | Buying back your own discard? | Not allowed | R-HW-BUY |
| HW-14 | Discarding the card just taken from the discard pile? | Not allowed (unless it is the only card) | `rediscardTaken` |
| HW-15 | Jokers per set | At most one | `maxJokersPerSet` |
| HW-16 | Jokers per run | No limit beyond "not adjacent" | `maxJokersPerRun` |
| HW-17 | Two identical cards in a set? | Allowed | `duplicatesInSets` |
| HW-18 | Runs round the corner (K-A-2)? | Not allowed; an ace at both ends is | `runWrap` |
| HW-19 | Swapping a joker on the table for the card it stands for? | Not allowed | `jokerSwap` |
| HW-20 | Joker meaning | Fixed when laid; the player chooses if ambiguous | R-HW-JOKER |
| HW-21 | Natural cards per meld | At least 2 | `minNaturalCards` |
| HW-22 | Do jokers on the table score? | No, only cards in hand | R-HW-SCORE |
| HW-23 | Stock runs out | Reshuffle the discard pile except its top; if the stock still can't give a card, the round ends | `stockEmpty` |
| HW-24 | Dealer and starting player | Random first dealer, passes left; left of the dealer starts | R-HW-DEALER (lobby) |
| HW-25 | Discard pile visibility | Only the top card | `discardVisible` |
| HW-26 | One run in rounds 2 and 6, any suit | As written | R-HW-ROUND |
| HW-27 | Ties | Shared place | `tieBreak` |
| HW-28 | Bonus for going out | None | `goOutBonus` |
| HW-29 | Time to decide on a buy (app setting) | 8 seconds, closing early when all have answered | lobby `claimSeconds` (Phase 6) |
| HW-30 | Rounds where nobody can go out (found by simulation, Phase 5) | The stock is rebuilt at most 3 times per round; then the round ends with nobody out. **Proposed 2026-12-23, owner to confirm** | `MAX_REFILLS` (R-HW-STOCK) |
| HW-31 | A buy when the stock can't give the penalty card (found by simulation, Phase 5) | Nobody buys; the card stays on the discard pile. **Proposed 2026-12-23, owner to confirm** | R-HW-BUY |

## House rules

*(spec-sync: compared with the game module's house-rule metadata)*

| Key | Values | Default | OQ |
|---|---|---|---|
| `jokers` | `"players"`, `4`, `5`, `6` | `"players"` | HW-1 |
| `goOutByDiscard` | `true`, `false` | `true` | HW-4 |
| `round6NoDiscard` | `true`, `false` | `true` | HW-5 |
| `contractMeldsMayBeLonger` | `true`, `false` | `true` | HW-6 |
| `extraMeldsAtFirstMeld` | `false`, `true` | `false` | HW-7 |
| `layOffSameTurn` | `true`, `false` | `true` | HW-8 |
| `newMeldsAfterContract` | `false`, `true` | `false` | HW-9 |
| `maxBuysPerRound` | `0`, `1`, `2`, `3` | `0` | HW-11 |
| `buyAfterMeld` | `true`, `false` | `true` | HW-12 |
| `rediscardTaken` | `false`, `true` | `false` | HW-14 |
| `maxJokersPerSet` | `1`, `2` | `1` | HW-15 |
| `maxJokersPerRun` | `0`, `1`, `2` | `0` | HW-16 |
| `duplicatesInSets` | `true`, `false` | `true` | HW-17 |
| `runWrap` | `false`, `true` | `false` | HW-18 |
| `jokerSwap` | `false`, `true` | `false` | HW-19 |
| `minNaturalCards` | `2`, `1` | `2` | HW-21 |
| `stockEmpty` | `"reshuffle"`, `"endRound"` | `"reshuffle"` | HW-23 |
| `discardVisible` | `"top"`, `"all"` | `"top"` | HW-25 |
| `tieBreak` | `"shared"`, `"lastRounds"` | `"shared"` | HW-27 |
| `goOutBonus` | `0`, `5`, `10`, `25` | `0` | HW-28 |

Meanings: `maxBuysPerRound` 0 and `maxJokersPerRun` 0 mean no limit. `round6NoDiscard: false` means in round 6 the melds use all cards but one, which is then discarded to go out. `stockEmpty: "endRound"` ends the round as soon as the stock is empty instead of reshuffling. `tieBreak: "lastRounds"` breaks ties by the fewest points in round 6, then 5, …. `goOutBonus` is subtracted from the score of the player who goes out.
