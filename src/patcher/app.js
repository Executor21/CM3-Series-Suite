'use strict';
const $ = (id) => document.getElementById(id);
let LANG = 'en', EXE = null, ST = null, BUSY = false;
const MODERN_FONTS = ['Arial', 'Segoe UI', 'Tahoma', 'Verdana', 'Calibri', 'Trebuchet MS', 'Georgia'];
const RESOLUTIONS = ['1024x576', '1024x600', '1024x768', '1152x864', '1280x720', '1280x768', '1280x800', '1280x960', '1280x1024', '1360x768', '1366x768', '1400x1050', '1440x900', '1600x900', '1600x1200', '1680x1050', '1920x1080'];

const T = {
  en: {
    foreignNote: 'Not in any community exe: the same function was found by its code pattern and the same byte changed, but it was not tried in the game.',
    pfTitle: 'Patch Files', pfDesc: 'Applies a patch file in the format of CM0102Patcher (one change per line: offset, old bytes, new bytes, in hex). Every old byte is checked first: if one does not match, nothing is written. A patch file can be taken out again. Changes made by this tool and by patch files do not get in each other\'s way.',
    pfApply: 'Apply Patch File…', pfUndo: 'Take Out Patch File…', pfScan: 'Scan For Changes…',
    pfAskApply: 'Apply %n?', pfAskUndo: 'Take out %n?', pfCounts: '%t changes in the file: %c can be written, %a are already in the exe.', pfCountsUndo: '%t changes in the file: %c can be taken out, %a are already back to the old bytes.',
    pfWrong: '%w do not fit this exe: other bytes are there than the file expects. Nothing can be written.', pfProblems: 'Lines that could not be read: %p (the first ones: %l)', pfDoneA: 'The patch file was applied: %c changes written.', pfDoneU: 'The patch file was taken out: %c changes written back.', pfNothing: 'Nothing to do: the exe is already like that.',
    pfAt: 'at', pfLine: 'line',
    scanTitle: 'Changes In The Exe', scanOriginal: 'This exe is the untouched original: no changes.', scanNone: 'The exe is the original plus the changes of this tool: nothing else was changed.', scanSome: 'Changed places: %r (%b bytes changed) that this tool did not make:', scanSomeAll: 'Places that differ from the original: %r (%b bytes):', scanMore: '… and %m more. Save the list to see all of them.', scanSave: 'Save The List…', scanSaved: 'Saved to: ',
    tctTitle: 'Tactics Converter', tctDesc: 'Makes a tactic (.tct) saved in Championship Manager 01/02 loadable in an older game. The positions, instructions and pitch coordinates stay; the per-player settings the older games do not have are dropped. The files are written to a new folder next to them, the originals are not changed.', tctFor: 'Convert For', tctBtn: 'Convert Tactics…',
    tctDone: 'Converted: %d', tctSame: 'Already in this format: %d', tctBad: 'Not a tactic of this kind: %d', tctOut: 'Written to: ',
    gameExe: 'Game Exe', open: 'Open…', patches: 'Patches', apply: 'Apply', restore: 'Restore Original', notes: 'Notes',
    noExe: 'Open cm3.exe (98/99), cm9900.exe (99/00) or cm0001.exe (00/01) from the game folder.',
    notGame: 'This is not a Championship Manager 98/99, 99/00 or 00/01 exe.',
    game: 'Game', build: 'Build', file: 'File', size: 'Size', md5: 'MD5',
    buildKnown: 'The original exe of the CD / the last patch (all patches available)',
    buildOther: 'Another build of this game (patches that need exact addresses are not available)',
    original: 'Untouched original', modified: 'Already changed', backup: 'Backup', backupYes: 'Original saved next to the exe', backupNo: 'None yet (made when you press Apply)',
    sp_name: 'Game Speed', sp_desc: 'How fast a day goes by in the game. Normal is the original speed; x2 is the "2x speed hack".',
    spNormal: 'Normal', spMax: 'Maximum',
    nocd_name: 'No-CD', nocd_desc: 'The game starts without the CD. The "CD Not Required" messages are removed too. (Needs the game files in the game folder, no CD or image.)',
    colours_name: 'Coloured Attributes', colours_desc: 'Player attributes on the player screen get a colour by their value, from pale (low) to yellow, orange and red (high).',
    res_name: 'Screen Resolution', res_desc: 'Shows the game bigger than 800x600, in a window or full screen. The picture is stretched (the shape stays 4:3, black bars when the screen has another shape) and the mouse works as before. In a window the size must fit on your screen.',
    smooth_name: 'Smooth Scaling', smooth_desc: 'Stretches the picture with a smooth (bilinear) filter instead of the plain stretch, so edges and letters look softer at big sizes. Adds the small file cm3smooth.dll next to the game; without it the game still works.',
    mt_name: 'Modern Text', mt_desc: 'The game\'s text is drawn again with a sharp TrueType font at the real screen resolution, on top of the stretched picture, so letters stay crisp at big sizes. Needs a screen resolution bigger than 800x600. Adds the small files cm3text.dll and cm3text.ini next to the game (the font name is written in the ini file); without them the game still works. Idea: Scottapotamus (CM3 Utils). New: if the text looks wrong in a game, take this off and press Apply.', mt_font: 'Font:', mt_needRes: 'Choose a screen resolution first.',
    subs_name: 'Modern Substitutes', subs_desc: 'Every competition gets the same rules: how many players are named on the bench and how many substitutions a team may make (1 to 9). Only games you start afterwards use it, saved games keep their rules. For CM 98/99 only.', subs_named: 'Named On The Bench:', subs_used: 'Substitutions Allowed:',
    res_orig: '800 x 600 (Original)', res_43: '(4:3, No Black Bars)', fonts_name: 'Original Fonts', fonts_desc: 'Version 1.5 changed the font files of this game (Sharper Text). This puts the original fonts back.', fonts_back: 'Put The Original Fonts Back',
    idle99_desc: 'The + and - buttons (contracts, transfers) and the scroll arrows do not repeat too fast any more. (In 98/99 and 00/01 this patch also stops the game from using a whole CPU core while it waits; in 99/00 it does not.)',
    idle99_note: 'In 99/00 this only fixes the + and - buttons and the scroll arrows that repeat far too fast (the game is not told to use less processor time).',
    idle_name: 'Idle Sensitivity', idle_desc: 'The game stops using a whole CPU core while it waits, and the + and - buttons (contracts, transfers) do not repeat too fast any more.',
    registry_name: 'Portable: Ignore The Registry Install Folder', registry_desc: 'The game works in its own folder and does not read where it was installed from the Windows registry. Use it for a game that was only copied.',
    workPermits_name: 'Remove Work Permits', workPermits_desc: 'Foreign players can sign for any club (as in Nick+Co\'s cm3 exe).',
    foreignLimit_name: 'Remove The Foreign Player Limit', foreignLimit_desc: 'The limit of foreign players in a squad is removed (as in Nick+Co\'s cm3 exe).',
    closeX_name: 'Close The Game With The X Button', closeX_desc: 'The X at the top right of the game window (and Alt+F4) closes the game, instead of the message "Please use the Exit Game option on the menubar". It closes at once and does not ask about saving: use Exit Game from the menu when you have something to keep.',
    folderTitle: 'Game Folder', folderDesc: 'The game remembers its folder in game.cfg and inside every saved game. If the folder was copied or renamed, shortlists (.pls), tactics and training cannot be saved or loaded. Here both are set to the real folder of the exe.',
    folderIs: 'Real Folder', folderCfg: 'game.cfg Says', folderCfgOk: 'Correct', folderCfgBad: 'Wrong', folderCfgNone: 'There is no game.cfg', folderSaves: 'Saved Games In This Folder',
    folderFixCfg: 'Fix game.cfg', folderCheck: 'Check Saved Games', folderFixSaves: 'Fix Saved Games', folderNoSaves: 'There are no saved games in this folder.', folderSaveOk: 'Correct', folderSaveBad: 'Points to', folderSaveUnk: 'Not checked yet',
    folderFixed: 'Fixed.', folderSavesFixed: 'Saved games fixed: %d', folderCfgFixedNow: 'game.cfg fixed.', folderNothing: 'Everything was already correct.', folderBak: 'The originals are kept next to them as .bak files.', cfgFixedNote: 'game.cfg was also corrected to this folder.',
    on: 'In The Exe', off: 'Off', partial: 'Partly', unsupported: 'Not Available',
    lockedOn: 'To switch it off you need the untouched original exe (or its backup).',
    onlyBuild: 'Only for the original exe of this game.',
    only98: 'Only for 98/99.',
    notTested: '',
    unsureNote: '',
    applying: 'Writing…', done: 'Done. Changes written:', nothing: 'Nothing to change.',
    askRestore: 'Restore the original exe?', askRestoreD: 'The exe is replaced by the backup that was saved before the first change.',
    yes: 'Yes', no: 'No', cancel: 'Cancel', ok: 'OK', restored: 'The original exe is back.',
    about: 'About', aboutText: 'CM3 Series Suite - Patcher\nVersion %v\n\nPatches the exe of Championship Manager 98/99, 99/00 and 00/01: No-CD, game speed, coloured attributes, idle sensitivity, closing with the X button, and the game folder fix.\n\nThe patches come from the community exes of Nick+Co and from CM0102Patcher; every patch was checked byte for byte against them.\n\nThis tool is open source: https://github.com/Executor21/CM3-Series-Suite\n\n© 2026 Executor21',
    n1: 'Always keep a copy of your game. The first time you press Apply, the untouched exe is saved next to it as <exe>.original.bak.',
    n2: 'Patches are applied on the untouched original, so you can switch any of them off again later.',
    n3: 'Patches marked "not tested" were built by the same method as the community ones, but could not be tried in the game.',
    n4: 'Close the game before you press Apply.',
    err: 'Error',
  },
  el: {
    foreignNote: 'Δεν υπάρχει σε κανένα exe της κοινότητας: η ίδια συνάρτηση βρέθηκε από το μοτίβο του κώδικα και αλλάζει το ίδιο byte, αλλά δεν δοκιμάστηκε στο παιχνίδι.',
    pfTitle: 'Αρχεία Patch', pfDesc: 'Εφαρμόζει ένα αρχείο patch στη μορφή του CM0102Patcher (μία αλλαγή ανά γραμμή: offset, παλιά bytes, νέα bytes, σε hex). Πρώτα ελέγχονται όλα τα παλιά bytes: αν ένα δεν ταιριάζει, δεν γράφεται τίποτα. Ένα αρχείο patch μπορεί να βγει πάλι. Οι αλλαγές του εργαλείου και των αρχείων patch δεν μπλέκονται μεταξύ τους.',
    pfApply: 'Εφαρμογή Αρχείου Patch…', pfUndo: 'Αφαίρεση Αρχείου Patch…', pfScan: 'Σάρωση Αλλαγών…',
    pfAskApply: 'Εφαρμογή του %n;', pfAskUndo: 'Αφαίρεση του %n;', pfCounts: '%t αλλαγές στο αρχείο: %c μπορούν να γραφτούν, %a υπάρχουν ήδη στο exe.', pfCountsUndo: '%t αλλαγές στο αρχείο: %c μπορούν να αφαιρεθούν, %a είναι ήδη στα παλιά bytes.',
    pfWrong: '%w δεν ταιριάζουν σε αυτό το exe: υπάρχουν άλλα bytes από αυτά που περιμένει το αρχείο. Δεν γράφεται τίποτα.', pfProblems: 'Γραμμές που δεν διαβάστηκαν: %p (οι πρώτες: %l)', pfDoneA: 'Το αρχείο patch εφαρμόστηκε: γράφτηκαν %c αλλαγές.', pfDoneU: 'Το αρχείο patch αφαιρέθηκε: γράφτηκαν πίσω %c αλλαγές.', pfNothing: 'Δεν υπάρχει τίποτα να γίνει: το exe είναι ήδη έτσι.',
    pfAt: 'στο', pfLine: 'γραμμή',
    scanTitle: 'Αλλαγές Στο Exe', scanOriginal: 'Αυτό το exe είναι το αρχικό, χωρίς αλλαγές.', scanNone: 'Το exe είναι το αρχικό συν τις αλλαγές αυτού του εργαλείου: τίποτα άλλο δεν άλλαξε.', scanSome: '%r αλλαγές (%b bytes) που δεν έκανε αυτό το εργαλείο:', scanSomeAll: '%r διαφορές (%b bytes) από το αρχικό:', scanMore: '… και άλλες %m. Αποθήκευσε τη λίστα για να τις δεις όλες.', scanSave: 'Αποθήκευση Λίστας…', scanSaved: 'Αποθηκεύτηκε στο: ',
    tctTitle: 'Μετατροπή Τακτικών', tctDesc: 'Κάνει μια τακτική (.tct) από το Championship Manager 01/02 να ανοίγει σε παλιότερο παιχνίδι. Μένουν οι θέσεις, οι οδηγίες και οι συντεταγμένες στο γήπεδο· χάνονται οι ρυθμίσεις ανά παίκτη που δεν έχουν τα παλιά παιχνίδια. Τα αρχεία γράφονται σε νέο φάκελο δίπλα τους, τα αρχικά δεν αλλάζουν.', tctFor: 'Μετατροπή Για', tctBtn: 'Μετατροπή Τακτικών…',
    tctDone: 'Μετατράπηκαν: %d', tctSame: 'Ήδη σε αυτή τη μορφή: %d', tctBad: 'Δεν είναι τακτική αυτού του τύπου: %d', tctOut: 'Γράφτηκαν στο: ',
    gameExe: 'Exe Παιχνιδιού', open: 'Άνοιγμα…', patches: 'Patches', apply: 'Εφαρμογή', restore: 'Επαναφορά Αρχικού', notes: 'Σημειώσεις',
    noExe: 'Άνοιξε το cm3.exe (98/99), cm9900.exe (99/00) ή cm0001.exe (00/01) από τον φάκελο του παιχνιδιού.',
    notGame: 'Αυτό δεν είναι exe του Championship Manager 98/99, 99/00 ή 00/01.',
    game: 'Παιχνίδι', build: 'Έκδοση', file: 'Αρχείο', size: 'Μέγεθος', md5: 'MD5',
    buildKnown: 'Το αρχικό exe του CD / του τελευταίου patch (όλα τα patches διαθέσιμα)',
    buildOther: 'Άλλη έκδοση του παιχνιδιού (τα patches που θέλουν ακριβείς διευθύνσεις δεν είναι διαθέσιμα)',
    original: 'Αρχικό (αναλλοίωτο)', modified: 'Ήδη αλλαγμένο', backup: 'Αντίγραφο', backupYes: 'Το αρχικό είναι αποθηκευμένο δίπλα στο exe', backupNo: 'Ακόμα όχι (γίνεται όταν πατήσεις Εφαρμογή)',
    sp_name: 'Ταχύτητα Παιχνιδιού', sp_desc: 'Πόσο γρήγορα περνάει η μέρα στο παιχνίδι. Το Normal είναι η αρχική ταχύτητα· το x2 είναι το «2x speed hack».',
    spNormal: 'Κανονική', spMax: 'Μέγιστη',
    nocd_name: 'Χωρίς CD (No-CD)', nocd_desc: 'Το παιχνίδι ξεκινά χωρίς CD. Φεύγουν και τα μηνύματα «CD Not Required». (Θέλει τα αρχεία του παιχνιδιού στον φάκελο, όχι CD ή image.)',
    colours_name: 'Χρωματιστά Attributes', colours_desc: 'Τα attributes των παικτών στην οθόνη του παίκτη παίρνουν χρώμα ανάλογα με την τιμή, από ωχρό (χαμηλό) σε κίτρινο, πορτοκαλί και κόκκινο (υψηλό).',
    res_name: 'Ανάλυση Οθόνης', res_desc: 'Δείχνει το παιχνίδι μεγαλύτερο από 800x600, σε παράθυρο ή σε full screen. Η εικόνα τεντώνεται (το σχήμα μένει 4:3, μαύρες γραμμές όταν η οθόνη έχει άλλο σχήμα) και το ποντίκι δουλεύει όπως πριν. Στο παράθυρο το μέγεθος πρέπει να χωράει στην οθόνη σου.',
    smooth_name: 'Smooth Scaling', smooth_desc: 'Τεντώνει την εικόνα με ομαλό (bilinear) φίλτρο αντί για το απλό τέντωμα, ώστε οι άκρες και τα γράμματα να φαίνονται πιο απαλά σε μεγάλα μεγέθη. Προσθέτει το μικρό αρχείο cm3smooth.dll δίπλα στο παιχνίδι. Χωρίς αυτό το παιχνίδι δουλεύει κανονικά.',
    mt_name: 'Modern Text', mt_desc: 'Το κείμενο του παιχνιδιού ζωγραφίζεται ξανά με καθαρή γραμματοσειρά TrueType στην πραγματική ανάλυση της οθόνης, πάνω από την τεντωμένη εικόνα, ώστε τα γράμματα να μένουν καθαρά σε μεγάλα μεγέθη. Θέλει ανάλυση οθόνης μεγαλύτερη από 800x600. Προσθέτει τα μικρά αρχεία cm3text.dll και cm3text.ini δίπλα στο παιχνίδι (το όνομα της γραμματοσειράς γράφεται στο ini). Χωρίς αυτά το παιχνίδι δουλεύει κανονικά. Ιδέα: Scottapotamus (CM3 Utils). Καινούριο: αν το κείμενο φαίνεται λάθος σε κάποιο παιχνίδι, βγάλε αυτή την επιλογή και πάτα Εφαρμογή.', mt_font: 'Γραμματοσειρά:', mt_needRes: 'Διάλεξε πρώτα ανάλυση οθόνης.',
    subs_name: 'Modern Substitutes', subs_desc: 'Όλα τα πρωταθλήματα και τα κύπελλα παίρνουν τους ίδιους κανόνες: πόσοι παίκτες δηλώνονται στον πάγκο και πόσες αλλαγές επιτρέπονται (1 έως 9). Το χρησιμοποιούν μόνο τα παιχνίδια που θα ξεκινήσεις μετά. Τα αποθηκευμένα κρατούν τους κανόνες τους. Μόνο για CM 98/99.', subs_named: 'Στον Πάγκο:', subs_used: 'Επιτρεπόμενες Αλλαγές:',
    res_orig: '800 x 600 (Αρχική)', res_43: '(4:3, Χωρίς Μαύρες Γραμμές)', fonts_name: 'Αρχικά Fonts', fonts_desc: 'Η έκδοση 1.5 άλλαξε τα αρχεία γραμματοσειράς αυτού του παιχνιδιού (Sharper Text). Εδώ επιστρέφουν τα αρχικά.', fonts_back: 'Επαναφορά Των Αρχικών Fonts',
    idle99_desc: 'Τα κουμπιά + και - (συμβόλαια, μεταγραφές) και τα βέλη scroll δεν τρέχουν πια πολύ γρήγορα. (Στα 98/99 και 00/01 αυτό το patch κάνει και το παιχνίδι να μη χρησιμοποιεί ολόκληρο πυρήνα επεξεργαστή όταν περιμένει· στο 99/00 όχι.)',
    idle99_note: 'Στο 99/00 διορθώνει μόνο τα κουμπιά + και - και τα βέλη scroll που τρέχουν πολύ γρήγορα (το παιχνίδι δεν ειδοποιείται να χρησιμοποιεί λιγότερο επεξεργαστή).',
    idle_name: 'Idle Sensitivity', idle_desc: 'Το παιχνίδι δεν χρησιμοποιεί ολόκληρο πυρήνα του επεξεργαστή όταν περιμένει και τα κουμπιά + και - (συμβόλαια, μεταγραφές) δεν τρέχουν πια πολύ γρήγορα.',
    registry_name: 'Φορητό: Αγνόηση Φακέλου Εγκατάστασης Από Το Registry', registry_desc: 'Το παιχνίδι δουλεύει στον δικό του φάκελο και δεν διαβάζει από το registry των Windows πού εγκαταστάθηκε. Για παιχνίδι που απλώς αντιγράφηκε.',
    workPermits_name: 'Χωρίς Άδειες Εργασίας', workPermits_desc: 'Οι ξένοι παίκτες μπορούν να υπογράψουν σε οποιαδήποτε ομάδα (όπως στο exe του Nick+Co για το cm3).',
    foreignLimit_name: 'Χωρίς Όριο Ξένων Παικτών', foreignLimit_desc: 'Φεύγει το όριο ξένων παικτών στην ομάδα (όπως στο exe του Nick+Co για το cm3).',
    closeX_name: 'Κλείσιμο Παιχνιδιού Με Το Κουμπί X', closeX_desc: 'Το X πάνω δεξιά στο παράθυρο (και το Alt+F4) κλείνει το παιχνίδι, αντί για το μήνυμα «Please use the Exit Game option on the menubar». Κλείνει αμέσως και δεν ρωτάει για αποθήκευση: χρησιμοποίησε το Exit Game από το μενού όταν έχεις κάτι να κρατήσεις.',
    folderTitle: 'Φάκελος Παιχνιδιού', folderDesc: 'Το παιχνίδι θυμάται τον φάκελό του στο game.cfg και μέσα σε κάθε saved game. Αν ο φάκελος αντιγράφηκε ή μετονομάστηκε, δεν μπορούν να αποθηκευτούν ή να φορτωθούν shortlists (.pls), τακτικές και προπονήσεις. Εδώ και τα δύο γίνονται ο πραγματικός φάκελος του exe.',
    folderIs: 'Πραγματικός Φάκελος', folderCfg: 'Το game.cfg Λέει', folderCfgOk: 'Σωστό', folderCfgBad: 'Λάθος', folderCfgNone: 'Δεν υπάρχει game.cfg', folderSaves: 'Saved Games Σε Αυτόν Τον Φάκελο',
    folderFixCfg: 'Διόρθωση game.cfg', folderCheck: 'Έλεγχος Saved Games', folderFixSaves: 'Διόρθωση Saved Games', folderNoSaves: 'Δεν υπάρχουν saved games σε αυτόν τον φάκελο.', folderSaveOk: 'Σωστό', folderSaveBad: 'Δείχνει', folderSaveUnk: 'Δεν έχει ελεγχθεί',
    folderFixed: 'Διορθώθηκε.', folderSavesFixed: 'Saved games που διορθώθηκαν: %d', folderCfgFixedNow: 'Το game.cfg διορθώθηκε.', folderNothing: 'Όλα ήταν ήδη σωστά.', folderBak: 'Τα αρχικά μένουν δίπλα τους ως αρχεία .bak.', cfgFixedNote: 'Το game.cfg διορθώθηκε επίσης στον φάκελο αυτό.',
    on: 'Στο Exe', off: 'Κλειστό', partial: 'Μερικώς', unsupported: 'Μη Διαθέσιμο',
    lockedOn: 'Για να το κλείσεις χρειάζεται το αρχικό exe (ή το αντίγραφό του).',
    onlyBuild: 'Μόνο για το αρχικό exe αυτού του παιχνιδιού.',
    only98: 'Μόνο για το 98/99.',
    notTested: '',
    unsureNote: '',
    applying: 'Γράφω…', done: 'Έτοιμο. Αλλαγές που γράφτηκαν:', nothing: 'Δεν υπάρχει τίποτα να αλλάξει.',
    askRestore: 'Επαναφορά του αρχικού exe;', askRestoreD: 'Το exe αντικαθίσταται από το αντίγραφο που αποθηκεύτηκε πριν την πρώτη αλλαγή.',
    yes: 'Ναι', no: 'Όχι', cancel: 'Άκυρο', ok: 'OK', restored: 'Το αρχικό exe επανήλθε.',
    about: 'Σχετικά', aboutText: 'CM3 Series Suite - Patcher\nΈκδοση %v\n\nΚάνει patch στο exe των Championship Manager 98/99, 99/00 και 00/01: No-CD, ταχύτητα παιχνιδιού, χρωματιστά attributes, idle sensitivity.\n\nΤα patches προέρχονται από τα exe της κοινότητας του Nick+Co και από το CM0102Patcher· κάθε patch ελέγχθηκε byte προς byte με αυτά.\n\nΤο εργαλείο είναι ανοιχτού κώδικα: https://github.com/Executor21/CM3-Series-Suite\n\n© 2026 Executor21',
    n1: 'Κράτα πάντα αντίγραφο του παιχνιδιού. Την πρώτη φορά που θα πατήσεις Εφαρμογή, το αρχικό exe αποθηκεύεται δίπλα του ως <exe>.original.bak.',
    n2: 'Τα patches εφαρμόζονται πάνω στο αρχικό, άρα μπορείς να κλείσεις οποιοδήποτε αργότερα.',
    n3: 'Τα patches που γράφουν «δεν δοκιμάστηκε» φτιάχτηκαν με την ίδια μέθοδο όπως της κοινότητας, αλλά δεν μπόρεσαν να δοκιμαστούν στο παιχνίδι.',
    n4: 'Κλείσε το παιχνίδι πριν πατήσεις Εφαρμογή.',
    err: 'Σφάλμα',
  },
};
const t = (k) => (T[LANG][k] != null ? T[LANG][k] : T.en[k] != null ? T.en[k] : k);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const SPEEDS = [[20000, 'x0.5'], [10000, 'spNormal'], [5000, 'x2'], [2500, 'x4'], [1250, 'x8'], [500, 'x20'], [50, 'x200'], [1, 'spMax']];
const FEATS = ['nocd', 'sp', 'colours', 'idle', 'registry', 'workPermits', 'foreignLimit', 'closeX'];

