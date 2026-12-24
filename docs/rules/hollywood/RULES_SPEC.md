# Hollywood — rules specification

> The rules of the card game Hollywood (Swedish contract rummy) **in our own words**, as implemented by `packages/games/src/hollywood`. Every rule has an ID (`R-HW-…`) that tests are named after. Where the original rules were silent or ambiguous, the choice is a **house rule** with a default; those are listed in `OPEN_QUESTIONS.md` (keys in `code`), and the owner accepted all defaults on 2026-12-21.
> The tables marked *(spec-sync)* are compared with the code by `packages/games/src/hollywood/specSync.test.ts`: change both together.

## 1. Players and cards

- **R-HW-SETUP-1** 4 to 6 players.
- **R-HW-SETUP-2** Two standard 52-card packs shuffled together, plus jokers: as many jokers as players (`jokers`, or a fixed 4, 5 or 6).
- **R-HW-SETUP-3** Before each round the dealer shuffles all cards. Each player gets **10 cards**, dealt one at a time starting with the player to the dealer's left. The rest is the face-down **stock**. Its top card is turned **face up** to start the **discard pile**. Only the top card of the discard pile is visible (`discardVisible`).
- **R-HW-DEALER** The first dealer is chosen at random (or in the lobby). The deal passes to the left each round. The player to the dealer's left starts.

## 2. The six rounds and their contracts

- **R-HW-ROUND** The game has 6 rounds. Each round has a **contract**: the melds a player must lay down before anything else. Memory aid: 6-7-8-9-9-10 cards.

A **set** ("triss") is at least 3 cards of the same rank. A **run** ("stege") is at least the stated number of cards of one suit in sequence.

*(spec-sync)*

| Round | Contract | Parts | Cards |
|---|---|---|---|
| 1 | Two sets | set3 + set3 | 6 |
| 2 | One set and one run of 4 | set3 + run4 | 7 |
| 3 | Two runs of 4, in different suits | run4 + run4 (distinct suits) | 8 |
| 4 | Three sets | set3 + set3 + set3 | 9 |
| 5 | Three runs of 3, each in its own suit | run3 + run3 + run3 (distinct suits) | 9 |
| 6 | Two sets and a run of 4, using the whole hand | set3 + set3 + run4 (whole hand) | 10 |

## 3. A turn

- **R-HW-DRAW** A turn starts with taking one card: either the top card of the discard pile, or the top card of the stock.
- **R-HW-BUY** When the player in turn takes from the stock, each other player may **buy** the face-up discard. A buyer takes the discard **and** the next stock card as a penalty. If several want to buy, the one **nearest after** the player in turn (in turn order) gets it. The player in turn first takes their stock card, then the buyer takes the discard and the penalty card. A buy needs a penalty card: if the stock can't give one (not even after a rebuild, R-HW-STOCK), nobody buys and the card stays on the discard pile. Not allowed to buy: the player who discarded that card; a player who has already bought `maxBuysPerRound` times this round (0 = no limit); a player who has laid down, if `buyAfterMeld` is off. In the app, players have a few seconds to decide; whoever hasn't answered passes.
- **R-HW-MELD** Once per round, when your hand holds the contract, you may lay it down on your turn: exactly one meld per part of the contract (no extra melds: `extraMeldsAtFirstMeld`). The melds may be longer than the minimum (`contractMeldsMayBeLonger`).
- **R-HW-LAYOFF** After you have laid down your contract (from the same turn on: `layOffSameTurn`), you may add cards from your hand to any meld on the table, yours or another player's: a set takes more cards of its rank; a run takes the next card at either end. You may not lay down further melds of your own (`newMeldsAfterContract`).
- **R-HW-DISCARD** A turn ends with discarding one card face up on the discard pile. You may not discard the card you took from the discard pile this turn (`rediscardTaken`), unless it is your only card.
- **R-HW-JOKER** A joker stands for any card. A set may hold at most one joker (`maxJokersPerSet`); two jokers may never lie next to each other in a run (and `maxJokersPerRun` may limit jokers per run). Every meld holds at least two natural cards (`minNaturalCards`). When a joker is laid, its meaning is fixed (e.g. "5♥"); if it could mean two things, the player chooses. A joker on the table can't be taken back (`jokerSwap` allows swapping it for the natural card it stands for, after you have laid down).
- **R-HW-ACE** In a run the ace is either below the 2 (A-2-3) or above the king (Q-K-A); a run can't go round the corner (K-A-2) (`runWrap`). A run may hold an ace at both ends (A-2-…-K-A).
- **R-HW-DUPES** With two packs, a set may hold two identical cards (7♥ 7♥ 7♠) (`duplicatesInSets`).

