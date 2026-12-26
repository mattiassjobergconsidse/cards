/**
 * The rules in brief (PLAN.md Phase 11; ported from brew), in our own words
 * from docs/rules/<game>/RULES_SPEC.md — never a published rulebook's text.
 * Each section is a title and a few short points. The contract table and the
 * card points are built from the game's data (`Help.tsx`), so they can't drift
 * from the code; these texts describe the standard rules, and the in-game
 * help lists the house rules a room has changed.
 */
import type { Language } from "../i18n";

export interface RuleSection {
  /** Stable ID (for links and tests). */
  readonly id: string;
  readonly title: string;
  readonly points: readonly string[];
}

const HOLLYWOOD_SV: readonly RuleSection[] = [
  {
    id: "goal",
    title: "Målet",
    points: [
      "Sex omgångar, var och en med ett kontrakt: de kombinationer du måste lägga ut innan du får göra något annat på bordet.",
      "Kort som är kvar på handen när omgången tar slut ger straffpoäng. Lägst summa efter sex omgångar vinner.",
    ],
  },
  {
    id: "cards",
    title: "Kort och giv",
    points: [
      "4–6 spelare. Två kortlekar blandas ihop med lika många jokrar som spelare.",
      "Alla får tio kort. Resten blir draghögen, och dess översta kort vänds upp och börjar slänghögen.",
      "Given går vidare åt vänster varje omgång, och spelaren till vänster om given börjar.",
    ],
  },
  {
    id: "melds",
    title: "Kombinationer",
    points: [
      "En triss är minst tre kort av samma valör. Med två lekar får samma kort finnas två gånger i en triss.",
      "En stege är kort i följd i samma färg, minst så många som kontraktet säger. Esset får ligga under tvåan eller över kungen, men stegen går inte runt hörnet (K-E-2).",
    ],
  },
  {
    id: "turn",
    title: "Din tur",
    points: [
      "Ta ett kort: det översta i slänghögen eller det översta i draghögen.",
      "Lägg ut kontraktet om du har det, och lägg sedan till kort på kombinationer som redan ligger på bordet.",
      "Avsluta med att slänga ett kort. Kortet du just tog från slänghögen får du inte slänga direkt igen, om det inte är ditt enda kort.",
    ],
  },
  {
    id: "buy",
    title: "Köpa",
    points: [
      "När någon drar från draghögen får de andra köpa det uppvända kortet i slänghögen. Köparen får då också nästa kort i draghögen, som straff.",
      "Vill flera köpa går kortet till den som sitter närmast efter spelaren som drog.",
      "Den som slängde kortet får inte köpa tillbaka det. Kan draghögen inte ge något straffkort blir det inget köp.",
      "I appen har ni några sekunder på er att svara. Den som inte svarar passar.",
    ],
  },
  {
    id: "layDown",
    title: "Lägga ut och lägga till",
    points: [
      "Kontraktet läggs ut en gång per omgång, på din tur: en kombination för varje del, och de får vara längre än minimum.",
      "När du har lagt ut får du lägga till kort på alla kombinationer på bordet, dina och andras. Nya egna kombinationer får du inte lägga.",
    ],
  },
  {
    id: "jokers",
    title: "Jokrar",
    points: [
      "En joker kan stå för vilket kort som helst. Den som lägger den bestämmer vad den betyder, och sedan gäller det.",
      "Högst en joker i en triss, aldrig två jokrar bredvid varandra i en stege, och minst två riktiga kort i varje kombination.",
      "En joker som ligger på bordet kan inte tas tillbaka.",
    ],
  },
  {
    id: "out",
    title: "Gå ut",
    points: [
      "Omgången tar slut så fort någon blir av med sitt sista kort, genom att lägga ut, lägga till eller slänga. Den spelaren får 0 poäng.",
      "I sista omgången måste hela handen läggas ut i kontraktet på en gång: du drar, lägger ut allt och går ut utan att slänga.",
      "Tar draghögen slut blandas slänghögen (utom översta kortet) till en ny, högst tre gånger per omgång. Går det inte längre tar omgången slut utan att någon gått ut.",
    ],
  },
  {
    id: "score",
    title: "Poäng",
    points: [
      "Alla andra räknar korten på handen som straffpoäng enligt tabellen. Kort på bordet räknas inte.",
      "Efter sex omgångar vinner den som har lägst summa. Lika summa delar placering.",
    ],
  },
];

