# Changelog

## 2.7
- **Fix, Convert Tactics:** tactics saved by Championship Manager 98/99 itself were refused as not valid. Its files are 4 bytes shorter (they have no end marker); now they are converted for 99/00, 00/01 and 01/02 like the others.

## 2.6
- **Every list opens whole, with a scroll bar.** Save Editor: the list shows everybody it found (it stopped at 600). It still starts empty, until you choose a country or a club or type a name.
- Patcher, Scan For Changes: the message shows all the changed places (it stopped at 25).
- Built on cm0102-core 1.6.

## 2.5
- **Scout, Show Negative PA:** two boxes, -2 and -1, choose the players with a random potential ability in Player Search; tick one or both. They are there only when a database is open: in a saved game the game has already given every player his number. The Potential Ability boxes go from 0 to 200 again.
  - Ticked with the range at 0 - 200: only these players. Ticked with another range (e.g. 150 - 200): the players of the range and these. Nothing ticked: a changed range leaves them out.
- **Scout, Clear** (was Reset) in Player Search removes all the filters at once, for good: they do not come back after Cancel.
- Built on cm0102-core 1.5.

## 2.4
- **Scout, fix:** Player Search found no player with a random potential ability (-1 or -2) when a database was open. The Potential Ability boxes now go from -2 to 200.
- **Scout, fix:** dates in January and February of leap years were shown one day early; the nations and the division of the search are found again by name in another file; Cancel in the search window forgets what was typed.
- **Save Game Editor, fix:** after a new current ability every attribute you did not touch stays as shown, also in the game (before, the game showed other numbers).
- **Fix (99/00, 00/01):** contracts are read also when the save holds squad status offers before them.
- **Patcher, fix:** the saved list of exe changes holds every byte, so it can be used as a patch file (long ranges were cut after 24 bytes).
- About shows the real version. Built on cm0102-core 1.4.

## 2.3
- No change for users: built on cm0102-core 1.3 (shared library; the code this app uses from it is unchanged). Checked: every cell of every column and every saved byte are the same as in 2.2.

## 2.2 (2026-12-24)
- **Shared library.** The Scout code that this suite and CM Scout carried twice now comes from cm0102-core 1.1 (`lib/cm0102-core`). No change for you: the same columns, ratings and files as 2.1 (checked on the three saves of 98/99, 99/00 and 00/01, every cell identical).

## 2.1 (2026-12-23)
- **Fix:** a player with a random potential ability (-1 or -2) was shown as 65535 or 65534 in Scout and the Save Game Editor. It is now shown as -1 or -2, and a save you do not change there is written back unchanged.