## 4. Going out and scoring

- **R-HW-OUT** The round ends as soon as a player has no cards left, whether by laying down, laying off or discarding the last card (`goOutByDiscard`). That player scores 0 (minus `goOutBonus`, default 0).
- **R-HW-R6** In round 6 the contract must use **every card in the hand**: you draw, then lay down your whole hand in the contract's melds (sets and runs may be longer) and go out at once, without discarding (`round6NoDiscard`). Until then nobody can lay anything down in round 6.
- **R-HW-SCORE** Everyone else scores penalty points for the cards still in their hand (cards on the table don't count):

*(spec-sync)*

| Card | Points |
|---|---|
| Ace | 15 |
| 2–9 | 5 |
| 10, J, Q, K | 10 |
| Joker | 25 |

- **R-HW-STOCK** When the stock runs out, the discard pile except its top card is shuffled into a new stock, at most **3 times per round** (HW-30). If the stock can't give a card when a turn starts (the pile is too small, the 3 rebuilds are used up, or `stockEmpty` says to stop as soon as it is empty), the round ends without anyone going out and everyone scores their hand. Taking the discard doesn't keep the round going: otherwise one card could go round the table forever. The limit on rebuilds matters with house rules under which nobody may be able to go out (no going out by discarding and no new melds: every remaining card can be one that fits nowhere).
- **R-HW-END** After round 6 the player with the **lowest total** wins. Equal totals share a place (`tieBreak` may instead compare round 6, then round 5, …).

## 5. Examples

1. **Joker in a set (R-HW-JOKER).** 7♥ 7♠ joker is a set. 7♥ 7♠ joker joker is not: never two jokers in a set. Laying off a second joker on 7♥ 7♠ 7♦ joker is not allowed either.
2. **Jokers in a run (R-HW-JOKER).** 5♥ joker 7♥ joker is a run (the jokers stand for 6♥ and 8♥). 5♥ joker joker 8♥ is not: the jokers are next to each other. Joker 7♥ joker has only one natural card and is not a meld.
3. **Ace low and high (R-HW-ACE).** A♣ 2♣ 3♣ 4♣ and J♣ Q♣ K♣ A♣ are runs of 4. K♣ A♣ 2♣ 3♣ is not.
4. **A contested buy (R-HW-BUY).** Seats in order: Anna, Bo, Cia, Dan. Bo is in turn and draws from the stock. Anna and Dan both want the discard. Dan is nearer after Bo (Bo → Cia → Dan → Anna), so Dan takes the discard plus the next stock card; Bo has already taken the stock card before them. Cia, who discarded the card, can't buy it.
5. **Round 6 (R-HW-R6).** Anna holds 8♥ 8♠ 8♦ K♥ K♠ joker 4♦ 5♦ 6♦ 7♦ and draws 8♣. She lays down 8♥ 8♠ 8♦ 8♣ · K♥ K♠ joker · 4♦ 5♦ 6♦ 7♦: all 11 cards, so she goes out without discarding.
6. **Scoring (R-HW-SCORE).** When Anna goes out, Bo holds A♠ 5♥ K♦ joker: 15 + 5 + 10 + 25 = 55 penalty points.