// ------------------------------------------------------------ in-app message boxes
function box(message, detail, buttons, type) {
  return new Promise((resolve) => {
    $('askIcon').textContent = type === 'warning' ? '!' : 'i';
    $('askIcon').className = 'askIcon ' + (type || '');
    $('askMsg').textContent = message; $('askDetail').textContent = detail || '';
    const a = $('askActions'); a.innerHTML = '';
    buttons.forEach((label, i) => {
      const b = document.createElement('button'); b.className = 'btn' + (i === 0 ? ' def' : ''); b.textContent = label;
      b.onclick = () => { $('ask').classList.add('hidden'); resolve(i); };
      a.appendChild(b);
    });
    $('ask').classList.remove('hidden');
  });
}

// ------------------------------------------------------------ rendering
function applyStatic() {
  document.documentElement.lang = LANG;
  document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
  const nl = $('notesList'); if (nl) nl.innerHTML = ['n1', 'n2', 'n4'].map((k) => '<li>' + esc(t(k)) + '</li>').join('');
  if (window.titleCaseAll) window.titleCaseAll();
}

function pill(state) {
  const cls = state === 'on' ? 'on' : state === 'unsupported' ? 'bad' : state === 'partial' ? 'warn' : 'off';
  return '<span class="pill ' + cls + '">' + esc(t(state)) + '</span>';
}