const HOLLYWOOD_EN: readonly RuleSection[] = [
  {
    id: "goal",
    title: "The goal",
    points: [
      "Six rounds, each with a contract: the melds you must lay down before you may do anything else on the table.",
      "Cards left in your hand when a round ends are penalty points. The lowest total after six rounds wins.",
    ],
  },
  {
    id: "cards",
    title: "Cards and deal",
    points: [
      "4–6 players. Two packs are shuffled together with as many jokers as there are players.",
      "Everyone gets ten cards. The rest is the stock, and its top card is turned up to start the discard pile.",
      "The deal moves to the left each round, and the player to the dealer's left starts.",
    ],
  },
  {
    id: "melds",
    title: "Melds",
    points: [
      "A set is at least three cards of the same rank. With two packs, the same card may appear twice in a set.",
      "A run is cards in sequence in one suit, at least as many as the contract says. The ace may sit below the 2 or above the king, but a run doesn't turn the corner (K-A-2).",
    ],
  },
  {
    id: "turn",
    title: "Your turn",
    points: [
      "Take one card: the top of the discard pile or the top of the stock.",
      "Lay down your contract if you hold it, then add cards to melds already on the table.",
      "End by discarding one card. You may not throw away the card you just took from the discard pile, unless it is your only card.",
    ],
  },
  {
    id: "buy",
    title: "Buying",
    points: [
      "When someone draws from the stock, the others may buy the face-up discard. The buyer also gets the next stock card, as a penalty.",
      "If several want it, it goes to the one sitting nearest after the player who drew.",
      "Whoever discarded the card can't buy it back. If the stock can't give a penalty card, there is no buy.",
      "In the app you have a few seconds to answer. Anyone who doesn't answer passes.",
    ],
  },
  {
    id: "layDown",
    title: "Laying down and adding",
    points: [
      "The contract is laid down once per round, on your turn: one meld for each part, and they may be longer than the minimum.",
      "Once you have laid down, you may add cards to every meld on the table, yours and other players'. You may not lay down new melds of your own.",
    ],
  },
  {
    id: "jokers",
    title: "Jokers",
    points: [
      "A joker can stand for any card. Whoever lays it decides what it means, and that holds from then on.",
      "At most one joker in a set, never two jokers next to each other in a run, and at least two real cards in every meld.",
      "A joker on the table can't be taken back.",
    ],
  },
  {
    id: "out",
    title: "Going out",
    points: [
      "The round ends as soon as someone plays their last card, by laying down, adding or discarding. That player scores 0.",
      "In the last round the whole hand must go down in the contract at once: you draw, lay down everything and go out without discarding.",
      "If the stock runs out, the discard pile (but its top card) is shuffled into a new one, at most three times per round. When that isn't possible, the round ends with nobody out.",
    ],
  },
  {
    id: "score",
    title: "Scoring",
    points: [
      "Everyone else counts the cards in their hand as penalty points from the table. Cards on the table don't count.",
      "After six rounds the lowest total wins. Equal totals share a place.",
    ],
  },
];