## 2.0 (2026-12-22)
- **Patcher: Scaling Filter** replaces the Smooth Scaling box: Bilinear, Bicubic, Lanczos, Bilinear + Sharpen, Scale2x Edge Smoothing and Sharp Bilinear (integer pixels), or the plain stretch. Each name says for which resolution it is recommended. Own code in `cm3smooth.dll`.
- **Patcher: Screen Resolution** list is now 720 x 480, 800 x 600 (default), 1024 x 576, 1024 x 600, 1024 x 768, 1280 x 720, 1280 x 800 (recommended), 1280 x 960, 1280 x 1024, 1366 x 768, 1400 x 900, 1680 x 1050 and 1920 x 1080.
- **Patcher: Remove The Foreign Player Limit works now** (all three games, any build where the function is found). Before, only the default limit of 3 was changed (a byte taken from Nick+Co's cm3 exe), which did nothing for competitions that carry their own rule from the database. Now the function that turns a competition's rule bytes into the rule record (foreign / non-EU limit in the match squad) returns "no rule" at once (`pop ecx; pop esi; add esp,0x2c; ret 8` after the record is cleared), so the squad check, team selection and the competition screen never see a limit. Found by code pattern in 98/99 (0x319004), 99/00 (0x3b0184) and 00/01 (0x458944); the patched function checked in a CPU emulator (record type 0, stack balanced).

## 1.8 (2026-12-22)
- **Screen Resolution** list now ends at 1920x1080 (no bigger sizes).
- `cm3smooth.dll` has four optional calls into another dll (not used any more): `CmtBeginStretch`, `CmtGetBuffer`, `CmtDrawText`, `CmtEndStretch`. Without that dll nothing changes.

## 1.7 (2026-12-22)
- **Patcher: Smooth Scaling** (an option of Screen Resolution): the game's 800x600 picture is stretched with a smooth bilinear filter instead of the plain stretch. It uses a small DLL of our own, `cm3smooth.dll` (source in `tools/smooth`, built with `tools/smooth/build.sh`), that the Patcher writes next to the game. If the DLL is missing the game uses its own stretch. The idea of filtering the stretched picture comes from Scottapotamus (CM3 Utils); the code is new.
- **Patcher: Modern Substitutes** (CM 98/99 only): every competition gets the same rules, 1-9 named on the bench and 1-9 substitutions (for games started afterwards). The six places in the code are the ones described by Scottapotamus in CM3 Utils, found again by byte patterns.

## 1.6 (2026-12-22)
- **Patcher: Screen Resolution** is no longer marked experimental (it was tried on Windows in all three games and works). The size is now chosen from a list (1024x576 up to 3840x2160, 4:3 sizes marked) instead of typed in.
- **Sharper Text (Fonts) removed**: at bigger resolutions the sharpened letters looked worse than the original. A game folder still holding the 1.5 changes shows "Original Fonts" with a box to put the original font files back.

## 1.5 (2026-12-22)
- **Patcher: Screen Resolution** for all three games (98/99, 99/00, 00/01): the game runs in a bigger window or full screen. The 800x600 picture is stretched with DirectDraw (4:3 kept, black bars on other screen shapes), the window or the display mode gets the chosen size, and the mouse position is mapped back. Own code: a new section `.cm3res` is added to the exe and nine places in the game's window and drawing code jump to it; the places are found by their bytes (the three games share that code). Press Restore Original if the game does not start.
- **Patcher: Idle Sensitivity for 99/00**: the + and - buttons and the scroll arrows do not repeat too fast any more (the game waits a few milliseconds per message-loop pass while the left mouse button is held). In 99/00 it does not make the game use less processor time (98/99 and 00/01 get that from the community patch).
- The patcher keeps recognising the game after a resolution patch (the exe size changes), and all other patches stay switchable.
- Credits: the idea of stretching the picture and the list of places to change come from CM3 Utils by Scottapotamus (https://github.com/scottapotamus/CM3_Patcher), which is for 98/99 only. No code of that project is used; everything here was written from scratch and checked on all three games.

## 1.4 (2026-12-22)
- **The app is now called CM3 Series Suite** (it was CM3 Suite): window titles, About, the exe and zip names, the version info and the GitHub repository (CM3-Series-Suite). The settings of 1.3 and older (language, themes, folders) are taken over from `%APPDATA%\CM3 Suite` the first time 1.4 starts.
- **Save Game Editor, Clubs: Stadium** - the name, the capacity and the seated capacity of the club's stadium can be changed (`stadium.dat`, 78 byte records, the same in all three games; checked on Old Trafford, Highbury and others). A stadium that several clubs use changes for all of them.
- Thanks to Scottapotamus (CM3 Utils, https://github.com/scottapotamus/CM3_Patcher) whose documented findings on the 98/99 stadium file were checked and confirmed against our saves of all three games. No code of that project is used.

## 1.3 (2026-12-22)
- Save Game Editor: **Edit Club…** (button and Edit menu, Ctrl+E) opens the club of the selected person; the Terminate Contract button is gone from the top bar (it stays in each player's Contract tab and in the Edit menu).
- Save no longer shows information boxes (a short note in the status bar; the replace question stays), the saving error "Buffer is not defined" is fixed, and the age of a person can be changed (Details tab).
- The date of birth (day, month, year) and the age can be changed (Details tab).
- Patcher: a patch that the game does not have (e.g. Idle Sensitivity for 99/00) is no longer shown.
- Leaving On Bosman is not editable: in the old saves its place in the contract could not be found with certainty.

## 1.2 (2026-12-22)
- **English by default, Greek selectable** in every window (View menu: English / Ελληνικά; the choice is shared by all windows). Football terms stay in English.
- **Save Game Editor, rebuilt**: a visible **Save** button (it shows how many things changed) and a File, Save menu item that really works (the menu is rebuilt when a game is opened, because Windows does not refresh an item that was disabled at the start). The list stays **empty** until you pick a country or a club, or type a name. New list modes: Players, Staff, Players And Staff, Clubs, Referees, Injured Players.
- **New in the editor**: Playing Condition (fitness and match condition) and Cure Injury with the injury name; Likes And Dislikes (favourite and disliked clubs and people); Club finance (balance, wage bill); Clubs (reputation and the other club fields, squad list); Referees (ability, reputation, attributes); Competitions reputation; Register For Europe; Train Willing (99/00 and 00/01); Copy And Paste Attributes, Maximum Everything, Minimum Attributes, Random CA And PA; Validate (finds and fixes broken club and preference links); Export The List To CSV; more Custom Commands.
- **Scout**: Open Database Folder (the Data folder of CM 98/99, 99/00 or 00/01), and Save List works from the first moment a game is open (a list from a database can be saved as .csv or .txt; a .pls needs a saved game).
- **Patcher**: Remove The Foreign Player Limit for 99/00 and 00/01 (same function found by its code pattern), Apply Patch File and Take Out Patch File (format `offset old new`, every old byte is checked first, nothing is written if one does not fit, patches stay when the other options are applied again), Scan For Changes (lists what in the exe is not the original and not made by this tool).
- Every menu item and toolbar button was run in an automatic test on all three games.

## 1.1 (2026-12-22)
- **Game folder fix** (Patcher): the game keeps its folder in `game.cfg` and inside every saved game (`human_manager.dat`: the folders of tactics, search (scout lists), training and print). A game that was copied or renamed kept looking in the old folder, so shortlists (.pls) could not be saved or loaded, even after `game.cfg` was corrected. The Patcher now shows both, fixes `game.cfg` and every saved game in the folder (originals kept as `.bak`) and also corrects `game.cfg` whenever patches are applied. The Save Game Editor sets the folder inside the saved game when it saves (File menu option, on by default, only when the game's exe is in that folder).
- **Close With The X Button** (Patcher): the X of the game window (and Alt+F4) closes the game instead of the message "Please use the Exit Game option on the menubar".
- **Scout lists (.pls)** (Scout): the list or shortlist can be saved as a `.pls` that the three games load (layout read from a shortlist saved by each game; saved in the `search` folder of the game by default; at most 250 players, as the game allows).
- **Save Game Editor**: Terminate Contract (one person, a whole club, or by Custom Command: the contract ends the day after the date of the game), Edit Nation (EU member, reputation), Show Squad In The List (a club's players and staff in the left list), Custom Command (set attributes, ability, reputation, wage, contract end, squad status, personality for the selected person, the list, the club or everybody).
- Every window has its own theme: Scout light by default, the others dark; the View menu changes only the window it is in.
- Title Case in the Save Game Editor, version 1.1 everywhere.

## 1.0 (2026-12-22)
First release. One app for Championship Manager 98/99, 99/00 and 00/01 with a start screen of cards:
- Patcher (from CM Old Games Patcher 1.1): No-CD, game speed, coloured attributes, idle sensitivity, registry, work permits and foreign limit (98/99).
- Tactics Converter (01/02 -> 98/99, 99/00, 00/01).
- Scout (from CM Scout 4.3): reads the saved games of the three games; the CM 01/02 only parts (in-match values, .pls lists, database folders) are left out.
- Save Game Editor (new): players, staff, contracts, club reputation.
- English default, Greek selectable; dark default theme; new icon.
