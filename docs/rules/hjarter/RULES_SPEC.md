# Hjärter — rules specification

> The rules of **Hjärter** (Hearts; in Norway *Hjerterfri* or *Spardame*) as the owner gave them (2026-12-21), **in our own words**, as `packages/games/src/hjarter` will implement it. Every rule has an ID (`R-HJ-…`) that tests are named after. Where the owner's text was silent or ambiguous, the choice is a **house rule** with a default; those are in `OPEN_QUESTIONS.md` (keys in `code`). The analysis and what outside sources say are in `PLAN.md` §9f.
>
> The owner accepted every proposed default on 2026-12-26, including their own rule for 3 and 5 players (the players with an extra card play two cards at once in the first trick).

## 1. Players and cards

- **R-HJ-SETUP** 3 to 5 players (4 is the standard game). One 52-card pack. Aces are high, there are no trumps. (6 or more players with two packs is planned later, HJ-10.)
- **R-HJ-DEAL** The cards are dealt one at a time, starting with the player to the dealer's left, until none are left: 13 each with 4 players. With **3 players** the first player gets 18 and the others 17; with **5 players** the first two get 11 and the others 10. Those players have an **extra card** (R-HJ-EXTRA). (`threePlayer` / `fivePlayer`: pagat's way, removing the 2 of diamonds with 3 players, or the 2s of clubs and diamonds with 5, so that everyone gets the same, is an option.) The deal passes one seat to the left after each deal.
- **R-HJ-POINTS** Each **heart** is 1 penalty point and the **queen of spades** 13: 26 in every deal.

## 2. Passing

- **R-HJ-PASS** Before the tricks, every player chooses **3 cards** from their hand and passes them on, all at the same time and unseen by the others; the cards arrive only when everyone has chosen. With 4 players the direction goes in a cycle of four deals: to the **right**, to the **left**, **across**, then **no passing** (`passOrder`: pagat's order left, right, across, hold is an option). With 3 or 5 players: left, right, no passing.

## 3. Tricks

- **R-HJ-LEAD** The holder of the **2 of clubs** (the lowest club in play, when 2s are removed) leads it to the first trick. The winner of each trick leads the next.
- **R-HJ-FOLLOW** Each player in turn adds a card. You must play a card of the **suit that was led** if you have one; otherwise any card. The highest card of the led suit wins the trick and takes all its cards.
- **R-HJ-FIRST** The first trick may not contain a **point card** (a heart or the queen of spades), unless a player has no other choice (HJ-2).
- **R-HJ-EXTRA** In the first trick, a player with an extra card plays **two cards at once** at their turn, both under the normal rules: as many as they can of the led suit, and no point card while they have another choice. The leader with an extra card leads the 2 of clubs and a second card. The first trick then has more cards than players; the highest card of the led suit still wins.
- **R-HJ-BREAK** Hearts may not be **led** until a heart has been played to some trick ("hearts are broken"), unless the leader holds nothing but hearts (`heartsBroken`: "lead hearts any time" is an option). The queen of spades may be led at any time (HJ-3).

## 4. Scoring and the end

- **R-HJ-SCORE** When all cards have been played, each player scores the points in the tricks they took.
- **R-HJ-MOON** A player who took **all 26 points** "shot the moon": they score 0 and every other player 26 (`moon`: the shooter scoring −26 and the others nothing is an option).
- **R-HJ-END** The game ends after the deal in which a player's total reaches **100 or more**. The lowest total wins; equal totals share their place (`tieBreak`: "play more deals until one player is lowest" is an option).

## 5. What everyone sees

- **R-HJ-VIS** Hands are private, and so are the cards being passed (only the receiver sees what they got). The trick in progress is public, as is the last trick taken. Everyone sees each player's card count, the points each player has taken this deal, whether hearts are broken, the passing direction and the totals.
