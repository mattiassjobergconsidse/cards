# Plump — rules specification

> The rules of **Plump** (a Swedish member of the *Oh Hell!* family) as the owner gave them (2026-12-21, again 2026-12-26 with the score sheet), **in our own words**, as `packages/games/src/plump` will implement it. Every rule has an ID (`R-PL-…`) that tests are named after. Where the owner's text was silent, the choice is a **house rule** with a default; those are in `OPEN_QUESTIONS.md` (keys in `code`). The analysis and what outside sources say are in `PLAN.md` §9g.
>
> The owner accepted every proposed default on 2026-12-26, with the deal order of their score sheet (10 down to 1, four 1-card deals, back up to 10) and the forehead 1-card deal.

## 1. Players and cards

- **R-PL-SETUP** 2 to 8 players. One 52-card pack, aces high, no trumps (PL-7). A score sheet keeps every bid and score.
- **R-PL-DEALS** The first deal gives **10 cards** each (with more than 5 players, as many as the pack allows: 8 with 6 players, 7 with 7, 6 with 8; PL-2). Each deal after that has **one card fewer**, down to 1; then come **three more 1-card deals** (four in all); then **one card more** each deal, back up to the first size: 22 deals with 10 cards (`sequence`: 10 down to 1 only, or 10 down to 1 and back up with a single 1-card deal, are options).
- **R-PL-DEAL** The dealer deals the cards one at a time from their left. The deal passes one seat to the left after each deal. The cards not dealt stay aside, unseen.

## 2. Bidding

- **R-PL-BID** After the deal, starting with the player to the dealer's left and going round, each player says how many tricks they will take: any number from 0 to the cards in hand. Everyone sees the bids (PL-11). The dealer bids last (`bidding`: everyone at once is an option, R-PL-BIDALL).
- **R-PL-UNEVEN** The bids together may **never equal** the number of tricks in the deal: the last bidder may not say the one number that would make them equal (for example: with 10 cards, 5 + 5 + 0 is not allowed, so the third player can't bid 0).
- **R-PL-BIDALL** With `bidding: simultaneous` everyone chooses a bid unseen and they are shown together. If they add up to the number of tricks, the **dealer** changes their bid to another number (PL-4).

## 3. Tricks

- **R-PL-LEAD** The **highest bidder** leads the first trick, with any card; on a tie, the first of them to the dealer's left (`firstLead`: the player to the dealer's left is an option). The winner of each trick leads the next.
- **R-PL-FOLLOW** Each player in turn adds a card. You must play a card of the **suit that was led** if you have one; otherwise any card. The highest card of the led suit wins the trick.

## 4. The 1-card deals

- **R-PL-ONE** In a deal of one card each, the cards are played in the way chosen in the lobby (`oneCardRound`), the same for all 1-card deals: **forehead** (the default) — you hold your card to your forehead: everyone else sees it, you don't, until it is played (PL-9: everyone sees the others' cards all through the deal); **normal** — you look at your own card as usual; **blind** — nobody sees any card until it is played, and everyone guesses 0 or 1.

## 5. Scoring and the end

- **R-PL-SCORE** A player who took **exactly** the number of tricks they bid scores **10 plus that number** ("a 1 in front"): 15 for 5 tricks, 10 for a bid of 0 (`zeroBidScore`: 5 for a met zero bid is an option). A player who missed gets a **plump**: no points.
- **R-PL-END** After the last deal, the highest total wins; equal totals share their place (PL-10).

## 6. What everyone sees

- **R-PL-VIS** Hands are private (except in the forehead and blind deals, R-PL-ONE). The trick in progress and the last trick taken are public, as are all bids (once everyone has bid, with `simultaneous`), the tricks each player has taken this deal, the totals and the plumps on the score sheet.
