# Skitgubbe (Vändtia) — open questions and house rules

> Where the owner's text (2026-12-20) is silent or ambiguous. The analysis, alternatives and what outside sources say (pagat.com, Wikipedia's comparison of Swedish rule sites) are in `PLAN.md` §9d. **Owner's decision (2026-12-25): all proposed defaults accepted; the name is "Skitgubbe"; after a 2 the turn passes (SG-6).** Settled rules go into `RULES_SPEC.md`; rules that stay selectable become house rules, shown in the lobby.

| OQ | Question (short) | Proposed default | Where |
|---|---|---|---|
| SG-0 | Name in the app | "Skitgubbe", with "also called Vändtia" on the rules screen | — |
| SG-1 | The "two parts" in the text | One continuous game (that sentence belongs to classic Skitgubbe, which has a trick phase) | R-SG-DRAW |
| SG-2 | When are table cards played? | Face-up once hand and stock are empty, then face-down blind | R-SG-SOURCES |
| SG-3 | Swap hand ↔ face-up cards before the start? | Yes | `swapBeforeStart` |
| SG-4 | Dealer and starting player | Random first dealer, passes left; left of the dealer starts | R-SG-DEALER |
| SG-5 | Is a first card that is a 10 or a 2 special? | No: it is only a starting card | `firstCardEffects` |
| SG-6 | After a 2: same player again, or does the turn pass? | The turn passes; the next player may play anything on it | `twoPlayAgain` |
| SG-7 | After a burn, must the same player play again? | Yes, if they have any card; with none they have finished | R-SG-AGAIN |
| SG-8 | What may follow a 2, or a starting 10? | Anything on a 2; a starting 10 ranks between 9 and J | R-SG-TWO, R-SG-START |
| SG-9 | Four of a kind: any rank? Play again? | Any rank; always play again | R-SG-FOUR |
| SG-10 | A chance card that is a 10, a 2 or completes four: effects apply? | Yes | R-SG-CHANCE |
| SG-11 | Take the pile when you could play? | Allowed | `voluntaryPickUp` |
| SG-12 | After taking the pile, does the turn pass? | Yes | R-SG-AFTERPICKUP |
| SG-13 | Chance with an empty stock? | Not possible: take the pile | R-SG-PICKUP |
| SG-14 | Hand and table cards together in one play? | Not allowed | `mixHandAndTable` |
| SG-15 | Must you play if you can? | Yes (unless you take the pile, SG-11) | R-SG-MUST |
| SG-16 | Whole pile visible, or top card only? | The whole pile | `pileVisible` |
| SG-17 | Ranking | Finishing order per game; a skitgubbe tally per room | R-SG-RANKING |
| SG-18 | Burn with stock and hand empty: continue from table cards? | Yes | R-SG-TABLEAGAIN |
| SG-19 | 7 as "glass" (some sources)? | Off | `sevenSpecial` |
| SG-20 | No finishing on a 2 or 10 (or ace) (some sources)? | Off | `goOutRestriction` |
| SG-21 | Face-down cards: flip and play blind, or turn up when the card above is played? | Flip and play blind | `downCards` |
| SG-22 | Who starts: left of the dealer on a turned-up stock card, or the lowest card on an empty pile? | Left of the dealer (the owner's text) | `firstPlay` |
| SG-23 | `goOutRestriction` can leave two players unable ever to finish (found by the simulation). Way out? | Once the restriction has made you take the pile, it no longer applies to you. *Added 2026-12-25 after the owner's decisions; awaits the owner.* | R-SG-GOOUT |

## House rules (all selectable in the lobby)

| Key | Values | Default | OQ | Meaning |
|---|---|---|---|---|
| `swapBeforeStart` | `true`, `false` | `true` | SG-3 | Swap hand and face-up cards before the start |
| `firstCardEffects` | `false`, `true` | `false` | SG-5 | A turned-up first card that is a 10 or a 2 takes effect |
| `twoPlayAgain` | `false`, `true` | `false` | SG-6 | After a 2: `false` the next player, `true` the same player |
| `voluntaryPickUp` | `true`, `false` | `true` | SG-11 | You may take the pile even when you could play |
| `mixHandAndTable` | `false`, `true` | `false` | SG-14 | Hand and table cards together in one play |
| `pileVisible` | `"all"`, `"top"` | `"all"` | SG-16 | The whole pile is shown, or the top card only |
| `sevenSpecial` | `false`, `true` | `false` | SG-19 | A 7 is "glass": the next player beats the card under it |
| `goOutRestriction` | `"none"`, `"twoTen"`, `"twoTenAce"` | `"none"` | SG-20 | No finishing on a 2 or 10 (`twoTen`), or also an ace |
| `downCards` | `"flipBlind"`, `"turnUp"` | `"flipBlind"` | SG-21 | Face-down cards are played blind, or turn up when the card above is played |
| `firstPlay` | `"dealerLeft"`, `"lowestCard"` | `"dealerLeft"` | SG-22 | Left of the dealer on a turned-up card, or the lowest card on an empty pile |