const SKITGUBBE_SV: readonly RuleSection[] = [
  {
    id: "goal",
    title: "Målet",
    points: [
      "Kallas också Vändtia. Bli av med alla dina kort: först handen, sedan de uppvända korten på bordet och sist de dolda.",
      "Den som blir av med allt först vinner. Den som sitter kvar sist med kort är skitgubbe.",
    ],
  },
  {
    id: "cards",
    title: "Kort och giv",
    points: [
      "2–4 spelare och en vanlig kortlek utan jokrar. Färgerna spelar ingen roll.",
      "Alla får tre dolda kort i en rad på bordet, tre uppvända ovanpå dem och tre på handen. Resten blir draghögen, och dess översta kort vänds upp och börjar högen.",
      "Innan första draget får du byta kort mellan handen och dina uppvända kort.",
    ],
  },
  {
    id: "play",
    title: "Din tur",
    points: [
      "Lägg ett eller flera kort av samma valör på högen. De ska vara lika höga som det översta kortet eller högre. Ordningen är 2 3 4 5 6 7 8 9 knekt dam kung ess.",
      "Så länge draghögen räcker drar du upp till tre kort på handen igen efter ditt drag.",
      "Kan du inte lägga något får du chansa: vänd draghögens översta kort och lägg det om det passar. Annars tar du upp hela högen, och turen går vidare.",
    ],
  },
  {
    id: "special",
    title: "Tior, tvåor och fyra lika",
    points: [
      "En tia går på vad som helst och bränner högen: högen läggs bort, och du spelar igen.",
      "En tvåa går på vad som helst, och efter den får nästa spelare lägga vilket kort som helst.",
      "Ligger fyra kort av samma valör överst i högen, även från olika spelare, bränns den, och den som lade det fjärde spelar igen.",
    ],
  },
  {
    id: "table",
    title: "Bordskorten",
    points: [
      "När handen är tom och draghögen slut spelar du från dina uppvända kort, och när de är slut från de dolda.",
      "Ett dolt kort vänder du utan att veta vad det är. Passar det ligger det kvar, annars tar du upp högen och kortet.",
    ],
  },
  {
    id: "end",
    title: "Slutet",
    points: [
      "Den som har blivit av med alla sina kort är klar, och de andra spelar vidare utan den.",
      "När bara en spelare har kort kvar är spelet slut, och den spelaren är skitgubbe.",
    ],
  },
];

const SKITGUBBE_EN: readonly RuleSection[] = [
  {
    id: "goal",
    title: "The goal",
    points: [
      "Also called Vändtia. Get rid of all your cards: first your hand, then your face-up table cards and finally the hidden ones.",
      "Whoever is out first wins. Whoever is left last holding cards is the skitgubbe.",
    ],
  },
  {
    id: "cards",
    title: "Cards and deal",
    points: [
      "2–4 players and a standard pack without jokers. Suits don't matter.",
      "Everyone gets three hidden cards in a row on the table, three face up on top of them and three in hand. The rest is the stock; its top card is turned up and starts the pile.",
      "Before the first turn you may swap cards between your hand and your face-up cards.",
    ],
  },
  {
    id: "play",
    title: "Your turn",
    points: [
      "Play one or more cards of one rank onto the pile, as high as the top card or higher. From low to high: 2 3 4 5 6 7 8 9 jack queen king ace.",
      "While the stock lasts you draw back up to three cards in hand after your turn.",
      "If nothing fits you may take a chance: turn the top of the stock and play it if it fits. Otherwise you take the whole pile, and the turn passes.",
    ],
  },
  {
    id: "special",
    title: "Tens, twos and four of a kind",
    points: [
      "A ten goes on anything and burns the pile: it leaves the game, and you play again.",
      "A two goes on anything, and after it the next player may play any card.",
      "Four cards of one rank on top of the pile, even from different players, burn it, and whoever played the fourth plays again.",
    ],
  },
  {
    id: "table",
    title: "Table cards",
    points: [
      "With your hand empty and the stock gone you play from your face-up cards, and when those are gone from the hidden ones.",
      "You turn a hidden card without knowing what it is. If it fits it stays; if not you take the pile and that card.",
    ],
  },
  {
    id: "end",
    title: "The end",
    points: [
      "Whoever has got rid of all their cards is out, and the others play on without them.",
      "When only one player still has cards the game is over, and that player is the skitgubbe.",
    ],
  },
];

