# Vändåtta — open questions and house rules

> Where the owner's text (2026-12-21) is silent or ambiguous. The analysis, alternatives and what outside sources say (pagat.com's Vändåtta page, general Crazy Eights) are in `PLAN.md` §9e. **Owner's decision (2026-12-26): all proposed defaults accepted; *lappen* is a button with the owner's penalty (VA-6); with two players a joker gives the same player another turn (VA-13).** Settled rules go into `RULES_SPEC.md`; rules that stay selectable become house rules, shown in the lobby.

| OQ | Question (short) | Decision | Where |
|---|---|---|---|
| VA-1 | First turned card is an 8 or an ace? | As pagat: an 8 goes back and a new card is turned; an ace stays and every player draws one | `firstCardSpecial` |
| VA-2 | Draw even if you could play? | Yes | `voluntaryDraw` |
| VA-3 | Several cards of one rank at once? | Yes; the first must match, the last sets the suit | `multiPlay` |
| VA-4 | An ace without a follow-up card? | Impossible: the ace and its follow-up are one move | R-VA-ACE |
| VA-5 | What may follow an 8? | An ordinary card of the named suit | R-VA-EIGHT |
| VA-6 | Lappen in the app | A *Lappen!* button pressed with the play; forgotten: no going out on the next turn. Pagat's "draw three" as an option | `lappenPenalty` |
| VA-7 | Lappen with several equal-rank cards left? | Needed only for exactly one card | R-VA-LAPPEN |
| VA-8 | Stock runs out | Reshuffle the discard pile except its top | R-VA-RESHUFFLE |
| VA-9 | Penalty values | Owner's (8 = 25, A = 15, 10–K = 10, others 5); pagat's as an option | `scoring` |
| VA-10 | Game length | Out at 100; "lowest after N deals" as an option | `gameEnd` |
| VA-11 | Exactly 100 | Out (100 or more) | R-VA-END |
| VA-12 | Nobody left under 100 | The lowest total among them wins | R-VA-END |
| VA-13 | Jokers variant details | 1 red + 1 black per pack; not on a joker; no going out on one; 25 points; with 2 players the same player plays again | `jokers` |
| VA-14 | *Varning* variant | Off | `varning` |
| VA-15 | Players and packs | 2–5 with one pack, 6–8 with two | `decks` |
| VA-16 | Dealer rotation, who starts | The deal passes left; left of the dealer starts | R-VA-DEALER |
| VA-17 | How long does "may not go out" last after a forgotten call? | The player's next turn | R-VA-LAPPEN |
| VA-18 | Nobody can play or draw | The deal ends with nobody out; everyone scores their hand | R-VA-STUCK |
| VA-19 | Direction after a deal with jokers | Every deal starts clockwise | R-VA-DEALER |
| VA-20 | Joker after an 8? | Not allowed (only an ordinary card of the named suit) | R-VA-JOKER |

VA-17…VA-20 were settled while writing the spec (2026-12-26), as the closest reading of the owner's text; they can be changed.

Note: pagat's scoring (`scoring: "pagat"`, about 1 point a card) is meant for a fixed number of deals; with "out at 100" a game takes many deals.

## House rules (all selectable in the lobby)

| Key | Values | Default | OQ | Meaning |
|---|---|---|---|---|
| `firstCardSpecial` | `"pagat"`, `"none"` | `"pagat"` | VA-1 | A turned-up 8 goes back and an ace makes everyone draw, or the first card is ordinary |
| `voluntaryDraw` | `true`, `false` | `true` | VA-2 | You may draw even when you could play |
| `multiPlay` | `true`, `false` | `true` | VA-3 | Several cards of one rank in one go |
| `lappenPenalty` | `"noGoOut"`, `"drawThree"` | `"noGoOut"` | VA-6 | A forgotten call: no going out on the next turn, or draw three cards |
| `scoring` | `"owner"`, `"pagat"` | `"owner"` | VA-9 | Penalty values 8 = 25, A = 15, 10–K = 10, others 5; or 8 = 10, A = 5, others 1 |
| `gameEnd` | `"eliminate100"`, `"fiveDeals"`, `"tenDeals"` | `"eliminate100"` | VA-10 | Out at 100, or the lowest total after 5 or 10 deals |
| `jokers` | `false`, `true` | `false` | VA-13 | Jokers reverse the direction of play |
| `varning` | `false`, `true` | `false` | VA-14 | A call is needed at three cards too |
| `decks` | `"auto"`, `"two"` | `"auto"` | VA-15 | One pack for 2–5 players and two for 6–8, or always two |
