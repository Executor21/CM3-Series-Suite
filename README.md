# CM3 Series Suite 1.11

One app for **Championship Manager 98/99, 99/00 and 00/01**. Start it and open a tool from its cards:

* **Patcher**: No-CD, game speed, resolution (a list of sizes, with Smooth Scaling and Modern Text), modern substitutes (98/99), coloured attributes, idle sensitivity (and portable / work permit options for 98/99, and **Close The Game With The X Button**) for `cm3.exe`, `cm9900.exe` and `cm0001.exe`. It also fixes the **game folder**: `game.cfg` and the folders stored inside saved games (a game that was copied or renamed cannot save or load shortlists until both name its real folder). The untouched exe is saved first (`<exe>.original.bak`), so every patch can be taken out again.
* **Save Game Editor**: edit the players (ability, reputation, 12 position ratings, all attributes, personality, value), the staff (ability, attributes, personality), the contracts (weekly wage, expiry date, type, squad status, bonuses; **Terminate Contract** for one person or a whole club), the reputation of the clubs and the nations (**EU member**, reputation), in a saved game of any of the three games. **Show Squad In The List** puts a club's people in the left list and **Custom Command** changes many people at once. The attributes are shown as the game shows them (1-20); the editor writes the stored byte that gives the number you typed.
* **Scout**: search every player and member of staff in a saved game (ranges, positions, role ratings, scout rating), a shortlist, and save the list as a scout list (`.pls`) that the game loads (or CSV / TXT). Based on CM Scout 4.3.
* **Tactics Converter**: makes a tactic (`.tct`) saved in Championship Manager 01/02 loadable in 98/99, 99/00 or 00/01.

English by default, Greek can be selected in the View menu (Home, Patcher, Tactics Converter). Dark theme by default, light selectable. Each window has its own theme (Scout light, the others dark by default). Settings are in `%APPDATA%\CM3 Series Suite`.

## What was checked, and what was not

The saved games of the three games have the same container as CM 01/02 and the same record sizes and field offsets for clubs, nations, staff, players and non players. This was checked on a saved game of each game (`test/load.test.js`: every player of the three saves is read, ages and ratings are plausible, an unchanged save is written back byte for byte, an edited save reads back with only the edited fields changed). Contracts are 72 byte records in 98/99 and 76 byte records in 99/00 and 00/01.

Not tested in the games themselves (the author has no Windows): the `.pls` lists (written exactly like the lists the games saved, but not loaded in a game), the game folder fix, Close With The X Button, everything in the Save Game Editor (a saved game written by it was not loaded in the real game yet; keep the original saves), the Patcher on 99/00 colours and idle, and the tactics conversion. The rule that shows 1 for the "wrong kind" of attribute of goalkeepers and outfield players, and the 1-20 formula, are those of CM 01/02 (and of CM3 Utils for 98/99).

Not included: the Competition Editor, the Clear button and attribute highlights and the other CM3-only patches of CM3 Utils; club finances of 00/01 are not understood yet. The Patcher has a **Screen Resolution** patch for all three games (own code, tested by the author's user on Windows; credit for the idea: Scottapotamus, CM3 Utils). A font sharpening option of 1.5 was dropped because it looked worse. **Modern Text** (1.9, own code and an own `cm3text.dll`, idea: Scottapotamus) draws the game's text again with a TrueType font at the real resolution; it was checked in an emulator and with a fake DirectDraw/GDI on Linux but not run in a real game yet.

## Rebuilding

`npm ci`, `npm test` (set `CM3SUITE_SAVES` to a folder with `98-99/98-99.sav`, `99-00/99-00.sav`, `00-01/00-01.sav` and `CMOGP_DIR` to a folder with the three original exes for the full tests), `npm run dist` (x64), `npm run dist32` (x32), `npm run dist:win7` (Windows 7 builds with Electron 22).

## Credits

* CM3 Utils by Scottapotamus (documentation of the CM3 file layouts; no code was copied).
* The patches come from the community exes of Nick+Co and from CM0102Patcher, checked byte for byte.
* CM Scout 2.0 by Michael Nygreen and CM Agent 1.0 by Aidan Chan inspired the Scout.

MIT License. © 2026 Executor21. https://github.com/Executor21/CM3-Series-Suite
