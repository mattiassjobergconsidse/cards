# Vändåtta — rules specification

> The rules of **Vändåtta** ("turn eight", the Swedish Crazy Eights) as the owner gave them (2026-12-21), **in our own words**, as `packages/games/src/vandatta` will implement it. Every rule has an ID (`R-VA-…`) that tests are named after. Where the owner's text was silent or ambiguous, the choice is a **house rule** with a default; those are in `OPEN_QUESTIONS.md` (keys in `code`). The analysis and what outside sources say are in `PLAN.md` §9e.
>
> The owner accepted every proposed default on 2026-12-26; *lappen* is a button the player presses (forgetting it means you may not go out on your next turn); with two players a joker gives the same player another turn.

## 1. Players and cards

- **R-VA-SETUP-1** 2 to 8 players (3 or more play best). One standard 52-card pack for 2–5 players, two packs for 6–8 (`decks`: always two packs is an option). No jokers unless `jokers` is on (R-VA-JOKER).
- **R-VA-SETUP-2** Each player gets **7 cards**. The rest is the face-down **stock**. Its top card is turned **face up** and starts the **discard pile**; the top card of the discard pile sets the **suit** and **rank** to follow.
- **R-VA-FIRST** A first card that is an **8** (or a joker) goes back into the stock, which is shuffled, and a new card is turned. A first card that is an **ace** stays, and every player draws one card from the stock (`firstCardSpecial`: "no special first card" is an option; a joker always goes back).
- **R-VA-DEALER** The first dealer is chosen at random (or in the lobby); the deal passes one seat to the left after each deal. The first player still in the game to the dealer's left starts, and play goes clockwise.

## 2. A turn

- **R-VA-PLAY** Play a card that has the **same suit** as the suit to follow, or the **same rank** as the top card. A same-rank card changes the suit to its own.
- **R-VA-MULTI** You may play **several cards of the same rank** in one go, as long as the first one may be played. The last card you put down sets the suit (`multiPlay`: one card at a time is an option). Eights, aces and jokers are always played one at a time (R-VA-BLOCK).
- **R-VA-DRAW** Instead of playing you may draw from the stock, one card at a time, **at most 3 cards** per turn (`voluntaryDraw`: "draw only when you can't play" is an option). As soon as you hold a card that may be played you may play it. After three draws — or when there is nothing left to draw — you may pass, and the turn goes to the next player.
- **R-VA-RESHUFFLE** When the stock is empty, the discard pile except its top card is shuffled to make a new stock. When both are empty, nothing can be drawn.
- **R-VA-STUCK** If every player in the game passes in a row while nothing can be drawn, the deal ends with nobody out, and everyone scores the cards in their hand.

## 3. Special cards

- **R-VA-EIGHT** An **8** is wild: it may be played on anything (but see R-VA-BLOCK), and its player **names the suit** to follow. After an 8 the next player must play an **ordinary card** (not an 8, an ace or a joker) of the named suit, or draw.
- **R-VA-ACE** An **ace** must match the suit to follow. When it is played, **every other player draws one card**, and the player of the ace at once plays **one more card of the ace's suit** — an ordinary card, or several of one rank with `multiPlay`. The ace and its follow-up are one move: an ace may only be played by someone who also holds a follow-up for it.
- **R-VA-BLOCK** Never allowed: an 8 on an 8, an ace on an 8, an 8 on an ace, an ace on an ace. (So an ace is on top only as a first card; it is otherwise always covered by its follow-up.)
- **R-VA-JOKER** *(off by default)* `jokers`: the packs come with their jokers (one red and one black per pack). A **red joker** may be played when the suit to follow is red (hearts or diamonds), a **black joker** when it is black. It **reverses the direction of play**; the suit to follow stays as it was, and the next player must match that suit (no rank to match). A joker may not be played on a joker or after an 8. With **two players** a joker gives its player another turn instead.

## 4. Going out

- **R-VA-GOOUT** You go out by playing your last card(s). You may **not** go out on an 8, an ace or a joker: a play that would empty your hand must consist of ordinary cards only. (So you can't keep an ace and a card of its suit to go out on both.)
- **R-VA-LAPPEN** When a play leaves you with **exactly one card**, you must say **"lappen"** as you play it. In the app, *Lappen!* is pressed before the play. If you forget, you may **not go out on your next turn** (`lappenPenalty`: "draw three cards at once" is an option). Several equal-rank cards left need no call.
- **R-VA-VARNING** *(off by default)* `varning`: a play that leaves you with **three cards** needs a call too, *"varning"*, with the same penalty when forgotten.

## 5. Scoring and the end

- **R-VA-SCORE** When someone goes out the deal ends. Everyone else scores **penalty points** for the cards left in their hand: **8 = 25, ace = 15, 10 and court cards = 10, every other card = 5**, joker = 25 (`scoring`: pagat's values 8 = 10, ace = 5, joker = 10, every other card = 1 are an option). The player who went out scores nothing.
- **R-VA-END** A player whose total reaches **100 or more** is out of the game. The game ends when at most one player is left under 100; that player wins. If the last players all reach 100 in the same deal, the lowest total among them wins (`gameEnd`: "lowest total after 5 deals" or "after 10 deals" are options).
- **R-VA-RANKING** The winner first; then the other players by how long they lasted (out later is better), and among players out in the same deal by lower total. With a fixed number of deals: by lower total, ties shared.

## 6. What everyone sees

- **R-VA-VIS** Hands are private. The discard pile is public (its top card matters; the rest is shown as a count), the stock is face down with its size shown. Everyone sees each player's card count, the suit to follow (also after an 8), who said "lappen", the direction of play, the totals and who is out of the game.
