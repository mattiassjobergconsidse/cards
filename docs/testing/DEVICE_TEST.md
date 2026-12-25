# Device test (Phase 12)

A manual check on real phones, for what the browser tests can't cover: real
Wi-Fi and mobile networks, a phone putting the host's page to sleep, TURN,
installing the app and updates. Adapted from brew's. Run it after a deploy,
then write the results in `docs/PROGRESS.md` (date, phones, pass/fail per
step, notes).

## You need

- **Host:** an Android phone with Chrome (the phone that will "hold" the game).
- **Players:** 3–5 more phones (Hollywood needs 4–6 players): ideally at least
  one more Android and one iPhone. **One player on mobile data** (Wi-Fi off).
- Optional: a TV or laptop for TV mode.
- About 40 minutes (a few steps wait for timeouts).

Before you start, open the site on every phone and reload once, so all run
the latest version.

## 1. Install the app (host and iPhone)

| # | Do | Expected |
|---|----|----------|
| 1.1 | On the Android host, open the start page | An **Installera Kort** button (it may take a few seconds to appear) |
| 1.2 | Tap it and accept | Kort is on the Home Screen with the card icon (ace and king of hearts) |
| 1.3 | Open Kort from the Home Screen | Opens full screen, without the browser's address bar |
| 1.4 | On the iPhone, open the start page in Safari | A hint: *tryck på Dela och välj ”Lägg till på hemskärmen”*; doing so adds Kort with the icon |
| 1.5 | Turn on flight mode on the host, then open Kort from the Home Screen | The start page and *Spelregler* still open (the app works offline; a game needs the network) |
| 1.6 | Turn flight mode off again | — |

## 2. Joining and the connection

| # | Do | Expected |
|---|----|----------|
| 2.1 | Host (installed app): *Skapa spel*, choose Hollywood | The lobby with a QR code |
| 2.2 | A player on the **same Wi-Fi** scans the QR code and joins | Joins within ~15 s |
| 2.3 | The player on **mobile data** joins | Joins (may take a little longer) |
| 2.4 | Everyone else joins; optionally *Lägg till datorspelare* to make 4–6 | The player list on every phone shows everyone |
| 2.5 | On each phone, open **Anslutning** (lobby) | Status connected; the route per peer says *direkt (P2P)* or *via TURN-relä*. Note which. The mobile-data phone is often relayed |
| 2.6 | Optional: *Visa spelet på en TV*, open the TV link on a TV/laptop | The TV shows the QR code and the players, takes no seat |
| 2.7 | Everyone *Jag är redo*, host *Starta spelet* | The game starts on every phone (and the TV) |
| 2.8 | Mid-game, any phone: *Meny* → **Anslutning** | The same diagnostics are in the game menu |

## 3. The host's phone is put away

Do 3.1–3.3 while a **buy question** is open (someone has just tapped *Dra från högen* and the others see *Köp* / *Passa*).

| # | Do | Expected |
|---|----|----------|
| 3.1 | Host: press the **power button** (screen off) for ~10 s, then unlock | Kort is back; the buy question is settled and the game continues; players may briefly see *Tappade anslutningen – försöker igen …* and then carry on |
| 3.2 | Host: switch to another app (e.g. the camera) for ~30 s, then back | As 3.1 |
| 3.3 | While the host is away, a player answers *Köp* or *Passa* | The answer counts once the host is back (no need to tap again) |
| 3.4 | Host: switch away for **2 minutes**, then back | The game continues; players reconnect on their own within ~30 s |
| 3.5 | Host: pull down and **reload** the page (or close and reopen the app) | The game comes back where it was; players reconnect |
| 3.6 | A player starts *Lägg ut kontraktet* (builder open), and the host reloads before the player taps *Lägg ut* | After the host is back, *Lägg ut* works and the meld appears on every phone |

## 4. A network drop

| # | Do | Expected |
|---|----|----------|
| 4.1 | Host: turn Wi-Fi **off for ~10 s**, then on | Players show *Tappade anslutningen* and then reconnect; the game continues |
| 4.2 | A player: turn Wi-Fi off for ~10 s, then on | That player reconnects to the same seat with the same hand; others carry on |
| 4.3 | A player: reload the page mid-round | Back in the same seat with the same hand |
| 4.4 | The mobile-data player walks out of Wi-Fi range for ~30 s (if they were on Wi-Fi) | Reconnects by itself |
| 4.5 | A player locks their phone and puts it away for **3 minutes** | Within ~15 s the host shows them as disconnected; after 2 minutes the host can tap *Låt datorn spela för …*. When they unlock, the computer stops and they carry on |

## 4b. The host's phone is gone (host migration)

| # | Do | Expected |
|---|----|----------|
| 4b.1 | Mid-game, note the first player in the player list who isn't the host or a computer player | That player's phone is the successor (it gets the host's backups) |
| 4b.2 | When it is **another player's turn** (not the host's), host: turn on **flight mode** (or close Kort) and keep it off | Players show *Tappade anslutningen*; after ~20–30 s the successor's phone says *Värden försvann, så den här telefonen håller nu i spelet.* (tap *Okej*) |
| 4b.3 | The others carry on playing | Everyone reconnects to the new host by themselves; the game continues where it was |
| 4b.4 | The old host: flight mode off, open Kort again | It says *En annan telefon tog över som värd …* and carries on as a player in its seat |
| 4b.5 | If the old host stays away: after ~2 minutes the new host sees *Ada har varit borta i över 2 minuter.*; tap *Låt datorn spela för Ada* | Every phone shows *datorn spelar* on that seat, and the computer plays its turns |
| 4b.6 | The old host comes back (opens Kort again) | The computer stops by itself; the seat and hand are theirs again |

## 5. Updates

| # | Do | Expected |
|---|----|----------|
| 5.1 | After a new deploy, leave a game open on a phone | **No** update notice and no reload during the game (nor in the lobby or on the TV) |
| 5.2 | Go back to the start page | *En ny version av Kort finns.* with *Uppdatera*; tapping it reloads into the new version |

## 6. Finish

| # | Do | Expected |
|---|----|----------|
| 6.1 | Play to the end of a round | The round summary on every phone (and the hands turned face up on the TV) |
| 6.2 | Optional: play the whole game | *Spelet är slut* on every phone; the game is under *Tidigare spel* on each phone |
| 6.3 | Note the phones and browser versions used, and which routes were relayed | — |

## Results

Write in `docs/PROGRESS.md`:

```
## YYYY-MM-DD — Device test (Phase 12)
Phones: Pixel 7 (Chrome 1xx, host, installed), iPhone 15 (Safari, mobile data), …
Routes: Pixel↔iPhone relayed, …
1 Install: pass / fail — notes
2 Joining: …
3 Put away: …
4 Network drop: …
4b Host migration: …
5 Updates: …
6 Finish: …
```
