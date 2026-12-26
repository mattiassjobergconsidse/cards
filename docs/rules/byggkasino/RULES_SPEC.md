# Byggkasino — rules specification

> The rules of **Byggkasino** (Swedish "building casino", a fishing game: you capture cards from the table) from the page the owner chose (unoregler.net, *Byggkasino regler*), compared with pagat.com (*Nordic Casino*), **in our own words**, as `packages/games/src/byggkasino` will implement it. Every rule has an ID (`R-BK-…`) that tests are named after. Choices where the source is silent or unclear are in `OPEN_QUESTIONS.md` (house-rule keys in `code`); the analysis is in `PLAN.md` §9j.
>
> The owner answered on 2026-12-26: the high values work from the hand (BK-1), picture cards are 11, 12 and 13 (BK-2), 1 point for the last take (BK-6), 2 points for most spades (BK-8), play to 16 (BK-9); every other proposed default accepted.

## 1. Players and cards

- **R-BK-SETUP** 2 to 4 players. With 4, partners sit opposite and score together (`partners`: everyone for themselves is an option). One 52-card pack.
- **R-BK-DEAL** The dealer gives **4 cards** to each player and lays **4 face up** on the table; the rest is the stock. When everyone has played their four cards, the dealer gives **4 more** to each player, with **no new table cards**, until the stock is used up: 6 rounds of cards with 2 players, 4 with 3, 3 with 4. Play starts with the player to the dealer's left and goes round to the left. The deal passes one seat to the left after each pack.
- **R-BK-VALUE** 2 to 10 count their number; jack **11**, queen **12**, king **13** (`courtValues`: picture cards that can only be paired, never added up or built, is an option). On the table an ace is 1, the 2 of spades 2 and the 10 of diamonds 10; **played from the hand** each may count either that or its high value: ace **14**, 2 of spades (*lilla kasino*) **15**, 10 of diamonds (*stora kasino*) **16**.

## 2. A turn

- **R-BK-TURN** At your turn you play **exactly one card** from your hand and do one of three things: take, build or lay out.
- **R-BK-TAKE** **Take**: with your card's value, take table cards that match it — a single card of the same value, a group of loose cards that add up to it, or a build of that value — and as many such groups at once as you like, each card used once. Your card and everything taken go face down to your pile. Taking is never forced (BK-3).
- **R-BK-BUILD** **Build**: put your card together with one or more loose table cards and say their total (at most 16): that is now a **build** of that value. You must keep **another card** in your hand that can take it — a different card for each value of your builds, since one card takes builds of one value at a time (so one 10 of diamonds can't stand for both a 10 and a 16). You may also add to a build already on the table: your card, alone or with loose cards, adding up to exactly the build's value (a *double build*); the value stays the same (no raising, BK-4). Whoever builds on a build owns it with the others who built it. Anyone may take a build with a card of its value. You may have several builds at once (BK-13).
- **R-BK-LAY** **Lay out**: put your card face up as a new loose table card. You may not lay out while you own a build on the table, and you may never play away the **last card that can take your own build** except to take it (BK-5).

## 3. The end of a pack

- **R-BK-SWEEP** Taking everything on the table in one move is a **sweep** (*tabbe*): 1 point, also with the last card of the pack (BK-7).
- **R-BK-LAST** When all cards are played, whoever took last takes what is left on the table and scores **1 point** for it (*sistan*, `lastPoint`).
- **R-BK-SCORE** After each pack: **most cards** 1 point, **most spades** 2 points (`spadesPoints`; a tie for either scores nothing), each **ace** 1, the **10 of diamonds** 2, the **2 of spades** 1, the last take 1, each sweep 1. Partners pool their piles and both get the partnership's points.
- **R-BK-END** Packs are played until someone has **16 points** or more after a pack (`target`: 21, or a single pack, are options). The highest total wins; if the highest totals are equal, the one with most spades in that pack wins, and if that is equal too, another pack is played (BK-10).

## 4. What everyone sees

- **R-BK-VIS** Hands are private. The table — loose cards and builds with their values and owners — is public, as are the number of cards in each pile, each player's sweeps and the totals. Taken cards stay face down.