function render() {
  applyStatic();
  if (MODE === 'tct') return;
  $('exePath').value = EXE || '';
  const info = $('gameInfo'), opts = $('options');
  if (!ST) { info.innerHTML = '<span class="muted">' + esc(t('noExe')) + '</span>'; opts.innerHTML = ''; for (const id of ['btnApply', 'btnRestore', 'btnPfApply', 'btnPfUndo', 'btnPfScan']) $(id).disabled = true; return; }
  if (!ST.ok) {
    info.innerHTML = '<span class="err">' + esc(ST.message || t(ST.error === 'notGame' ? 'notGame' : 'err')) + '</span>';
    opts.innerHTML = ''; for (const id of ['btnApply', 'btnRestore', 'btnPfApply', 'btnPfUndo', 'btnPfScan']) $(id).disabled = true; return;
  }
  const rows = [
    ['game', ST.game.name],
    ['build', ST.knownBuild ? t('buildKnown') : t('buildOther')],
    ['file', ST.original ? t('original') : t('modified')],
    ['backup', ST.hasBackup ? t('backupYes') : t('backupNo')],
    ['size', ST.size.toLocaleString() + ' · MD5 ' + ST.md5],
  ];
  info.innerHTML = rows.map(([k, v]) => '<div><span class="k">' + esc(t(k)) + '</span>' + esc(v) + '</div>').join('');

  const f = ST.features;
  const canOff = ST.hasBase; // can switch things off only with the untouched exe
  const html = [];
  const line = (id, name, desc, state, extra, note) => {
    const dis = state === 'unsupported';
    if (dis && ST.knownBuild) return;   // a patch this game does not have is not shown at all
    html.push('<div class="opt' + (dis ? ' disabled' : '') + '"><div>' + extra.input + '</div><div class="name">' + esc(name) + pill(state) + (extra.after || '') + '</div>' +
      '<div class="desc">' + esc(desc) + '</div>' + (note ? '<div class="tagline warn">' + esc(note) + '</div>' : '') + '</div>');
  };
  const cb = (id, state, off0) => {
    const on = state === 'on' || state === 'partial';
    const locked = (on && !canOff) || state === 'unsupported';
    return { input: '<input type="checkbox" id="f_' + id + '"' + (on ? ' checked' : '') + (locked ? ' disabled' : '') + '>' };
  };
  const g = ST.game.id;
  line('nocd', t('nocd_name'), t('nocd_desc'), f.nocd.state, cb('nocd', f.nocd.state), f.nocd.state === 'on' && !canOff ? t('lockedOn') : (f.nocd.note || ''));
  // speed
  const cur = f.speed.value != null ? f.speed.value : 10000;
  const sel = '<select id="f_speed">' + SPEEDS.map(([v, k]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + esc(T.en[k] ? t(k) : k) + '</option>').join('') +
    (SPEEDS.some(([v]) => v === cur) ? '' : '<option value="' + cur + '" selected>' + cur + '</option>') + '</select>';
  if (!(f.speed.state === 'unsupported' && ST.knownBuild)) html.push('<div class="opt' + (f.speed.state === 'unsupported' ? ' disabled' : '') + '"><div></div><div class="name">' + esc(t('sp_name')) + sel + '</div><div class="desc">' + esc(t('sp_desc')) + '</div></div>');
  line('colours', t('colours_name'), t('colours_desc'), f.colours.state, cb('colours', f.colours.state),
    f.colours.state === 'unsupported' ? t('onlyBuild') : (f.colours.state === 'on' && !canOff ? t('lockedOn') : ''));
  line('idle', t('idle_name'), g === '9900' ? t('idle99_desc') : t('idle_desc'), f.idle.state, cb('idle', f.idle.state),
    f.idle.state === 'unsupported' ? (g === '9899' ? t('onlyBuild') : (g === '9900' ? 'Only for the original cm9900.exe.' : 'Not known for this build of 00/01 yet.')) : (f.idle.state === 'on' && !canOff ? t('lockedOn') : (g === '9900' ? t('idle99_note') : '')));
  // resolution (own code; the exe gets an extra section): a list, no free text
  if (f.resolution && f.resolution.state !== 'unsupported') {
    const on = f.resolution.state === 'on', locked = on && !canOff;
    const cur = on ? f.resolution.width + 'x' + f.resolution.height : '';
    const list = RESOLUTIONS.slice();
    if (cur && !list.includes(cur)) list.push(cur);
    const opts = '<option value="">' + esc(t('res_orig')) + '</option>' + list.map((r) => {
      const [w, h] = r.split('x').map(Number);
      return '<option value="' + r + '"' + (r === cur ? ' selected' : '') + '>' + w + ' x ' + h + (w * 3 === h * 4 ? ' ' + esc(t('res_43')) : '') + '</option>';
    }).join('');
    html.push('<div class="opt"><div></div><div class="name">' + esc(t('res_name')) + pill(on ? 'on' : 'off') + '<select id="f_res"' + (locked ? ' disabled' : '') + '>' + opts + '</select></div>' +
      '<div class="desc">' + esc(t('res_desc')) + '</div>' + (locked ? '<div class="tagline warn">' + esc(t('lockedOn')) + '</div>' : '') + '</div>');
    html.push('<div class="opt"><div><input type="checkbox" id="f_smooth"' + (on && f.resolution.smooth ? ' checked' : '') + (locked ? ' disabled' : '') + '></div><div class="name">' + esc(t('smooth_name')) + pill(on && f.resolution.smooth ? 'on' : 'off') + '</div><div class="desc">' + esc(t('smooth_desc')) + '</div></div>');
  }
  if (f.modernText && f.modernText.state !== 'unsupported' && f.resolution && f.resolution.state !== 'unsupported') {
    const on = f.modernText.state === 'on', locked = on && !canOff, cur = ST.modernFont || 'Arial';
    const faces = MODERN_FONTS.slice(); if (!faces.includes(cur)) faces.push(cur);
    const fopts = faces.map((n) => '<option value="' + esc(n) + '"' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>').join('');
    html.push('<div class="opt"><div><input type="checkbox" id="f_modern"' + (on ? ' checked' : '') + (locked ? ' disabled' : '') + '></div><div class="name">' + esc(t('mt_name')) + pill(on ? 'on' : 'off') + '</div><div class="desc">' + esc(t('mt_desc')) + '<br>' +
      esc(t('mt_font')) + ' <select id="f_modernFont"' + (locked ? ' disabled' : '') + '>' + fopts + '</select></div></div>');
  }
  if (g === '9899' && f.subs && f.subs.state !== 'unsupported') {
    const on = f.subs.state === 'on', locked = on && !canOff;
    const nums = (id, v) => '<input type="number" id="' + id + '" min="1" max="9" value="' + v + '"' + (locked ? ' disabled' : '') + ' style="width:56px">';
    html.push('<div class="opt"><div><input type="checkbox" id="f_subs"' + (on ? ' checked' : '') + (locked ? ' disabled' : '') + '></div><div class="name">' + esc(t('subs_name')) + pill(on ? 'on' : 'off') + '</div><div class="desc">' + esc(t('subs_desc')) + '<br>' +
      esc(t('subs_named')) + ' ' + nums('f_subsN', on ? f.subs.named : 9) + ' &nbsp; ' + esc(t('subs_used')) + ' ' + nums('f_subsU', on ? f.subs.used : 5) + (locked ? '<br><span class="tagline warn">' + esc(t('lockedOn')) + '</span>' : '') + '</div></div>');
  }
  // fonts changed by version 1.5: only the way back
  if (ST.fonts && ST.fonts.sharpened) {
    html.push('<div class="opt"><div><input type="checkbox" id="f_fontsBack"></div><div class="name">' + esc(t('fonts_name')) + pill('on') + '</div><div class="desc">' + esc(t('fonts_desc')) + ' ' + esc(t('fonts_back')) + '.</div></div>');
  }
  line('registry', t('registry_name'), t('registry_desc'), f.registry.state, cb('registry', f.registry.state), f.registry.state === 'on' && !canOff ? t('lockedOn') : '');
  line('closeX', t('closeX_name'), t('closeX_desc'), f.closeX.state, cb('closeX', f.closeX.state), f.closeX.state === 'on' && !canOff ? t('lockedOn') : (f.closeX.state === 'unsupported' ? t('onlyBuild') : t('notTested')));
  if (g === '9899') {
    line('workPermits', t('workPermits_name'), t('workPermits_desc'), f.workPermits.state, cb('workPermits', f.workPermits.state), f.workPermits.state === 'unsupported' ? t('onlyBuild') : '');
  }
  if (f.foreignLimit) line('foreignLimit', t('foreignLimit_name'), t('foreignLimit_desc'), f.foreignLimit.state, cb('foreignLimit', f.foreignLimit.state), f.foreignLimit.state === 'unsupported' ? t('onlyBuild') : (g === '9899' ? '' : t('foreignNote')));
  opts.innerHTML = html.join('');
  $('btnApply').disabled = BUSY;
  $('btnRestore').disabled = BUSY || !ST.hasBackup;
  for (const id of ['btnPfApply', 'btnPfUndo', 'btnPfScan']) { const b = $(id); if (b) b.disabled = BUSY; }
  if (window.titleCaseAll) window.titleCaseAll();
}

// ------------------------------------------------------------ the folder of the game
let FI = null;
async function loadFolder(scan) {
  if (!EXE || !ST || !ST.ok) { FI = null; renderFolder(); return; }
  const prev = FI;
  FI = await window.api.folderStatus(EXE, !!scan);
  if (FI && FI.ok && !scan && prev && prev.ok && prev.folder === FI.folder && prev.saves.some((x) => x.ok !== null)) FI.saves = prev.saves;   // keep what the last check found
  renderFolder();
}
function renderFolder() {
  const box = $('folderBox'); if (!box) return;
  const host = $('folderBody');
  if (!FI || !FI.ok) { box.hidden = true; return; }
  box.hidden = false;
  const cfgState = !FI.cfgExists ? '<span class="pill warn">' + esc(t('folderCfgNone')) + '</span>' : FI.cfgOk ? '<span class="pill on">' + esc(t('folderCfgOk')) + '</span>' : '<span class="pill bad">' + esc(t('folderCfgBad')) + '</span>';
  const rows = [['folderIs', esc(FI.folder) + (FI.badFolder ? ' <span class="err">' + esc(FI.badFolder) + '</span>' : '')], ['folderCfg', esc(FI.cfg || '-') + ' ' + cfgState]];
  let html = rows.map(([k, v]) => '<div><span class="k">' + esc(t(k)) + '</span>' + v + '</div>').join('');
  html += '<h3>' + esc(t('folderSaves')) + '</h3>';
  if (!FI.saves.length) html += '<div class="muted">' + esc(t('folderNoSaves')) + '</div>';
  else html += FI.saves.map((x) => '<div><span class="k">' + esc(x.name) + '</span>' + (x.error ? '<span class="pill bad">' + esc(x.error) + '</span>' : x.ok === null ? '<span class="muted">' + esc(t('folderSaveUnk')) + '</span>' : x.ok ? '<span class="pill on">' + esc(t('folderSaveOk')) + '</span>' : '<span class="pill bad">' + esc(t('folderSaveBad')) + '</span> ' + esc(x.stored.join(', '))) + '</div>').join('');
  host.innerHTML = html;
  $('btnFixCfg').disabled = BUSY || !!FI.badFolder || FI.cfgOk;
  $('btnCheckSaves').disabled = BUSY || !FI.saves.length;
  $('btnFixSaves').disabled = BUSY || !!FI.badFolder || !FI.saves.some((x) => x.ok === false);
  if (window.titleCaseAll) window.titleCaseAll();
}
async function fixFolder(what) {
  BUSY = true; renderFolder();
  const r = await window.api.folderFix(EXE, what);
  BUSY = false;
  if (!r.ok) { setStatus('<span class="err">' + esc(r.message || t('err')) + '</span>'); renderFolder(); return; }
  FI = r.info;
  const lines = [];
  if (r.done.cfg) lines.push(t('folderCfgFixedNow'));
  if (r.done.saves.length) lines.push(t('folderSavesFixed').replace('%d', r.done.saves.length));
  if (r.done.saves.length || r.done.cfg) lines.push(t('folderBak'));
  renderFolder();
  await box(lines[0] || t('folderNothing'), lines.slice(1).join('\n'), [t('ok')], 'info');
}

function readWant() {
  const w = {};
  for (const id of ['nocd', 'colours', 'idle', 'registry', 'workPermits', 'foreignLimit', 'closeX']) {
    const e = $('f_' + id);
    w[id] = e ? e.checked : false;
  }
  const sp = $('f_speed');
  w.speed = sp ? Number(sp.value) : null;
  const rs = $('f_res');
  w.resolution = null;
  if (rs && rs.value) { const [rw, rh] = rs.value.split('x').map(Number); w.resolution = { width: rw, height: rh, smooth: !!($('f_smooth') && $('f_smooth').checked) }; }
  w.modernText = null;
  if (w.resolution && $('f_modern') && $('f_modern').checked) w.modernText = { font: $('f_modernFont') ? $('f_modernFont').value : 'Arial' };
  w.subs = null;
  if ($('f_subs') && $('f_subs').checked) w.subs = { named: Math.max(1, Math.min(9, parseInt($('f_subsN').value, 10) || 9)), used: Math.max(1, Math.min(9, parseInt($('f_subsU').value, 10) || 5)) };
  const fb = $('f_fontsBack');
  w.fonts = fb && fb.checked ? 'off' : '';
  return w;
}

function setStatus(html) { $('status').innerHTML = html; }

async function load(exe) {
  EXE = exe; setStatus('');
  ST = exe ? await window.api.status(exe) : null;
  render();
  if (MODE === 'patch') loadFolder(false);
}

async function apply() {
  if (!EXE || !ST || !ST.ok) return;
  const want = readWant();   // before render() rebuilds the check boxes
  BUSY = true; render(); setStatus(esc(t('applying')));
  const r = await window.api.apply(EXE, want);
  BUSY = false;
  if (!r.ok) { setStatus('<span class="err">' + esc(r.message || t('err')) + '</span>'); render(); return; }
  ST = r.status;
  if (r.cfgFixed) loadFolder(false);
  const bad = (r.notes || []).map((n) => '<li class="err">' + esc(n.feature + ': ' + n.error) + '</li>').join('');
  setStatus((r.cfgFixed ? '<div class="ok">' + esc(t('cfgFixedNote')) + '</div>' : '') + (r.edits ? '<span class="ok">' + esc(t('done')) + ' ' + r.edits + '</span>' + (bad ? '<ul>' + bad + '</ul>' : '') : esc(t('nothing')) + (bad ? '<ul>' + bad + '</ul>' : '')));
  render();
}

async function restore() {
  if (!EXE) return;
  const a = await box(t('askRestore'), t('askRestoreD'), [t('yes'), t('no')], 'warning');
  if (a !== 0) return;
  const r = await window.api.restore(EXE);
  if (!r.ok) { setStatus('<span class="err">' + esc(r.message) + '</span>'); return; }
  ST = r.status; setStatus('<span class="ok">' + esc(t('restored')) + '</span>'); render();
}

async function convertTct() {
  const r = await window.api.convertTct($('tctTarget').value);
  if (!r) return;
  const lines = [];
  if (r.done.length) lines.push(t('tctDone').replace('%d', r.done.length));
  if (r.same.length) lines.push(t('tctSame').replace('%d', r.same.length));
  if (r.bad.length) lines.push(t('tctBad').replace('%d', r.bad.length) + ': ' + r.bad.join(', '));
  if (r.done.length) lines.push(t('tctOut') + r.outDir);
  await box(lines[0] || '', lines.slice(1).join('\n'), ['OK'], r.bad.length ? 'warning' : 'info');
}


// ------------------------------------------------------------ patch files and the scan of changes
async function patchFile(mode) {
  if (!EXE || !ST || !ST.ok) return;
  const r = await window.api.patchChoose(EXE, mode);
  if (!r) return;
  if (!r.ok) { await box(r.message || t('err'), (r.problems || []).map((x) => t('pfLine') + ' ' + x.line + ': ' + x.text).join('\n'), [t('ok')], 'warning'); return; }
  const undo = mode === 'undo';
  let detail = t(undo ? 'pfCountsUndo' : 'pfCounts').replace('%t', r.total).replace('%c', r.canDo).replace('%a', r.already);
  if (r.wrong) detail += '\n' + t('pfWrong').replace('%w', r.wrong + ' / ' + r.total) + '\n' + r.wrongList.map((x) => t('pfLine') + ' ' + x.line + ' (' + t('pfAt') + ' 0x' + x.off.toString(16).toUpperCase() + ')').join(', ');
  if (r.nProblems) detail += '\n' + t('pfProblems').replace('%p', r.nProblems).replace('%l', r.problems.map((x) => x.line).join(', '));
  if (r.wrong || (!r.canDo && !r.nProblems)) { await box(r.name, r.wrong ? detail : t('pfNothing') + '\n' + detail, [t('ok')], r.wrong ? 'warning' : 'info'); return; }
  const a = await box(t(undo ? 'pfAskUndo' : 'pfAskApply').replace('%n', r.name), detail, [t('yes'), t('no')], r.nProblems ? 'warning' : 'info');
  if (a !== 0) return;
  BUSY = true; render();
  const d = await window.api.patchDo(EXE, r.id, mode);
  BUSY = false;
  if (!d.ok) { render(); await box(d.message || t('err'), '', [t('ok')], 'warning'); return; }
  ST = d.status; render();
  setStatus('<span class="ok">' + esc(t(undo ? 'pfDoneU' : 'pfDoneA').replace('%c', d.changed)) + '</span>');
}
async function scanChanges(save) {
  if (!EXE || !ST || !ST.ok) return;
  const r = await window.api.patchScan(EXE, !!save);
  if (!r.ok) { await box(r.message || t('err'), '', [t('ok')], 'warning'); return; }
  let msg, detail = '';
  if (r.original) msg = t('scanOriginal');
  else if (!r.nRanges) msg = t('scanNone');
  else {
    msg = t(r.explained ? 'scanSome' : 'scanSomeAll').replace('%r', r.nRanges).replace('%b', r.bytes);
    detail = r.ranges.slice(0, 25).map((x) => x.off.toString(16).toUpperCase().padStart(8, '0') + '  ' + x.old + '  ->  ' + x.now).join('\n');
    if (r.nRanges > 25) detail += '\n' + t('scanMore').replace('%m', r.nRanges - 25);
  }
  if (r.saved) detail = t('scanSaved') + r.saved + (detail ? '\n\n' + detail : '');
  const b = await box(msg, detail, r.nRanges && !r.saved ? [t('ok'), t('scanSave')] : [t('ok')], 'info');
  if (b === 1) scanChanges(true);
}

async function openExe() { const p = await window.api.choose(); if (p) await load(p); }

function setTheme(th) { document.documentElement.dataset.theme = th; window.api.setSettings({ theme: th }); }
async function setLang(l) { LANG = l; await window.api.setSettings({ lang: l }); render(); }

const MODE = new URLSearchParams(location.search).get('mode') || 'patch';
async function init() {
  const s = await window.api.getSettings();
  if (MODE === 'tct') { for (const id of ['optBox', 'notesBox', 'folderBox', 'pfBox']) { const e = $(id); if (e) e.remove(); } document.querySelector('main .box').remove(); document.title = 'CM3 Series Suite - Tactics Converter'; }
  else { $('tctBox').remove(); document.title = 'CM3 Series Suite - Patcher'; }
  LANG = s.lang === 'el' ? 'el' : 'en';
  document.documentElement.dataset.theme = s.theme === 'light' ? 'light' : 'dark';
  for (const [id, fn] of [['btnFixCfg', () => fixFolder({ cfg: true })], ['btnCheckSaves', () => loadFolder(true)], ['btnFixSaves', () => fixFolder({ saves: FI.saves.filter((x) => x.ok === false).map((x) => x.name) })], ['btnOpen', openExe], ['btnTct', convertTct], ['btnApply', apply], ['btnRestore', restore], ['btnPfApply', () => patchFile('do')], ['btnPfUndo', () => patchFile('undo')], ['btnPfScan', () => scanChanges(false)]]) { const b = $(id); if (b) b.onclick = fn; }
  window.api.onMenu(async (a) => {
    if (a === 'open') openExe();
    else if (a === 'tct') convertTct();
    else if (a === 'openFolder') window.api.openFolder(EXE);
    else if (a === 'restore') restore();
    else if (a === 'pfApply') patchFile('do');
    else if (a === 'pfUndo') patchFile('undo');
    else if (a === 'pfScan') scanChanges(false);
    else if (a === 'fixFolder') { if (FI && FI.ok) fixFolder({ cfg: !FI.cfgOk, saves: FI.saves.filter((x) => x.ok === false).map((x) => x.name) }); }
    else if (a === 'reload') load(EXE);
    else if (a === 'themeDark') setTheme('dark');
    else if (a === 'themeLight') setTheme('light');
    else if (a === 'langEn') setLang('en');
    else if (a === 'langEl') setLang('el');
    else if (a === 'about') { const i = await window.api.info(); box(t('about'), t('aboutText').replace('%v', i.version.replace(/\.0$/, '')), [t('ok')]); }
  });
  render();
  if (MODE === 'patch' && s.lastExe) { try { await load(s.lastExe); } catch (e) { /* ignore */ } }
}
init();
