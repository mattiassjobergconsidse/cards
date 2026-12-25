# Skitgubbe (Vändtia) — rules specification

> The rules of the shedding game the owner calls **Skitgubbe** (2026-12-20), better known as **Vändtia** ("turn ten") or *Spansk Skitgubbe*, **in our own words**, as `packages/games/src/skitgubbe` will implement it. Every rule has an ID (`R-SG-…`) that tests are named after. Where the owner's text was silent or ambiguous, the choice is a **house rule** with a default; those are in `OPEN_QUESTIONS.md` (keys in `code`). The analysis and what outside sources say are in `PLAN.md` §9d.
>
> The owner accepted every proposed default on 2026-12-25 (name: Skitgubbe; after a 2 the turn passes).

## 1. Players and cards

- **R-SG-SETUP-1** 2 to 4 players (3 plays best). One standard 52-card pack, no jokers. Suits never matter.
- **R-SG-SETUP-2** Each player gets 9 cards: **3 face down** on the table in a row, **3 face up** on top of those (one on each), and **3 in hand**. The rest is the face-down **stock**. Its top card is turned **face up** beside it and starts the **pile**.
- **R-SG-SWAP** Before the first turn, each player may swap any of their hand cards with their own face-up table cards (`swapBeforeStart`). The face-down cards stay unseen.
- **R-SG-DEALER** The first dealer is chosen at random (or in the lobby); the deal passes to the left each game. The player to the dealer's left starts (`firstPlay`: "the lowest card starts" is an option).

## 2. Ranks and special cards

- **R-SG-RANK** From low to high: **2 (lowest) 3 4 5 6 7 8 9 J Q K A**. The 10 is special and normally never stays on the pile.
- **R-SG-TEN** A **10** may be played on anything. It **burns** the pile: the pile and the 10 leave the game. The same player then plays again onto the empty space.
- **R-SG-TWO** A **2** may be played on anything. It stays on the pile, and the next player may play anything on it (`twoPlayAgain`: "the same player plays again" is an option).
- **R-SG-FOUR** When the top **four cards** of the pile have the same rank (played by one player at once, or by several players in a row) the pile **burns**, as with a 10, and the player who completed the four plays again.
- **R-SG-START** The first face-up card from the stock is only a starting card: it has no effect even if it is a 10 or a 2 (`firstCardEffects`). A 10 as a starting card ranks between 9 and J.
- **R-SG-SEVEN** *(off by default)* `sevenSpecial`: a 7 is "glass": it may be played on anything, and the next player must beat the card under it (on an empty pile, anything).

## 3. A turn

- **R-SG-PLAY** On your turn you play **one or more cards of the same rank** from one source (R-SG-SOURCES) onto the pile. They must be **equal to or higher than** the top card of the pile (or a 10 or a 2, which go on anything). On an empty pile any card may be played.
- **R-SG-MUST** If you can play, you play (`voluntaryPickUp` lets you take the pile instead, see R-SG-PICKUP).
- **R-SG-DRAW** After playing, draw from the stock until you hold 3 cards in hand. If you already hold 3 or more, don't draw. When the stock is empty, nobody draws.
- **R-SG-AGAIN** After a burn (R-SG-TEN, R-SG-FOUR) the same player must play again if they have any card left (hand, else table cards, R-SG-SOURCES), drawing first as R-SG-DRAW. A player with no card left has finished (R-SG-END) and the next player starts on the empty space.

## 4. When you can't play: chance or the pile

- **R-SG-CHANCE** If you can't play, you may **take a chance** while the stock has cards: turn its top card face up. If it may be played on the pile, it is played (with its effects: a 10 burns, a 2 lowers, it may complete four; then R-SG-AGAIN applies) and otherwise the turn passes. If it can't be played, you take the whole pile **and** that card into your hand.
- **R-SG-PICKUP** Instead of taking a chance you may take the pile into your hand at once. With the stock empty, a player who can't play must take the pile. With `voluntaryPickUp` (on by default) you may also take the pile when you could play.
- **R-SG-AFTERPICKUP** After taking the pile, your turn ends; the next player starts on the empty space.

## 5. Table cards

- **R-SG-SOURCES** You play from your **hand** while you have hand cards. When your hand is empty and the stock is empty, you play from your **face-up** table cards; when those are gone, from your **face-down** ones. Cards from different sources are never played together in one turn (`mixHandAndTable`).
- **R-SG-BLIND** A face-down card is played **blind**: choose one and turn it over. If it may be played, it is played (with its effects). If not, you take the pile and that card into your hand, and continue from your hand later (`downCards`).
- **R-SG-TABLEAGAIN** If you burn the pile while playing from table cards, you play again from your table cards (or finish).

## 6. The end

- **R-SG-END** A player who has no cards left (hand, face-up and face-down) has **finished** and leaves the turn order. The others play on. The **last player still holding cards** is the **skitgubbe**, the loser.
- **R-SG-RANKING** The result is the finishing order: 1st, 2nd, … and the skitgubbe last. Over several games in one room, the lobby keeps a tally of who has been skitgubbe.
- **R-SG-GOOUT** *(off by default)* `goOutRestriction`: you may not finish on a 2 or a 10 (or also an ace). When those are all you have left and you can't take the pile instead (it is empty, or you must play again after a burn or a 2), you may finish on them after all. The same holds once the restriction has made you take the pile one time: from then on it no longer applies to you (otherwise two players can pass the same cards round for ever; SG-23).

## 7. What everyone sees

- **R-SG-VIS** Everyone sees: the pile (every card in it, `pileVisible`), each player's face-up table cards and how many hand and face-down cards they have, the stock's size, how many cards have burned. Only you see your hand. Nobody sees face-down table cards, not even their owner, until they are played.