const VANDATTA_SV: readonly RuleSection[] = [
  {
    id: "goal",
    title: "Målet",
    points: [
      "Bli av med alla kort på handen först. De andra får straffpoäng för korten de har kvar.",
      "Den som kommer upp i 100 poäng är ute ur spelet. Den som sist är kvar under 100 vinner.",
    ],
  },
  {
    id: "cards",
    title: "Kort och giv",
    points: [
      "2–8 spelare. En kortlek för upp till fem spelare, två för fler.",
      "Alla får sju kort. Resten blir draghögen, och dess översta kort vänds upp och börjar slänghögen.",
    ],
  },
  {
    id: "play",
    title: "Din tur",
    points: [
      "Lägg ett kort i samma färg eller av samma valör som det översta kortet. Flera kort av samma valör går att lägga på en gång; det sista bestämmer färgen.",
      "Passar inget får du dra upp till tre kort, ett i taget. Passar fortfarande inget efter tre, passar du.",
    ],
  },
  {
    id: "special",
    title: "Åttor och ess",
    points: [
      "En åtta går på vad som helst, och du bestämmer vilken färg som gäller. Nästa spelare ska lägga ett vanligt kort i den färgen.",
      "När du lägger ett ess drar alla andra ett kort, och du lägger genast ett kort till i essets färg.",
      "Åtta på åtta, ess på åtta, åtta på ess och ess på ess går inte.",
    ],
  },
  {
    id: "lappen",
    title: "Lappen",
    points: [
      "När du lägger så att du får ett kort kvar ska du säga lappen: tryck på Lappen! innan du lägger. Glömmer du det får du inte gå ut på din nästa tur.",
      "Du får inte gå ut på en åtta eller ett ess.",
    ],
  },
  {
    id: "score",
    title: "Poäng",
    points: [
      "När någon går ut kostar korten på handen: åtta 25, ess 15, tior och klädda kort 10, övriga 5.",
      "Husregler ändrar en del av detta; i spelets meny ser du vilka som gäller.",
    ],
  },
];

const VANDATTA_EN: readonly RuleSection[] = [
  {
    id: "goal",
    title: "The goal",
    points: [
      "Be the first to get rid of every card in your hand. The others score penalty points for what they still hold.",
      "Whoever reaches 100 points is out of the game. The last player left under 100 wins.",
    ],
  },
  {
    id: "cards",
    title: "Cards and deal",
    points: [
      "2–8 players. One pack for up to five players, two for more.",
      "Everyone gets seven cards. The rest is the stock; its top card is turned up and starts the discard pile.",
    ],
  },
  {
    id: "play",
    title: "Your turn",
    points: [
      "Play a card of the same suit or the same rank as the top card. Several cards of one rank may go together; the last one sets the suit.",
      "If nothing fits you may draw up to three cards, one at a time. If still nothing fits after three, you pass.",
    ],
  },
  {
    id: "special",
    title: "Eights and aces",
    points: [
      "An eight goes on anything, and you choose the suit to follow. The next player must play an ordinary card of that suit.",
      "When you play an ace everyone else draws a card, and you at once play one more card of the ace's suit.",
      "Eight on eight, ace on eight, eight on ace and ace on ace are not allowed.",
    ],
  },
  {
    id: "lappen",
    title: "Lappen",
    points: [
      "When a play leaves you with one card, say lappen: press Lappen! before you play. If you forget, you may not go out on your next turn.",
      "You may not go out on an eight or an ace.",
    ],
  },
  {
    id: "score",
    title: "Points",
    points: [
      "When someone goes out, cards in hand cost: eight 25, ace 15, tens and court cards 10, others 5.",
      "House rules change some of this; the game menu shows which apply.",
    ],
  },
];

const REFS: Readonly<Record<string, Readonly<Record<Language, readonly RuleSection[]>>>> = {
  hollywood: { sv: HOLLYWOOD_SV, en: HOLLYWOOD_EN },
  skitgubbe: { sv: SKITGUBBE_SV, en: SKITGUBBE_EN },
  vandatta: { sv: VANDATTA_SV, en: VANDATTA_EN },
};

/** The rules in brief for `game` in `lang`; empty for a game without one yet. */
export function quickRef(game: string, lang: Language): readonly RuleSection[] {
  return REFS[game]?.[lang] ?? [];
}

/** Games that have a quick reference. */
export const GAMES_WITH_RULES: readonly string[] = Object.keys(REFS);
