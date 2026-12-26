# 31 — rules specification

> The rules of **31** (*Trettioett*; in English also *Scat* or *Blitz*) as the owner gave them (2026-12-26), **in our own words**, as `packages/games/src/trettioett` will implement it. Every rule has an ID (`R-TT-…`) that tests are named after. Where the owner's text was silent, the choice is a **house rule** with a default; those are in `OPEN_QUESTIONS.md` (keys in `code`). The analysis and what outside sources say are in `PLAN.md` §9i.
>
> The owner answered on 2026-12-26: their own rules text for the turn, the deal and the game's end; **three of a kind is worth 30**; **the knocker risks more** (pagat's way); every other proposed default accepted. The owner's plainer showdown rule ("the lowest lose one each") is a house rule.

## 1. Players and cards

- **R-TT-SETUP** 2 to 8 players (3–7 is the usual game). One 52-card pack, no jokers. Everyone starts with **3 points** ("lives", `lives`).
- **R-TT-DEAL** The dealer gives each player still in the game **3 cards**, one at a time from the dealer's left. The next card is turned face up and starts the **discard pile**; the rest lie face down as the **stock**. The deal passes one seat to the left after each deal; dealing and play start with the nearest player still in to the dealer's left.
- **R-TT-VALUE** Ace = 11, king, queen and jack = 10, the other cards their number. A hand is worth the **total of its cards in one suit**, the suit that gives the most; 31 (an ace and two ten-point cards of one suit) is the best. **Three of a kind** (three cards of one rank) is worth **30** (`threeOfAKind`: no special value, or 30½ so that it beats everything but 31, are options). Aces count only in their own suit (TT-5).

## 2. Turns

- **R-TT-TURN** Play starts with the player to the dealer's left and goes round to the left. At your turn you **take the top card of the stock or of the discard pile**, then put one card from your hand face up on the discard pile, so that you hold 3 cards again. You may not throw away the card you just took from the discard pile.
- **R-TT-KNOCK** Instead of taking a card, a player who thinks their hand is good enough may **knock** (`knockMinimum`: a knock may need a hand worth at least 21). Only one player knocks in a deal. After a knock, each of the other players has **one more turn**; when it is the knocker's turn again, the hands are shown (R-TT-SHOW).
- **R-TT-STOCK** When the last card of the stock has been taken and no one has knocked, each of the other players has one more turn, as after a knock but with no knocker; then the hands are shown (TT-9).

## 3. Ending a deal

- **R-TT-31** A player who holds **31** shows it at once and the deal ends: **every other player loses a point**. This is checked after every turn (also during the last turns after a knock, when the knocker loses one like everyone else, TT-8) and straight after the deal (when two players are dealt 31, neither loses).
- **R-TT-SHOW** At the showdown the player or players with the **lowest hand lose a point each**. A knocker who is lowest **alone** loses **2** (`knockerPenalty`); when the knocker ties for lowest with others, the knocker is **safe** and only the others lose (`knockerTie`). The owner's plain rule — everyone tied for lowest loses one, knocker or not — is these two options set to 1 and "loses".
- **R-TT-BRINK** A player with no points left is **on the brink**: still playing, and out with the next loss (`brink`: out as soon as the points run out is an option). If the losses of one deal would put every player still in the game out, the deal doesn't count and is played again.

## 4. The end

- **R-TT-END** Players who are out take no more part. When only **one player is left**, they win and take the pot: everything the others started with. The others are placed by when they went out (later is better); players who went out in the same deal share a place.

## 5. What everyone sees

- **R-TT-VIS** Hands are private until the showdown or a 31, when all hands are shown. The top card of the discard pile is public; the stock is face down. Everyone sees each player's points, who knocked, whose turn it is and how many turns are left after a knock.
