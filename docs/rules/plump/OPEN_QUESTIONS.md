# Plump — open questions and house rules

> Where the owner's text (2026-12-21, with the score sheet again on 2026-12-26) is silent or ambiguous. The analysis, alternatives and what outside sources say (SPF Seniorerna's Plump rules, the *Oh Hell!* family) are in `PLAN.md` §9g. **Owner's decision (2026-12-26): all proposed defaults accepted, with the deal order of the owner's score sheet and the forehead 1-card deal; all 1-card deals use the lobby's variant.** Settled rules go into `RULES_SPEC.md`; rules that stay selectable become house rules, shown in the lobby.

| OQ | Question (short) | Decision | Where |
|---|---|---|---|
| PL-1 | The deals | The owner's score sheet: 10 down to 1, four 1-card deals, back up to 10; "down only" and SPF's "down and up" as options | `sequence` |
| PL-2 | More players than 10 cards each allows | Start at the most the pack allows (⌊52 / players⌋) | R-PL-DEALS |
| PL-3 | Bid order and dealer | Left of the dealer first, the dealer last, the deal passes left; everyone at once as an option | `bidding` |
| PL-4 | Everyone at once: who changes a bid when the total is even | The dealer | R-PL-BIDALL |
| PL-5 | Who leads the first trick | The highest bidder (ties: the first to the dealer's left); left of the dealer as an option | `firstLead` |
| PL-6 | A met zero bid | 10 (the owner's "a 1 in front of 0"); 5 as an option | `zeroBidScore` |
| PL-7 | Trumps | None | R-PL-SETUP |
| PL-8 | The 1-card deal | Forehead; normal and blind as options | `oneCardRound` |
| PL-9 | The forehead deal: when do you see the others' cards | All through the deal | R-PL-ONE |
| PL-10 | Equal top totals | Shared win | R-PL-END |
| PL-11 | Bids and plumps on show | Yes | R-PL-VIS |
| PL-12 | Several 1-card deals in a row: which way | All the same, the lobby's choice (owner, 2026-12-26) | R-PL-ONE |

## House rules (all selectable in the lobby)

| Key | Values | Default | OQ | Meaning |
|---|---|---|---|---|
| `sequence` | `"sheet"`, `"down"`, `"downUp"` | `"sheet"` | PL-1 | The deals: the score sheet's 10 → 1, 1, 1, 1 → 10; 10 → 1 only; or 10 → 1 → 10 |
| `bidding` | `"inTurn"`, `"simultaneous"` | `"inTurn"` | PL-3 | Bids in turn with the dealer last, or everyone at once |
| `firstLead` | `"highestBid"`, `"leftOfDealer"` | `"highestBid"` | PL-5 | Who leads the first trick |
| `zeroBidScore` | `10`, `5` | `10` | PL-6 | Points for a met bid of 0 |
| `oneCardRound` | `"forehead"`, `"normal"`, `"blind"` | `"forehead"` | PL-8 | How the 1-card deals are played |
