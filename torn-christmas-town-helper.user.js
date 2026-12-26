// ==UserScript==
// @name         Torn Christmas Town Helper
// @namespace    torn-ct-helper
// @version      1.17.2.202612252235
// @description  Christmas Town companion: highlights + labels gifts/chests/keys/NPCs, found-items banner above the map, draggable floating panel, nearby list with direction arrows, daily minigame + coupon checklist, minigame helpers (Word Fixer, Hangman, Garland, Wreath, Snowball Shooter, Santa Claws), loot tracker with values (from the Torn API or from item market pages you open), and a what-to-do guide.
// @match        https://www.torn.com/christmas_town.php*
// @match        https://www.torn.com/page.php?sid=ItemMarket*
// @run-at       document-start
// @grant        none
// @author       Garrincha [539752]
// @license      MIT
// @updateURL   https://raw.githubusercontent.com/Garrincha159/torn-phone-scripts/main/torn-christmas-town-helper.user.js
// @downloadURL https://raw.githubusercontent.com/Garrincha159/torn-phone-scripts/main/torn-christmas-town-helper.user.js
// ==/UserScript==

/*
 * Credits: based on MrSamooka's "Torn Christmas Town Helper" (greasyfork.org/scripts/611809, MIT License).
 * Extended by Garrincha [539752] with Claude (Anthropic).
 *
 * How it works:
 *  - It only READS the responses Torn already sends to the Christmas Town page
 *    (initMap / move / miniGameAction / openChest). It never sends a request to Torn,
 *    never moves, never opens chests and never plays a move for you.
 *  - Minigame helpers only change what you SEE (answers, highlighted tiles, hidden decoys),
 *    with one exception: the Christmas Wreath guard (Settings → Minigame helpers, on by default)
 *    STOPS your own clicks on the wreath background from reaching the game until all 42
 *    ornaments are found (then it blocks nothing). It never creates a click; Alt-click goes through.
 *    Nothing is ever typed or clicked for you. (There's deliberately no Typocalypse
 *    auto-type, to stay within Torn's scripting rules.)
 *  - Stats, sessions and the event log are kept in this browser's localStorage only; CSV/JSON
 *    exports are local downloads (the API key is never included).
 *  - The only outside request is to api.torn.com, and only if you paste an API key in
 *    Settings and press "Load prices" (a Public-level key is enough).
 *  - Without an API key: when YOU open an item on the Item Market, the helper reads the listings Torn already
 *    sends to that page and saves the item's value (Torn's market value) (same read-only hook; it sends nothing, clicks nothing).
 *    The Loot tab lists the items you still need to look up, with a link to each.
 *  - Everything is stored in this browser's localStorage.
 *
 * Minigame assist ideas (Garland, Wreath, Snowball, Santa Claws image list)
 * come from Hardy's "Christmas Town Helper" (sid-the-sloth1/torn-qol-scripts).
 *
 * 1.17.2
 *  - Combination dial preset fixed: Torn's dials keep their slides in a list the helper couldn't read, so the
 *    preset stopped before turning anything. It now turns each dial (Swiper wheel, looped 1–9) and checks
 *    0.8 s later that the dial shows the suggested number (logged as "comboPresetCheck").
 *
 * 1.17.1
 *  - Combination chest dial recorder (debug log): when a lock opens, the log keeps the dials' HTML, what controls
 *    them, and everything that changes or is clicked/dragged/scrolled on them for the next ~2 minutes, so the
 *    dial preset can be fixed for Torn's rotating dials. Turn one dial, then Settings → Export debug log.
 *
 * 1.17.0
 *  - The route stays put while you follow it: each step on the line just "eats" the part you walked. It's only
 *    planned again when you step off it, a new gift/key/chest appears (or one disappears), or a wall turns up on
 *    the way. Reaching a stop moves on to the next leg without re-planning.
 *  - Routes go over new ground: tiles you walked this session cost a little extra, and a later leg avoids the
 *    tiles of an earlier one, so it doesn't go to a spot and come back the same way (same step count where the
 *    map allows, otherwise a short detour).
 *
 * 1.16.0
 *  - Real walls from Torn: every map reply carries "currentBlocking", which of the 8 moves from your tile are
 *    blocked. Each step now records those as definite walls (and the open ones as definitely open), so the route
 *    goes around fences, houses and road blocks you've walked next to, with no guessing. Object types are also
 *    learned from it (blocked next to you / open next to you), so obstacles become definite much faster.
 *  - Better first guesses for objects never walked next to: houses ("Housing …"), fences, grottos, jail walls.
 *
 * 1.15.1
 *  - Christmas Wreath: once all 42 ornaments are found, the wreath picture comes back (the "hide the wreath" assist
 *    is undone) so you can end the game fast by missing on purpose; nothing is blocked any more.
 *
 * 1.15.0
 *  - Walls are tile EDGES, not tiles: a blocked step blocks only that move (the border between the two tiles, or that
 *    diagonal), so you can still go round a corner diagonally where straight moves are blocked. Old blocked tiles
 *    are kept as "avoid if possible". A move Torn answers without a position also counts as blocked. The map
 *    preview and mini-map draw walls as red lines on the tile borders.
 *  - 📅 Daily route (Nearby tab): the once-a-day places (Spin the Wheel, Pick a Present, where you met Santa) and the
 *    minigames you usually play (played on 2+ days), remembered where you played them, on every map. With it on,
 *    the route visits the ones you haven't done today on the map you're on (gifts in view still come first; it
 *    goes before the sweep) and lists the ones on other maps.
 *  - Combination chests: once the dials appear (and after each try), the helper turns them to the suggested code
 *    once (Settings: on). You can still turn them yourself; it never presses UNLOCK or anything else.
 *  - Debug log: records the full list of fields Torn sends with each map (to find how Torn marks blocked sides).
 *
 * 1.14.2
 *  - Fix: the map preview tab stayed empty (Torn's security policy blocks scripts written into a new tab). The preview
 *    now opens as its own torn.com page (christmas_town.php?tctmap=1) drawn by the helper itself: it reads the saved
 *    maps directly and gets the live map (you, items, route, sweep) from your Christmas Town tab every 1.5 s, and it
 *    keeps working when that tab reloads or changes map. It only reads; it never changes your saved data.
 *
 * 1.14.1
 *  - Routes favour diagonal steps: a diagonal costs the same one step but uncovers a new row AND column of the map, so
 *    among equally short paths the route now picks the one with the most diagonals, in long straight runs
 *    (zig-zags like ↗5 ↘5 instead of →10 where the map allows), for the same step count and more ground seen.
 *    Applies to the gift/chest route and the sweep loop.
 *
 * 1.14.0
 *  - 🔁 Sweep route per map (Nearby tab): a loop over the ground you've walked, planned to see the most new area per
 *    step (view range learned from how far away items show up) and weighted towards the 10×10 blocks where loot
 *    showed up before; ordered for the shortest walk and routed around known obstacles. Pick a loop length
 *    (~150–600 steps). While it's on and nothing is in view, the route line leads to the next sweep points and
 *    moves on as you reach them; anything to pick up still comes first. Shown in the map preview too.
 *
 * 1.13.1
 *  - 🗺 Map preview in a new tab (button on the banner, the route box and Stats): everything the helper has learned
 *    about each map, drawn tile by tile and updated live while you walk: walked tiles, blocked steps, learned and
 *    likely obstacles (with the object type and why), loot spots, what's in view, you and the route. Pick any map
 *    you've visited, zoom with the wheel, drag to pan, hover a tile for details. Includes the object-type table
 *    (blocks / doesn't block / guess) so you can see what the script is concluding.
 *  - Obstacles are remembered per map (not just for the current page view), so a map you come back to starts
 *    with its obstacles already known.
 *
 * 1.13.0
 *  - Maps are mapped as you play: tiles you've walked (per map) are known to be open, and the map's own objects
 *    (walls, buildings, trees, road blocks, …) that Torn sends are learned as obstacles: every blocked step teaches
 *    which object types block, every step onto an object teaches which don't. The route goes around them and
 *    prefers paths you've already walked; unknown tiles cost a little more.
 *  - The route line on the game map shows much more often: the map scale is remembered per map, so one gift or
 *    chest in view is enough to place it (it needed two before).
 *  - Mini-map: walked tiles, learned obstacles and where loot has shown up on this map (gold squares, brighter =
 *    more loot per step) are drawn under the route.
 *
 * 1.12.5
 *  - Opening a gold/silver/bronze chest uses up the key at once: the key count drops, the chest leaves the map list
 *    and route, and chests you no longer have a key for stop being highlighted, without a page refresh.
 *
 * 1.12.4
 *  - Session line: "🎒 Batch N finds" is replaced by "N finds this session" (gifts + keys + combination chests,
 *    with the split on hover). Batches are still tracked in the background for the cooldown warning.
 *
 * 1.12.3
 *  - Minigame prizes are not finds: they don't reset the dry-spell clock, batch, cooldown or "usual gap", and they
 *    don't score loot spots. A "You find …" for a prize you just won in a minigame isn't counted twice in Loot.
 *    (Trying a combination chest still counts as a find.)
 *  - Dark mode: minigame names (and other table text) were picking up Torn's dark table colour; panel text now
 *    always uses the theme's colours.
 *
 * 1.12.2
 *  - Map changes keep the step count, "since last find", batch and dry-spell warning: if Christmas Town is open in
 *    another tab (or an old tab is still around), the newest data wins instead of an older copy overwriting it.
 *  - The dry-spell / cooldown warning wraps as normal text instead of breaking into columns.
 *
 * 1.12.1
 *  - Sessions carry over when you change maps: a map change (loading a new map) never starts a new session as long
 *    as you come back within 30 min, and minigames, chests and map loads count as activity, so time spent in them
 *    or picking the next map isn't treated as a break. Session time, steps, batch and "since last find" continue.
 *  - Fix: plain steps were only saved when something else changed, so a map change/reload could lose the session's
 *    latest steps and start a new one. Steps now save within 2 s, and everything is saved when the page is left.
 *
 * 1.12.0
 *  - Better contrast in dark and light mode: the panel and banner follow Torn's dark/light mode (or Settings → Theme),
 *    all text meets 4.5:1 contrast, and item/chest/NPC names written in their highlight colour are darkened or
 *    lightened automatically so they stay readable on either background (map highlights keep your colours).
 *
 * 1.11.1
 *  - Item Market: saves the item's VALUE (Torn's market value, shown on the item's info), not the lowest listing.
 *    Read from the data Torn sends, or from the item info on screen ("Value: $…").
 *
 * 1.11.0
 *  - Item Market prices as an alternative to the API: open an item on the Item Market and its lowest listed price
 *    is saved (a small note on that page confirms it). Loot tab: value uses the market price when there is one
 *    (else the API's), and "Still to look up" lists your loot items with no market price (or older than 2 days),
 *    each linking to its Item Market page.
 *
 * 1.10.4
 *  - Torn's rules: your finds are presents, keys and combination chests (only you see them); gold/silver/bronze
 *    chests are shared and never count. Loot comes in batches capped by a cooldown: the helper now counts finds per
 *    batch, learns your usual batch size, and warns as soon as you reach it. The cooldown warning says walking
 *    won't bring loot back sooner: leave, do crimes, come back in ~X (learned from your own cooldowns).
 *
 * 1.10.3
 *  - Trying a combination chest counts as a find (once per chest: a reopened chest that resumes from its last
 *    combination is not counted again), so it ends a dry spell and scores the loot spot like a gift or a key.
 *
 * 1.10.2
 *  - Opening a chest no longer counts as a find for the dry-spell clock, cooldowns or loot spots (only map pickups:
 *    gifts and keys). It still counts in the chest stats.
 *
 * 1.10.1
 *  - The loot cooldown can end while you walk: every long dry spell (≥ 2× your usual gap) is recorded when a find
 *    ends it (minutes + steps). The "capped" warning shows how long loot usually took to come back (median of your
 *    past dry spells) and roughly how long is left; "✅ Loot is back after …" when it ends. Stats → Cooldowns.
 *
 * 1.10.0
 *  - Dry-spell warning based on YOUR find rate (finds = gifts/keys picked up, per 100 steps over recent days):
 *    at ~2× your usual gap between finds → "try a different area" with an arrow towards the part of the map you've
 *    walked least this session; at ~4× → "probably capped: take a break / come back after the daily reset".
 *  - Banner line: session time + steps, and time + steps since your last find (also on the Today tab).
 *  - Loot spots: per map, 10×10-tile blocks with how much loot (gifts, keys, combination chests) showed up per 100 steps
 *    you walked there. The warnings suggest the best blocks you haven't walked this session (map + coordinates);
 *    Stats → Loot spots lists them. Seeded from the event log you already have.
 *
 * 1.9.8  (from a debug log)
 *  - Spin the Wheel ("gameSpinTheWheel"), Present Pick ("gamePYPresent"), Christmas Wreath and Santa Claws send no
 *    "start" request, only "complete": games are now marked played from "complete" too, so the wheel / present
 *    once-a-day ticks and their checklist rows work.
 *  - "Won" = Torn gave a Prize Coupon (prize category "coupon"), instead of guessing from any prize or message.
 *  - Wreath guard starts from Torn's own "Found N ornaments" header (that game has no start request).
 *  - Debug log also keeps map replies that carry a cell event / minigame, to learn how tent games begin.
 *
 * 1.9.7
 *  - Wreath guard takes the ornament count from Torn's own header ("Found 42 ornaments") instead of counting
 *    clicks, so it stops blocking as soon as Torn says all 42 are found.
 *
 * 1.9.6
 *  - NPCs: only those that matter for gifts or damage are marked: Santa (until you've met him today) and the Grinch.
 *    Other NPCs (player-map penguins, cops, dogs…) get no ring/label and don't show in the banner or Nearby;
 *    their names are written to the debug log so harmful ones can be added.
 *  - Santa disappears from the map highlights, banner and Nearby once met today (back after the daily reset).
 *
 * 1.9.5
 *  - Combination chest reads Torn's real format (from a debug log): guess = request result.combination,
 *    colours = reply check [0 not in code, 1 wrong position, 2 right position], attempts used = reply attempt,
 *    opened = reply success. Reopened chests resume from lastCombination. On screen the dials are swiper wheels
 *    (digit = active slide, colour = overlay wrong / exist / correct); badges go on the dials.
 *
 * 1.9.4
 *  - Combination solver closes by itself: ~3 s after the chest opens, ~4 s after the last attempt fails, and at once
 *    when the lock screen goes away or you step on the map. Opened by hand with 🔢 = stays until you close it.
 *
 * 1.9.3
 *  - Combination solver box: the suggestion is now the first, big line ("Next: 456" / "The code is 651"); the
 *    guesses + colours it read sit below it. Manual entry is hidden behind ✎ (only needed if reading fails).
 *
 * 1.9.2
 *  - Combination lock: each tile that has to change gets a badge with the digit to set (e.g. →6); tiles already
 *    right get a green outline. Display only: you turn the dials and press UNLOCK yourself.
 *
 * 1.9.1
 *  - Fix: Torn runs combination chests as a minigame ("gameCombinationChest"). The solver now opens on it instead
 *    of a generic "Good luck!" box, it no longer counts as a coupon game, isn't marked won when it starts, and the
 *    chest's prize list isn't recorded as loot until you actually open it.
 *  - Solver reads each guess and its colours by itself: from Torn's reply when it can, otherwise from the lock on
 *    screen (digits + tile colours + "N attempts remaining"). You can still tap a digit to correct a colour.
 *  - The box goes to the top of the screen when the map isn't on the page.
 *  - Debug recorder: keeps the last 150 Christmas Town requests/replies and lock-screen snapshots in this browser;
 *    Settings → Data → "Export debug log" to send it if something is misread. Christmas Town only, no API key.
 *
 * 1.9.0  (rules from Torn's 2026 Christmas Town announcement)
 *  - Best route: through the gifts, keys, combination chests and chests you hold a key for, around walls the helper has
 *    learned (a step that doesn't move you marks that tile as blocked). Shared chests are taken early. Shown as a
 *    mini-map + directions in the banner, and as a line on the real map when it can be lined up.
 *  - Chests you have no key for are hidden everywhere (banner, Nearby, counts, beep), not just un-ringed.
 *  - Loot cooldown: after 120 steps with nothing new in view the banner says you're probably on cooldown.
 *  - Snowglobe maps (+50% loot) recognised by name and marked 🌐 in Stats; hint when you're on a map without one.
 *  - Spawn bonus counts every inventory item with an item-spawn modifier (snowglobes as well as ornaments).
 *  - Santa's daily present is noted next to "met". Bucks from Santa/chests/wheel are added too.
 *  - Hazard teleports (slime, icy lake → medical tent) and blocked steps don't count as steps.
 *  - Event end shown in the clock line (Dec 31, your event start time, 16:00 TCT by default; Settings).
 *  - Guide: cooldown (not a daily cap), missed presents come back, shared vs personal chests, coupons are best
 *    exchanged together on the last day at 77,48, speed ornaments at 123,63, hats only from coupon games.
 *
 * 1.8.2
 *  - The version is always shown: in the panel header (also when minimized) and on the drawer pull-tab.
 *
 * 1.8.1
 *  - Combination chests: digits never repeat (504 possible codes); the repeat setting is gone. 🟨 = digit is in the
 *    code but in the wrong position, 🟩 = right position, ⬛ = not in the code. Opens 95.6% of chests within 4 tries.
 *
 * 1.8.0
 *  - Combination chest solver (3 digits 1–9, 4 tries): opens above the map when you stand on a combination chest
 *    (or via the 🔢 button). Start with 123, tap each digit to the colour Torn showed (⬛ not in code,
 *    🟨 in the code / wrong position, 🟩 right position), and it lists the codes still possible and the next guess that leaves the
 *    fewest in the worst case. Since 1.15 it can also turn the dials to the suggestion once (setting); you press UNLOCK.
 *
 * 1.7.1
 *  - Wreath guard: once all 42 ornaments are found, no click is blocked any more.
 *  - Auto-update from GitHub (Garrincha159/torn-phone-scripts) instead of Greasy Fork.
 *
 * 1.7.0
 *  - Today: "Once a day" first, "Prize coupons" second. Every Today section folds (click its title); Once a day folds
 *    itself at 3/3 and Prize coupons at 5/5 (a fold you set by hand wins for the rest of the day).
 *  - Resize the panel by dragging any edge or corner (drawer: its left edge). Double-click an edge to reset the size.
 *  - Stats → Sessions: every walking session (a 10-min break ends one) with its length, the break before it and
 *    gifts / combination chests per 100 steps; compares short vs long sessions and short vs long breaks
 *    (first 200 steps after the break). Sessions CSV.
 *
 * 1.6.0
 *  - Navigation rail on the right of the panel: the 6 tabs plus a jump link to every part of the open tab,
 *    highlighted as you scroll. Visible scrollbars.
 *  - Window buttons in the header: – minimize, □ maximize (big centred window; Esc restores),
 *    ⇥ drawer on the right edge of the screen (pull-tab opens/closes it), ⌂ back to the corner.
 *
 * 1.5.0
 *  - Gold/silver/bronze chests get no ring and no label at all unless you hold the matching key (keys not read yet = no key).
 *    Keys are read from inventory by name, type or picture, and keys you pick up count straight away.
 *  - Dark-mode colours: brighter, more distinct ring colours, and labels as dark pills with coloured text + border.
 *    Clearer labels (GOLD / SILVER / BRONZE / COMBO, 🔑 G/S/B). Old default colours are upgraded; custom ones are kept.
 *  - Stats → "Does it slow down?": spawn rates by steps walked today (200-step blocks) and by minutes into the
 *    session (10-min blocks), with early-vs-late verdicts for gifts, combination chests, all chests and finds.
 *    Fatigue CSV export.
 *
 * 1.4.0
 *  - Stats tab: steps, active walking time, items that came into view (gifts/keys/chests) and finds, per map
 *    and per TCT hour, normalised per 100 steps, with "best map / best hour" hints and CSV export
 *    (aggregates by day × map × hour, plus an event log of every sighting/find with time, map and tile).
 *
 * 1.3.0
 *  - Chests only get a ring when you hold the matching key (gold/silver/bronze). Combination chests unchanged.
 *    Chests you can't open still get their label, dimmed. Toggle in Settings.
 *  - Christmas Bucks + speed ornaments: read from the Gift shop page (balance, OWNED/BUY), from your inventory
 *    and from bucks prizes. Shows what you own, the next one and how many bucks to go (panel, banner, header).
 *  - Prize coupons: when Torn shows "x / 5 received today" (minigame screens), that number is used, plus any
 *    wins after it.
 *
 * 1.2.4
 *  - "Found …" chip shows for 3 s only.
 *  - Santa counts as met only when the banner shows him at 0 steps (same tile), not from messages.
 *
 * 1.2.3
 *  - Christmas Wreath guard: counts ornaments (x / 42), blocks clicks on the background (they cost time),
 *    and once all 42 are found blocks every click on the board. Hold Alt to click through. Toggle in Settings.
 *
 * 1.2.2
 *  - Fix: the Santa Claws minigame prompt ("Play Santa Claws? … Spot all Santas…") no longer counts as meeting Santa
 *    (a wrong "met" saved from that prompt is cleared automatically).
 *  - "Once a day" tracker: Santa, Spin the Wheel and Pick a Present, each shown done/not done in the banner,
 *    the panel header and the Today tab (tap a row to fix by hand).
 *
 * 1.2.1
 *  - The banner above the map always keeps its space (shows "nothing in view" instead of disappearing).
 *  - Daily "Met Santa" stat: detected from Torn's map messages (or standing on Santa's tile), shown in the
 *    banner, the panel header and the Today tab (tap it there to fix by hand).
 *
 * 1.2.0
 *  - Panel floats: drag it by the red header (mouse or touch); ⌂ docks it back. Position is remembered.
 *  - Found-items banner above the map (like the Word Fixer answer): every chest/key/gift/NPC in view,
 *    with distance, direction arrow and whether you hold the matching key. Can also be pinned to the top of the screen.
 *  - Better identification: chest/key metal read from the file name, gifts named from their item id
 *    (with prices loaded), NPCs from the map data, finds named from Torn's "You find…" message.
 *    Small labels over each item on the map + hover tooltip.
 *  - Faster: only the 4 relevant responses are parsed, the map observer watches only the map,
 *    items are re-classified only when their picture changes, word lookups are indexed,
 *    and the panel/banner only touch the DOM when their content actually changes.
 */
(function () {
  "use strict";
  if (window.__tctLoaded) return;
  window.__tctLoaded = true;
  if (!/christmas_town\.php/i.test(location.pathname)) { marketReader(); return; }
  // ?tctmap=1: this tab is the map preview, not a game tab (stop loading Torn's page, read-only, no hooks).
  const PREVIEW = /[?&]tctmap\b/i.test(location.search);
  if (PREVIEW) { try { window.stop(); } catch (e) { /* */ } }

  const VERSION = "1.17.2";
  // The installed version as the script manager sees it (includes the publish build stamp, e.g. 1.8.2.202612201740).
  const SHOWN_VERSION = (() => { try { return (GM_info && GM_info.script && GM_info.script.version) || VERSION; } catch (e) { return VERSION; } })();
  const LS_KEY = "tctHelper.v1";
  const KEEP_DAYS = 45;

  // ============================== data ==============================

  // Christmas words seen in Hangman / Word Fixer. Add missing ones in Settings → Extra words.
  const BASE_WORDS = [
    "elf", "eve", "fir", "ham", "icy", "ivy", "joy", "pie", "toy", "card", "coal", "gift", "give", "gold", "hope",
    "list", "love", "nice", "noel", "sled", "snow", "star", "tree", "wish", "wrap", "xmas", "yule", "angel", "bells",
    "bonus", "candy", "cider", "elves", "goose", "happy", "holly", "jesus", "jolly", "kings", "merry", "myrrh", "party",
    "scarf", "skate", "snowy", "socks", "visit", "candle", "carols", "cookie", "creche", "eggnog", "family", "frosty",
    "icicle", "joyful", "lights", "manger", "parade", "season", "sleigh", "spirit", "tinsel", "turkey", "unwrap",
    "winter", "wonder", "wreath", "charity", "chimney", "festive", "holiday", "krampus", "mittens", "naughty",
    "package", "pageant", "rejoice", "rudolph", "scrooge", "snowman", "sweater", "tidings", "wassail", "blizzard",
    "firewood", "goodwill", "nativity", "presents", "pinecone", "reindeer", "shopping", "snowball", "stocking",
    "toboggan", "trimming", "vacation", "workshop", "yuletide", "chestnuts", "christmas", "fireplace", "fruitcake",
    "greetings", "mistletoe", "ornaments", "partridge", "snowflake", "sugarplum", "tradition", "decoration",
    "nutcracker", "gingerbread", "frankincense", "advent", "bauble", "baubles", "carol", "chill", "cocoa", "december",
    "feast", "frost", "garland", "gifts", "glove", "gloves", "grinch", "icing", "jingle", "lantern", "nick", "north",
    "pudding", "ribbon", "santa", "sleighbells", "snowmen", "stockings", "sugar", "wrapping", "yeti",
    "candy cane", "ice skates", "jack frost", "mince pie", "north pole", "saint nick", "wise men", "yule log",
    "holly and ivy", "christmas tree", "father christmas", "santa claus", "silent night", "snow angel",
  ];

  // Minigames: key → display name + tip. Keys are matched loosely against the gameType
  // Torn sends (e.g. "gameWordFixer" → "wordfixer"). `assist` = has a toggle in Settings.
  const GAMES = [
    { key: "wordfixer", name: "Word Fixer", assist: "Show the unscrambled answer", tip: "Unscramble a Christmas word. The helper shows the answer above the map." },
    { key: "hangman", name: "Hangman", assist: "Show possible words + best letters", tip: "The helper narrows the word list and gives the odds for each letter." },
    { key: "garland", name: "Garland Assemble", assist: "Solve it and mark tiles to click", tip: "Click each tile marked with a number that many times (once per click). Go slowly." },
    { key: "typocalypse", name: "Typocalypse", tip: "Type the falling words yourself, lowest one first. Short words are quick wins." },
    { key: "wreath", name: "Christmas Wreath", assist: "Hide the wreath image so decorations stand out", tip: "Click the decorations before the timer runs out. Sweep in one direction." },
    { key: "gingerbread", name: "Gingerbread Men", tip: "Catch falling cookies in the basket. Stay near the middle and move late." },
    { key: "snowball", name: "Snowball Shooter", assist: "Hide Santa targets (only the Grinch is left)", tip: "Hit the Grinch. With the helper on, anything you can see is safe to hit." },
    { key: "santaclaw", name: "Santa Claws", assist: "Hide the decoy pictures", tip: "With the helper on, the decoys are hidden. Pick what's left." },
    { key: "present", name: "Present Pick", tip: "Pure luck. Fine as a 5th game if you have no better option." },
    { key: "wheel", name: "Spin the Wheel", once: true, tip: "Once a day. Not one of the coupon minigames." },
    { key: "combinationchest", name: "Combination chest", notCoupon: true, tip: "3 different digits 1–9, 4 tries. Start with 123." },
  ];
  const GAME_BY_KEY = Object.fromEntries(GAMES.map((g) => [g.key, g]));
  const COUPON_GAMES = GAMES.filter((g) => !g.once && !g.notCoupon);

  // Things you can do once a day. "present"/"wheel" also count as done when their minigame was played.
  const SPECIALS = [
    { k: "santa", icon: "🎅", name: "Santa", done: "met", todo: "not met" },
    { k: "wheel", icon: "🎡", name: "Spin the Wheel", done: "spun", todo: "not spun" },
    { k: "present", icon: "🎁", name: "Pick a Present", done: "picked", todo: "not picked" },
  ];
  // Minigame offers/prompts that mention Santa but are not meeting him.
  const NOT_SANTA = /santa claws|spot all santas|play [^?]*\?|win to claim|prize coupon|received today/i;
  const COUPONS_PER_DAY = 5;
  // Gift shop speed ornaments (+5% walk speed each), cheapest first.
  const SPEED_ORNAMENTS = [
    { name: "Snowshoes", cost: 30 }, { name: "Skis", cost: 85 }, { name: "Snowboard", cost: 120 },
    { name: "Sleigh", cost: 270 }, { name: "Snowmobile", cost: 495 },
  ];
  const FLASH_MS = 3000;
  // Maps awarded a Snowglobe (+50% loot chance), from Torn's 2026 announcement. Matched by name.
  const SNOWGLOBE_MAPS = ["christmas town", "tinseltown", "christmas mountain", "rickmas torn", "police navidad", "goblin king quest",
    "winter in gatlin", "holiday terror", "kiss my festivus", "chedburn towers", "pokemon ct", "kidnapped santa", "among us in torn",
    "doggoquest", "long way from home", "stanley hotel", "maltese snow globe", "christmystery town", "legend of torn"];
  function isSnowglobeMap(name) {
    const n = String(name || "").toLowerCase().replace(/\s+/g, " ").trim();
    if (!n) return null;
    return SNOWGLOBE_MAPS.some((g) => (g === "christmas town" ? n === g : n.startsWith(g)));
  }
  const COOLDOWN_STEPS = 120; // this many steps with nothing new in view = probably on the loot cooldown // how long the "Found …" / "done today" chips stay

  // Santa Claws: start of the data-URL for decoy pictures (hidden when the assist is on).
  const CLAWS_PREFIX = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGQAAABkCAMAAABHPGVmAAA";
  const CLAWS_DECOYS = [
    "DAFBMVEUAAADuy", "DAFBMVEUAAADu4", "DAFBMVEUAAADms", "DAFBMVEUAAADjr", "DAFBMVEUAAADj4", "DAFBMVEUAAADSx", "DAFBMVEUAAADPy", "DAFBMVEUAAADOx",
    "DAFBMVEUAAADLx", "DAFBMVEUAAADKq", "DAFBMVEUAAADCS", "DAFBMVEUAAAD03", "DAFBMVEUAAACun", "DAFBMVEUAAACnk", "DAFBMVEUAAACmg", "DAFBMVEUAAACSe",
    "DAFBMVEUAAACGL", "DAFBMVEUAAAC1U", "DAFBMVEUAAAC0w", "DAFBMVEUAAAByX", "DAFBMVEUAAABsX", "DAFBMVEUAAAB7g", "CzVBMVEUAAACTM", "C9FBMVEUAAADlw",
    "C9FBMVEUAAAD67", "C9FBMVEUAAACnR", "C91BMVEUAAADy2", "C91BMVEUAAADrw", "C91BMVEUAAADlt", "C91BMVEUAAADl5", "C91BMVEUAAADgp", "C91BMVEUAAADgo",
    "C91BMVEUAAADak", "C91BMVEUAAADKx", "C91BMVEUAAADJn", "C91BMVEUAAAD9+", "C91BMVEUAAAD57", "C91BMVEUAAAD16", "C91BMVEUAAAClR", "C91BMVEUAAACdN",
    "C91BMVEUAAAC0R", "C91BMVEUAAABxW", "C8VBMVEUAAADKe", "C8VBMVEUAAADKc", "C7lBMVEUAAACXN", "C/VBMVEUAAADy1", "C/VBMVEUAAADw7", "C/VBMVEUAAADvz",
    "C/VBMVEUAAADu6", "C/VBMVEUAAADsx", "C/VBMVEUAAADrx", "C/VBMVEUAAADr1", "C/VBMVEUAAADpv", "C/VBMVEUAAADnt", "C/VBMVEUAAADe6", "C/VBMVEUAAADc2",
    "C/VBMVEUAAADVg", "C/VBMVEUAAADOv", "C/VBMVEUAAADLh", "C/VBMVEUAAADFV", "C/VBMVEUAAADEx", "C/VBMVEUAAAD68", "C/VBMVEUAAAD28", "C/VBMVEUAAACup",
    "C/VBMVEUAAACQN", "C/VBMVEUAAAC0p", "C/VBMVEUAAAC0l", "C/VBMVEUAAABsX", "C/VBMVEUAAABpe", "C/VBMVEUAAAB2V", "C/VBMVEUAAAB/e", "C+lBMVEUAAADy1",
    "C+lBMVEUAAADt5", "C+lBMVEUAAADj4", "C+lBMVEUAAADf0", "C+lBMVEUAAADcr", "C+lBMVEUAAADal", "C+lBMVEUAAADLv", "C+lBMVEUAAADJx", "C+lBMVEUAAAD9+",
    "C+lBMVEUAAACnl", "C+lBMVEUAAACWM", "C+lBMVEUAAACMh", "C+lBMVEUAAAC+Y",
  ];

  const HL_TYPES = [
    { k: "gold", label: "Gold chests", color: "#ffcc33" },
    { k: "silver", label: "Silver chests", color: "#e6f0f5" },
    { k: "combo", label: "Combination chests", color: "#d49bff" },
    { k: "bronze", label: "Bronze chests", color: "#ff9f5a" },
    { k: "key", label: "Keys", color: "#4fd8ff" },
    { k: "item", label: "Gifts / items", color: "#7cf08a" },
    { k: "santa", label: "Santa", color: "#ff7a1a" },
    { k: "npc", label: "Grinch", color: "#ff4d6d" },
  ];
  // Pre-1.5 defaults → upgraded to the dark-mode ones (a colour you picked yourself is left alone).
  const OLD_DEFAULT_COLORS = { gold: "#ffd54a", silver: "#cfd8dc", combo: "#c58bff", bronze: "#d7975b", key: "#7fdcff", item: "#a5e59c", santa: "#ff6200", npc: "#ff3b3b" };
  const HL_DEFAULT_COLOR = Object.fromEntries(HL_TYPES.map((t) => [t.k, t.color]));
  const ICON = { gold: "📦", silver: "📦", bronze: "📦", combo: "🔢", key: "🔑", item: "🎁", santa: "🎅", npc: "👹", sweep: "📍", daily: "📅" };
  const ARROWS = ["→", "↗", "↑", "↖", "←", "↙", "↓", "↘"];

  // ============================== storage ==============================

  const DEFAULTS = {
    settings: {
      highlight: true,
      labels: true,            // small text label over each item on the map
      keyedOnly: true,         // hide gold/silver/bronze chests unless you hold the matching key
      route: true,             // best route + mini-map in the banner
      routeOverlay: true,      // draw the route on the real map when it can be lined up
      eventStart: "16:00",     // your Christmas Town start time (TCT); CT closes Dec 31 at this time
      banner: true,            // found-items banner above the map
      bannerPos: "map",        // "map" (above the map) | "top" (pinned to top of screen)
      bannerMax: 8,
      hl: Object.fromEntries(HL_TYPES.map((t) => [t.k, true])),
      colors: { ...HL_DEFAULT_COLOR },
      games: Object.fromEntries(GAMES.filter((g) => g.assist).map((g) => [g.key, true])),
      clearVignette: true,
      theme: "auto",        // panel/banner colours: "auto" (follow Torn's dark/light mode), "dark" or "light"
      wreathGuard: true,    // Christmas Wreath: count ornaments + block misclicks
      comboSolver: true,    // combination chest solver above the map
      comboPreset: true,    // turn the dials to the suggested code once (never presses UNLOCK)
      chirp: false,
      chirpFor: "chests",   // "chests" (chests + keys) | "any"
      apiKey: "",
    },
    days: {},          // "YYYY-MM-DD" (TCT) → { games:{key:{played,won}}, loot:{k:n}, steps, finds }
    loot: {},          // k → { name, id, n }   (whole event)
    customWords: "",
    itemDb: null,      // id → [name, marketValue]
    itemDbAt: 0,
    shop: { bucks: null, bucksAt: 0, owned: null, ownedAt: 0 }, // Christmas Bucks + speed ornaments owned (costs)
    walls: {},         // mapKey → ["x,y", …] (old, before 1.15) tiles learned to be blocked: now "avoid if possible"
    open: {},          // mapKey → "x,y;…" tiles Torn's currentBlocking said you can step onto
    edges: {},         // mapKey → ["x1,y1|x2,y2", …] moves learned to be blocked (tile borders / diagonals)
    places: {},        // mapKey → { gameKey|"santa": { x, y, n, days: [YYYY-MM-DD…] } } where you play minigames / meet Santa
    walked: {},        // mapKey → "x,y;x,y;…" tiles you've stood on (known open)
    objTypes: {},      // map object type → { b: blocked steps on it, w: steps onto it, c: category, l: layer }
    objs: {},          // mapKey → "type,x,y,w,h;…" map objects that may block (not ground), to know obstacles on return
    stats: { maps: {}, days: {}, log: [], spots: {} }, // spots: mapKey → "bx,by" → {steps, seen, finds}; maps: key → name; days: day → {maps, hours, mh}; log: [ts, map, event, kind, x, y]
    ui: { collapsed: false, tab: "today", lootView: "today", statsView: "today", pos: null, ySign: 1, mode: "float", max: false, sideOpen: true },
  };
  const store = loadStore();
  for (const [k, old] of Object.entries(OLD_DEFAULT_COLORS)) {
    if (String(store.settings.colors[k] || "").toLowerCase() === old) store.settings.colors[k] = HL_DEFAULT_COLOR[k];
  }
  for (const day of Object.values(store.days)) {
    if (day && day.santa) {
      const ok = !(day.santa.how === "message" && NOT_SANTA.test(day.santa.msg || ""));
      if (ok) (day.special || (day.special = {})).santa = day.santa;
      delete day.santa;
    }
    if (day && day.special && day.special.santa && day.special.santa.how === "message") delete day.special.santa;
  }

  function loadStore() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem(LS_KEY) || "{}") || {}; } catch (e) { s = {}; }
    const ss = s.settings || {};
    const days = s.days || {};
    // Drop old days so the stored blob doesn't grow forever (whole-event loot is kept in `loot`).
    const dk = Object.keys(days).sort();
    for (const k of dk.slice(0, Math.max(0, dk.length - KEEP_DAYS))) delete days[k];
    return {
      ...DEFAULTS, ...s,
      settings: {
        ...DEFAULTS.settings, ...ss,
        hl: { ...DEFAULTS.settings.hl, ...(ss.hl || {}) },
        colors: { ...DEFAULTS.settings.colors, ...(ss.colors || {}) },
        games: { ...DEFAULTS.settings.games, ...(ss.games || {}) },
      },
      ui: { ...DEFAULTS.ui, ...(s.ui || {}) },
      days, loot: s.loot || {},
      shop: { ...DEFAULTS.shop, ...(s.shop || {}) },
      walls: s.walls || {},
      stats: pruneStats({ maps: {}, days: {}, log: [], ...(s.stats || {}) }),
    };
  }
  function pruneStats(st) {
    if (!st.spots || typeof st.spots !== "object") st.spots = {};
    const dk = Object.keys(st.days || {}).sort();
    for (const k of dk.slice(0, Math.max(0, dk.length - KEEP_DAYS))) delete st.days[k];
    if (!Array.isArray(st.log)) st.log = [];
    return st;
  }
  // Saves are batched (250 ms after the last change, but never more than 2 s while you keep walking) and
  // flushed when the page is left, so a map change / reload never loses the current session.
  let saveTimer = 0, saveFirst = 0;
  function flushSave() {
    if (PREVIEW) return; // the preview tab never writes the game data
    clearTimeout(saveTimer); saveTimer = 0; saveFirst = 0;
    try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch (e) { /* quota */ }
  }
  function save() {
    const now = Date.now();
    if (!saveFirst) saveFirst = now;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, Math.max(0, Math.min(250, 2000 - (now - saveFirst))));
  }
  window.addEventListener("pagehide", () => { if (saveTimer) flushSave(); });
  // Another tab saved (e.g. you opened the next map in a new tab): if its session is newer, take its data so this
  // tab doesn't write an older step count back over it.
  window.addEventListener("storage", (e) => {
    if (e.key !== LS_KEY || !e.newValue) return;
    try {
      const other = JSON.parse(e.newValue), ol = (other.stats && other.stats.run && other.stats.run.last) || 0;
      const mine = (store.stats.run && store.stats.run.last) || 0;
      if (ol > mine) { clearTimeout(saveTimer); saveTimer = 0; saveFirst = 0; Object.assign(store, loadStore()); if (typeof scheduleRender === "function") scheduleRender(); }
    } catch (err) { /* ignore */ }
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden && saveTimer) flushSave(); });
  const tctDate = () => new Date().toISOString().slice(0, 10); // TCT is UTC
  function today() {
    const d = tctDate();
    if (!store.days[d]) store.days[d] = { games: {}, loot: {}, steps: 0, finds: 0 };
    return store.days[d];
  }

  // ============================== runtime state ==============================

  const state = {
    items: [],            // [{kind, name, rank, cls, metal?, id?, x, y}]
    npcs: [],             // [{name, cls:"santa"|"npc", x, y}]
    pos: null,            // {x, y} if Torn tells us
    mods: { spawn: null, speed: null },
    keys: [],             // [{name, qty}]
    keysKnown: false,
    game: null,           // {key, name, html, ...helper data}
    lastFind: null,       // {name, at}
    specialFlash: null,   // {k, at}
    dry: 0,               // steps since something new came into view (loot cooldown hint)
    route: null,          // {order:[target], legs:[[x,y]…], steps}
    seen: new Set(),
    lastChirp: 0,
  };

  // ============================== helpers ==============================

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtMoney = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const fmtDur = (ms) => { const m = Math.round(ms / 60000); return m < 60 ? m + "m" : Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m"; };
  const safeColor = (c, def) => (/^#[0-9a-f]{6}$/i.test(String(c)) ? c : def);
  const colorOf = (cls) => safeColor(store.settings.colors[cls], HL_DEFAULT_COLOR[cls] || (cls === "sweep" ? "#56c8ff" : cls === "daily" ? "#c58cff" : "#dddddd"));
  // ---- themes + readable text colours ----
  const isLight = () => document.documentElement.getAttribute("data-tct-theme") === "light";
  function applyTheme() {
    const t = store.settings.theme || "auto";
    const light = t === "light" || (t === "auto" && document.body && !document.body.classList.contains("dark-mode"));
    const v = light ? "light" : "dark";
    if (document.documentElement.getAttribute("data-tct-theme") !== v) { document.documentElement.setAttribute("data-tct-theme", v); inkCache.clear(); if (panel) scheduleRender(); }
  }
  const hexRgb = (h) => { h = String(h).replace("#", ""); if (h.length === 3) h = h.replace(/./g, "$&$&"); const n = parseInt(h, 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const lum = (rgb) => { const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const inkCache = new Map();
  // A highlight colour used as TEXT: same hue, darkened (light theme) or lightened (dark theme) until it reads at >= 4.5:1.
  function inkOf(cls) {
    const col = colorOf(cls), light = isLight(), key = col + (light ? "L" : "D");
    if (inkCache.has(key)) return inkCache.get(key);
    const bg = light ? [253, 253, 253] : [27, 31, 36], target = light ? [0, 0, 0] : [255, 255, 255];
    let rgb = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(col) ? hexRgb(col) : [221, 221, 221];
    for (let i = 0; i < 25 && contrast(rgb, bg) < 4.5; i++) rgb = rgb.map((v, k) => Math.round(v + (target[k] - v) * 0.15));
    const out = "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
    inkCache.set(key, out);
    return out;
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const canonGame = (raw) => {
    const s = String(raw || "").replace(/^game/i, "").toLowerCase().replace(/[^a-z]/g, "");
    const hit = GAMES.find((g) => s.includes(g.key) || (s && g.key.includes(s)));
    return hit ? hit.key : s || "unknown";
  };
  const gameName = (key) => (GAME_BY_KEY[key] || {}).name || key.replace(/^\w/, (c) => c.toUpperCase());
  const assistOn = (key) => store.settings.games[key] !== false;

  function itemName(id, fallback) {
    if (fallback) return fallback;
    const rec = store.itemDb && store.itemDb[id];
    if (rec) return rec[0];
    const m = mktPrices()[id];
    return m && m.name ? m.name : "Item #" + id;
  }

  // Identify a map object from its picture URL (+ any name Torn sent with it).
  const classifyCache = new Map();
  function classify(url, raw) {
    const u = String(url || "");
    const rawName = raw && (raw.name || raw.title);
    const ck = u + "|" + (rawName || "") + "|" + store.itemDbAt;
    const hit = classifyCache.get(ck);
    if (hit) return hit;
    const r = classifyUncached(u.toLowerCase(), rawName);
    if (classifyCache.size > 400) classifyCache.clear();
    classifyCache.set(ck, r);
    return r;
  }
  function classifyUncached(u, rawName) {
    const file = (u.split(/[?#]/)[0].split("/").pop() || "");
    const metalIn = (s) => (/gold/.test(s) ? "gold" : /silver/.test(s) ? "silver" : /bronze/.test(s) ? "bronze" : null);
    if (u.includes("/keys/") || /key/.test(file)) {
      const metal = metalIn(file) || metalIn(u) || "bronze";
      return { kind: "key", name: cap(metal) + " key", rank: 4, cls: "key", metal, short: "🔑 " + cap(metal)[0] };
    }
    if (u.includes("combinationchest") || /combination/.test(file)) {
      return { kind: "chest", name: "Combination chest", rank: 2, cls: "combo", short: "COMBO" };
    }
    if (u.includes("/chests/") || /chest/.test(file)) {
      // Torn's chest pictures: 1 = gold, 2 = silver, 3 = bronze (some years use the metal name instead).
      const n = (file.match(/(?:^|\D)([123])\.(?:gif|png|webp|svg)/) || [])[1];
      const metal = metalIn(file) || (n === "1" ? "gold" : n === "2" ? "silver" : "bronze");
      const rank = metal === "gold" ? 0 : metal === "silver" ? 1 : 3;
      return { kind: "chest", name: cap(metal) + " chest", rank, cls: metal, metal, short: metal.toUpperCase() };
    }
    const im = u.match(/\/images\/items\/(\d+)\//);
    if (im) {
      const nm = itemName(im[1], rawName);
      const known = !/^Item #/.test(nm);
      return { kind: "item", name: known ? nm : "Gift (item " + im[1] + ")", id: im[1], rank: 5, cls: "item",
        short: known ? (nm.length > 14 ? nm.slice(0, 13) + "…" : nm) : "Gift" };
    }
    return { kind: "item", name: rawName || "Gift", rank: 5, cls: "item", short: rawName && rawName.length <= 14 ? rawName : "Gift" };
  }

  function addLoot(k, name, id, qty) {
    qty = Number(qty) > 0 ? Number(qty) : 1;
    const t = store.loot[k] || (store.loot[k] = { name, id, n: 0 });
    if (name && (!t.name || /^Item #/.test(t.name))) t.name = name;
    t.n += qty;
    const d = today();
    d.loot[k] = (d.loot[k] || 0) + qty;
    d.finds += qty;
    save();
  }

  function recordPrizes(prizes) {
    for (const p of prizes || []) {
      if (!p) continue;
      if (p.category === "tornItems" && p.type != null) {
        const nm = itemName(p.type, p.name);
        addLoot("i" + p.type, nm, String(p.type), p.quantity || p.amount);
        noteFind(nm);
      } else {
        const label = p.name || p.title || [p.category, p.type].filter(Boolean).join(" ") || "Prize";
        if (/bucks/i.test(label) && store.shop.bucks != null) {
          store.shop.bucks += Number(p.quantity || p.amount) || 0; store.shop.bucksAt = Date.now();
        }
        addLoot("o:" + (p.category || "") + ":" + (p.type || label), label, null, p.quantity || p.amount);
        noteFind(label);
      }
    }
  }

  function noteFind(name) {
    state.lastFind = { name, at: Date.now() };
    setTimeout(scheduleRender, FLASH_MS + 100); // let the "Found" chip expire
  }

  // Name of what you just picked up: item data first, then Torn's own "You find …" sentence.
  function findName(t) {
    if (t.item && (t.item.name || t.item.title)) return t.item.name || t.item.title;
    const txt = String(t.message || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    const m = txt.match(/you (?:find|found|pick(?:ed)? up|receive[sd]?)\s+(?:an?\s+|the\s+|some\s+|\d+\s*x?\s*)?(.+?)(?:\s+(?:on|in|under|lying|hidden|buried|inside)\s.*)?[.!]*$/i);
    return m ? m[1] : null;
  }

  // Short beep (no external sound file), at most once a minute.
  function chirp(force) {
    if (!store.settings.chirp && !force) return;
    if (!force && Date.now() - state.lastChirp < 60000) return;
    state.lastChirp = Date.now();
    try {
      const ctx = chirp.ctx || (chirp.ctx = new (window.AudioContext || window.webkitAudioContext)());
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.06;
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.12);
    } catch (e) { /* audio blocked until the user interacts */ }
  }

  // ============================== stats (where/when do things spawn?) ==============================

  const STEP_GAP_MS = 30000; // a gap longer than this between steps is a break, not walking time
  const LOG_MAX = 4000;
  const statsRun = { mapKey: "unknown", lastStepAt: 0, mapSeen: new Set(), sb: 0, tb: 0 };
  const SESSION_GAP_MS = 10 * 60000; // a break this long starts a new session
  const MAPCHANGE_GAP_MS = 30 * 60000; // …but changing maps keeps the session if you're back walking within this
  // Any Christmas Town activity (map load, minigame, chest) keeps the running session alive, so playing a minigame
  // or choosing the next map isn't a "break". A map load allows the longer gap until your first step there.
  function touchSession(mapLoad) {
    const run = store.stats.run, S = store.stats.sessions, cur = S && S[S.length - 1];
    if (!run || !run.last || !cur || cur.start !== run.sessionStart) return;
    const now = Date.now(), gap = now - run.last;
    if (gap > (mapLoad || run.mapChange ? MAPCHANGE_GAP_MS : SESSION_GAP_MS)) return; // a real break: let the next step start a new session
    run.last = now; cur.end = now;
    if (mapLoad) run.mapChange = true;
    save();
  }
  const SB_SIZE = 200;               // "steps walked today" block size
  const TB_MIN = 10;                 // "minutes into session" block size
  const SESSIONS_MAX = 400;
  const EARLY_STEPS = 200;           // "first steps after a break" window
  // Add to the running session (and its first-200-steps part while we're still in it).
  function bumpSession(fn) {
    const S = store.stats.sessions, cur = S && S[S.length - 1];
    const run = store.stats.run;
    if (!cur || !run || cur.start !== run.sessionStart || Date.now() - cur.end > (run.mapChange ? MAPCHANGE_GAP_MS : SESSION_GAP_MS)) return;
    fn(cur);
    if (cur.steps <= EARLY_STEPS) fn(cur.e);
  }

  // Map identity from initMap. Torn's field names aren't documented, so try the likely ones.
  function mapIdentity(m, d) {
    const mm = m.map || m.mapData || {};
    const id = [m.mapID, m.mapId, m.map_id, mm.id, mm.ID, m.id, d.mapID, d.mapId].find((v) => v != null && v !== "");
    const name = [m.mapName, m.name, m.title, mm.name, mm.title, d.mapName].find((v) => typeof v === "string" && v.trim());
    const hash = (location.hash.match(/map(?:id)?[=/]([\w-]+)/i) || [])[1];
    const key = String(id != null ? id : name || hash || "unknown");
    return { key, name: name ? String(name).trim() : id != null ? "Map " + id : hash ? "Map " + hash : "Unknown map" };
  }
  function aggOf(tbl, k) { return tbl[k] || (tbl[k] = { steps: 0, ms: 0, sp: {}, f: {} }); }
  function bumpStats(fn) {
    const day = tctDate(), h = new Date().getUTCHours(), mk = statsRun.mapKey;
    const sd = store.stats.days[day] || (store.stats.days[day] = { maps: {}, hours: {}, mh: {} });
    fn(aggOf(sd.maps, mk)); fn(aggOf(sd.hours, h)); fn(aggOf(sd.mh, mk + "|" + h));
    fn(aggOf(sd.sb || (sd.sb = {}), statsRun.sb)); fn(aggOf(sd.tb || (sd.tb = {}), statsRun.tb));
  }
  function logEvent(ev, kind, x, y) {
    const L = store.stats.log;
    L.push([Date.now(), statsRun.mapKey, ev, kind, x == null ? "" : x, y == null ? "" : y]);
    if (L.length > LOG_MAX) L.splice(0, L.length - LOG_MAX + 500);
  }
  function statsEnterMap(m, d) {
    const id = mapIdentity(m, d);
    if (id.key === "unknown" && !statsRun.loggedKeys) {
      statsRun.loggedKeys = true;
      console.info("[CT Helper] couldn't find a map id/name in initMap; mapData keys:", Object.keys(m));
    }
    statsRun.mapKey = id.key;
    store.stats.maps[id.key] = id.name;
    statsRun.mapSeen = new Set();
    statsRun.baseline = true; // what's already in view on arrival isn't a "sighting while walking"
    statsRun.lastStepAt = 0;
    logEvent("enter", id.name);
  }
  function statsStep() {
    const now = Date.now(), gap = statsRun.lastStepAt ? now - statsRun.lastStepAt : Infinity;
    statsRun.lastStepAt = now;
    // Which "fatigue" blocks this step (and what it reveals/finds) belongs to. Session survives page reloads.
    const run = store.stats.run || (store.stats.run = { sessionStart: 0, last: 0 });
    if (!run.last || now - run.last > (run.mapChange ? MAPCHANGE_GAP_MS : SESSION_GAP_MS)) run.sessionStart = now;
    run.last = now; run.mapChange = false;
    // Per-session record (for long-vs-short sessions and break-length comparisons).
    const S = store.stats.sessions || (store.stats.sessions = []);
    let cur = S[S.length - 1];
    if (!cur || cur.start !== run.sessionStart) {
      const prevEnd = cur ? cur.end : null;
      cur = { start: run.sessionStart, end: now, steps: 0, ms: 0, sp: {}, f: {}, e: { steps: 0, sp: {}, f: {} }, brk: prevEnd ? run.sessionStart - prevEnd : null, maps: [] };
      S.push(cur);
      if (S.length > SESSIONS_MAX) S.splice(0, S.length - SESSIONS_MAX);
    }
    cur.end = now; cur.steps++;
    if (gap < STEP_GAP_MS) cur.ms += gap;
    if (cur.steps <= EARLY_STEPS) cur.e.steps++;
    if (!cur.maps.includes(statsRun.mapKey)) cur.maps.push(statsRun.mapKey);
    run.stepTotal = (run.stepTotal || 0) + 1;
    batchCheck();
    if (run.lastFindStep == null) { run.lastFindStep = run.stepTotal - 1; run.lastFindAt = now; }
    // Coarse map of where you walked this session (10×10-tile blocks), for "try a different area".
    if (state.pos) {
      const vk = statsRun.mapKey + "|" + cur.start;
      if (statsRun.visitedKey !== vk) { statsRun.visitedKey = vk; statsRun.visited = new Map(); }
      const bk = Math.floor(state.pos.x / AREA) + "," + Math.floor(state.pos.y / AREA);
      statsRun.visited.set(bk, (statsRun.visited.get(bk) || 0) + 1);
      spot(statsRun.mapKey, bk).steps++;
    }
    statsRun.sb = Math.floor(Math.max(0, today().steps - 1) / SB_SIZE);
    statsRun.tb = Math.floor((now - run.sessionStart) / (TB_MIN * 60000));
    bumpStats((a) => { a.steps++; if (gap < STEP_GAP_MS) a.ms += gap; });
  }
  function statsItems(items) {
    const base = statsRun.baseline;
    statsRun.baseline = false;
    for (const it of items) {
      const id = it.cls + "@" + it.x + "," + it.y;
      if (statsRun.mapSeen.has(id)) continue;
      statsRun.mapSeen.add(id);
      if (base) continue;
      state.dry = 0;
      bumpStats((a) => { a.sp[it.cls] = (a.sp[it.cls] || 0) + 1; });
      bumpSession((a) => { a.sp[it.cls] = (a.sp[it.cls] || 0) + 1; });
      if (LOOT_CLS.has(it.cls)) spot(statsRun.mapKey, blockOf(it.x, it.y)).seen++;
      logEvent("seen", it.cls, it.x, it.y);
    }
    if (statsRun.mapSeen.size > 3000) statsRun.mapSeen.clear();
  }
  function statsFind(kind) {
    const run = store.stats.run || (store.stats.run = {});
    // Did this find end a long dry spell? Record it so we learn how long the cooldown lasts.
    const pickup = kind !== "chest"; // chests are opened, not spawned: they don't end a dry spell
    const prev = pickup ? dryInfo() : null;
    if (prev && prev.level >= 1) {
      const D = store.stats.dry || (store.stats.dry = []);
      // A spell that spans a session break (≥ 10 min without steps) includes offline time: keep it, but not in the estimate.
      const crossed = (run.sessionStart || 0) > (run.lastFindAt || 0);
      D.push({ at: Date.now(), ms: prev.ms, steps: prev.steps, gap: prev.gap, level: prev.level, map: statsRun.mapKey, brk: crossed || undefined });
      if (D.length > 200) D.splice(0, D.length - 200);
      state.backFlash = { at: Date.now(), ms: prev.ms, steps: prev.steps };
      setTimeout(scheduleRender, 10100);
    }
    if (pickup) {
      // Batches: finds between two cooldowns. A new batch starts with the first find after a cooldown-length dry spell.
      if (!run.batch || run.batch.closed || (prev && prev.level >= 2)) {
        if (run.batch && !run.batch.closed && run.batch.n) closeBatch(run.batch);
        run.batch = { start: Date.now(), n: 0 };
      }
      run.batch.n++; run.batch.last = Date.now();
      run.lastFindStep = run.stepTotal || 0; run.lastFindAt = Date.now();
    }
    if (pickup && state.pos) spot(statsRun.mapKey, blockOf(state.pos.x, state.pos.y)).finds++;
    bumpStats((a) => { a.f[kind] = (a.f[kind] || 0) + 1; });
    bumpSession((a) => { a.f[kind] = (a.f[kind] || 0) + 1; });
    logEvent("find", kind, state.pos && state.pos.x, state.pos && state.pos.y);
  }

  // Sum per-day aggregates for a range ("today" | "all").
  // ---- dry spells: steps/time since the last find vs. your usual gap between finds ----
  const AREA = 10; // tiles per block for the "walked here already" map
  function usualGap(exclude) {
    // Your finds per step over the last 7 days, leaving out the current dry spell (it would inflate the "usual").
    // Needs ≥ 400 steps and 3 finds; otherwise a cautious default of ~1 find per 150 steps.
    const days = Object.keys(store.stats.days).sort().slice(-7);
    let steps = 0, finds = 0;
    for (const day of days) for (const a of Object.values(store.stats.days[day].maps || {})) { steps += a.steps; finds += findsOf(a); }
    steps -= exclude || 0;
    return steps >= 400 && finds >= 3 ? Math.round(steps / finds) : 150;
  }
  function dryInfo() {
    const run = store.stats.run || {};
    if (run.lastFindStep == null) return null;
    const steps = Math.max(0, (run.stepTotal || 0) - run.lastFindStep), gap = usualGap(steps);
    const level = steps >= 4 * gap ? 2 : steps >= 2 * gap ? 1 : 0;
    return { steps, ms: Date.now() - (run.lastFindAt || Date.now()), gap, level };
  }
  // ---- loot spots: where loot showed up, per 100 steps walked in that block ----
  const LOOT_CLS = new Set(["item", "key", "combo"]);
  const blockOf = (x, y) => Math.floor(x / AREA) + "," + Math.floor(y / AREA);
  function spot(mk, bk) {
    const m = store.stats.spots[mk] || (store.stats.spots[mk] = {});
    return m[bk] || (m[bk] = { steps: 0, seen: 0, finds: 0 });
  }
  // One-time seed from the event log (sightings/finds with coordinates) so existing history counts.
  function seedSpots() {
    if (store.stats.spotsSeeded) return;
    store.stats.spotsSeeded = true;
    for (const [, mk, ev, kind, x, y] of store.stats.log || []) {
      if (x === "" || y === "" || x == null) continue;
      if (ev === "seen" && LOOT_CLS.has(kind)) spot(mk, blockOf(+x, +y)).seen++;
      else if (ev === "find") spot(mk, blockOf(+x, +y)).finds++;
    }
    save();
  }
  // Best blocks to try: loot per 100 steps walked there (≥ 40 steps walked), skipping blocks walked this session.
  function bestSpots(n) {
    seedSpots();
    const out = [];
    for (const [mk, blocks] of Object.entries(store.stats.spots)) {
      for (const [bk, b] of Object.entries(blocks)) {
        const loot = b.seen + b.finds;
        if (!loot) continue;
        const walked = Math.max(b.steps, 40); // blocks seeded without steps count as 40 so they aren't over-rated
        if (mk === statsRun.mapKey && statsRun.visited && (statsRun.visited.get(bk) || 0) > 15) continue;
        const [bx, by] = bk.split(",").map(Number);
        out.push({ mk, map: store.stats.maps[mk] || mk, x: bx * AREA + AREA / 2, y: by * AREA + AREA / 2, rate: (loot * 100) / walked, loot, steps: b.steps, here: mk === statsRun.mapKey });
      }
    }
    // Same map first when it's about as good: a 25% bonus for not having to change map.
    out.sort((a, b) => b.rate * (b.here ? 1.25 : 1) - a.rate * (a.here ? 1.25 : 1) || b.loot - a.loot);
    return out.slice(0, n);
  }
  const spotText = (sp) => `<b>${esc(sp.map)}</b> around (${Math.round(sp.x)}, ${Math.round(sp.y)})${sp.here ? ` ${arrowTo(sp.x, sp.y)} ${distTo(sp.x, sp.y)} steps` : ""} · ${f1(sp.rate)}/100`;

  // Direction (from you) of the least-walked blocks this session, looking 1–4 blocks out.
  function freshDirection() {
    if (!state.pos || !statsRun.visited) return null;
    const bx = Math.floor(state.pos.x / AREA), by = Math.floor(state.pos.y / AREA);
    let best = null;
    DIRS8.forEach(([dx, dy]) => {
      let walked = 0;
      for (let k = 1; k <= 4; k++) walked += statsRun.visited.get((bx + dx * k) + "," + (by + dy * k)) || 0;
      if (!best || walked < best.walked) best = { dx, dy, walked };
    });
    if (!best) return null;
    const up = best.dy * (store.ui.ySign || 1);
    return ARROWS[(Math.round(Math.atan2(up, best.dx) / (Math.PI / 4)) + 8) % 8];
  }
  function sessionNow() {
    const S = store.stats.sessions || [], cur = S[S.length - 1], run = store.stats.run || {};
    if (!cur || cur.start !== run.sessionStart || Date.now() - cur.end > (run.mapChange ? MAPCHANGE_GAP_MS : SESSION_GAP_MS)) return null;
    return cur;
  }
  const fmtAgo = (ms) => (ms < 60000 ? Math.round(ms / 1000) + "s" : fmtDur(ms));
  function sessionLine() {
    const ses = sessionNow(), dry = dryInfo();
    const parts = [];
    if (ses) parts.push(`⏱ Session ${fmtDur(Date.now() - ses.start)} · ${ses.steps.toLocaleString()} steps`);
    if (dry) parts.push(`🎁 Last find ${fmtAgo(dry.ms)} / ${dry.steps.toLocaleString()} steps ago <span class="tct-dim">(usual ~${dry.gap})</span>`);
    if (ses) {
      const f = ses.f || {}, gi = f.item || 0, ke = f.key || 0, co = f.combo || 0, n = gi + ke + co;
      parts.push(`<span title="🎁 ${gi} gift${gi === 1 ? "" : "s"} · 🔑 ${ke} key${ke === 1 ? "" : "s"} · 🔢 ${co} combination chest${co === 1 ? "" : "s"}">${n} find${n === 1 ? "" : "s"} this session</span>`);
    }
    return parts.join(" · ");
  }
  function closeBatch(b) {
    b.closed = true;
    const B = store.stats.batches || (store.stats.batches = []);
    B.push({ at: b.start, n: b.n, ms: (b.last || b.start) - b.start });
    if (B.length > 100) B.splice(0, B.length - 100);
  }
  // Called on every step: once a dry spell reaches cooldown length, the current batch is over.
  function batchCheck() {
    const run = store.stats.run || {}, dry = dryInfo();
    if (run.batch && !run.batch.closed && dry && dry.level >= 2) { closeBatch(run.batch); save(); }
  }
  function usualBatch() {
    const B = (store.stats.batches || []).slice(-15).map((x) => x.n).filter((n) => n > 0).sort((a, b) => a - b);
    if (B.length < 2) return null;
    const m = B.length >> 1;
    return Math.round(B.length % 2 ? B[m] : (B[m - 1] + B[m]) / 2);
  }
  // How long loot took to come back after a long dry spell (median of the spells that reached the "capped" level).
  function cooldownEstimate() {
    const D = (store.stats.dry || []).filter((x) => x.level >= 2 && !x.brk);
    if (D.length < 3) return { n: D.length };
    const med = (arr) => { const a = arr.slice().sort((p, q) => p - q), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
    return { n: D.length, ms: med(D.map((x) => x.ms)), steps: Math.round(med(D.map((x) => x.steps))) };
  }
  function dryChip() {
    const dry = dryInfo();
    if (!dry || !dry.level) return "";
    const dir = freshDirection();
    const b = (store.stats.run || {}).batch, ub = usualBatch();
    const batchFull = dry.level === 1 && b && !b.closed && ub && b.n >= ub;
    if (dry.level === 1 && !batchFull) {
      const sp = bestSpots(2);
      return `<span class="tct-chip warn" style="white-space:normal" title="Your usual gap between finds is about ${dry.gap} steps">🧭 ${dry.steps} steps without a find (usual ~${dry.gap}). ` +
        (sp.length ? `Try ${sp.map(spotText).join(" or ")}.` : `Try a different area${dir ? `: head ${dir} (least walked this session)` : ""}, or another map.`) + `</span>`;
    }
    const est = cooldownEstimate();
    const when = est.ms
      ? ` In your last ${est.n} cooldowns loot came back after ~${fmtDur(est.ms)}` +
        (dry.ms < est.ms ? `: come back in ~${fmtDur(est.ms - dry.ms)}.` : `; this one is already longer than usual.`)
      : ` (Still learning how long your cooldown lasts: ${est.n}/3 recorded.)`;
    const sp = bestSpots(1)[0];
    const why = batchFull ? `you've had your usual batch (${b.n} finds) and ${dry.steps} steps without a new one` : `${dry.steps} steps / ${fmtDur(dry.ms)} without a find`;
    return `<span class="tct-chip warn" style="white-space:normal" title="Torn: the amount you can earn in one go is capped by a cooldown">😴 Loot cooldown: ${why}.` +
      `${when} Walking won't bring it back sooner: do some crimes or minigames and come back${sp ? `; start at ${spotText(sp)}` : ""}.</span>`;
  }

  function statsSum(range, tblName) {
    const days = range === "today" ? [tctDate()] : Object.keys(store.stats.days);
    const out = {};
    for (const day of days) {
      const t = (store.stats.days[day] || {})[tblName] || {};
      for (const [k, a] of Object.entries(t)) {
        const o = aggOf(out, k);
        o.steps += a.steps; o.ms += a.ms;
        for (const [c, n] of Object.entries(a.sp)) o.sp[c] = (o.sp[c] || 0) + n;
        for (const [c, n] of Object.entries(a.f)) o.f[c] = (o.f[c] || 0) + n;
      }
    }
    return out;
  }
  const spChests = (a) => (a.sp.gold || 0) + (a.sp.silver || 0) + (a.sp.bronze || 0) + (a.sp.combo || 0);
  const findsOf = (a) => (a.f.item || 0) + (a.f.key || 0) + (a.f.combo || 0);
  const per100 = (n, steps) => (steps ? (n * 100) / steps : 0);
  const f1 = (x) => (x >= 10 ? x.toFixed(0) : x.toFixed(1));

  function exportCsv(kind) {
    let rows;
    if (kind === "agg") {
      rows = [["day", "map_key", "map_name", "hour_tct", "steps", "active_min", "seen_gift", "seen_key", "seen_gold", "seen_silver", "seen_bronze", "seen_combo", "found_gift", "found_key", "chests_opened"]];
      for (const [day, sd] of Object.entries(store.stats.days).sort()) {
        for (const [k, a] of Object.entries(sd.mh || {})) {
          const [mk, h] = k.split("|");
          rows.push([day, mk, store.stats.maps[mk] || mk, h, a.steps, (a.ms / 60000).toFixed(1), a.sp.item || 0, a.sp.key || 0, a.sp.gold || 0,
            a.sp.silver || 0, a.sp.bronze || 0, a.sp.combo || 0, a.f.item || 0, a.f.key || 0, a.f.chest || 0]);
        }
      }
    } else if (kind === "sessions") {
      rows = [["start_utc", "end_utc", "minutes", "walking_min", "break_before_min", "steps", "seen_gift", "seen_combo", "seen_chests_all", "seen_key",
        "found_gift", "found_key", "chests_opened", "first200_steps", "first200_gift", "first200_combo", "maps"]];
      for (const x of store.stats.sessions || []) {
        rows.push([new Date(x.start).toISOString(), new Date(x.end).toISOString(), ((x.end - x.start) / 60000).toFixed(1), (x.ms / 60000).toFixed(1),
          x.brk == null ? "" : (x.brk / 60000).toFixed(0), x.steps, x.sp.item || 0, x.sp.combo || 0, spChests(x), x.sp.key || 0,
          x.f.item || 0, x.f.key || 0, x.f.chest || 0, x.e.steps, x.e.sp.item || 0, x.e.sp.combo || 0, x.maps.map((k) => store.stats.maps[k] || k).join(" / ")]);
      }
    } else if (kind === "fatigue") {
      rows = [["day", "block_type", "block_start", "steps", "active_min", "seen_gift", "seen_key", "seen_gold", "seen_silver", "seen_bronze", "seen_combo", "found_gift", "found_key", "chests_opened"]];
      for (const [day, sd] of Object.entries(store.stats.days).sort()) {
        for (const [type, tbl, mul] of [["steps_today", sd.sb, SB_SIZE], ["session_min", sd.tb, TB_MIN]]) {
          for (const [b, a] of Object.entries(tbl || {}).sort((x, y) => +x[0] - +y[0])) {
            rows.push([day, type, +b * mul, a.steps, (a.ms / 60000).toFixed(1), a.sp.item || 0, a.sp.key || 0, a.sp.gold || 0,
              a.sp.silver || 0, a.sp.bronze || 0, a.sp.combo || 0, a.f.item || 0, a.f.key || 0, a.f.chest || 0]);
          }
        }
      }
    } else {
      rows = [["time_utc", "map_key", "map_name", "event", "kind", "x", "y"]];
      for (const [ts, mk, ev, k, x, y] of store.stats.log) rows.push([new Date(ts).toISOString(), mk, store.stats.maps[mk] || mk, ev, k, x, y]);
    }
    const csv = rows.map((r) => r.map((v) => (/[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v)).join(",")).join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    link.download = `ct-${kind === "agg" ? "stats" : kind === "fatigue" ? "fatigue" : kind === "sessions" ? "sessions" : "events"}-${tctDate()}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }

  // ============================== network (read-only) ==============================

  const WANTED = /[?&]q=(move|initMap|miniGameAction|openChest)(?:&|$)/;

  function parseBody(body) {
    if (!body || typeof body !== "string") return null;
    try { return JSON.parse(body); } catch (e) { /* not JSON */ }
    try { return Object.fromEntries(new URLSearchParams(body)); } catch (e) { return null; }
  }

  function handle(q, body, data) {
    if (PREVIEW) return;
    if (!data || typeof data !== "object") return;
    try {
      if (q !== "move") touchSession(q === "initMap");
      if (q === "move" || q === "initMap") onMap(q, data, parseBody(body));
      else if (q === "miniGameAction") onGame(parseBody(body), data);
      else if (q === "openChest") onChestOpened(parseBody(body), data);
    } catch (e) {
      console.warn("[CT Helper]", e);
    }
    scheduleRender();
  }

  const origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function (input, init) {
      const p = origFetch.apply(this, arguments);
      try {
        const url = typeof input === "string" ? input : (input && input.url) || "";
        const m = url.includes("christmas_town.php") && url.match(WANTED);
        if (m) {
          const body = init && typeof init.body === "string" ? init.body : null;
          p.then((res) => res.clone().json()).then((d) => handle(m[1], body, d)).catch(() => {});
        }
        if (url.includes("christmas_town.php")) {
          const body = init && typeof init.body === "string" ? init.body : null;
          const q = (url.match(/[?&]q=([A-Za-z]+)/) || [])[1] || "";
          if (q !== "move") p.then((res) => res.clone().text()).then((t) => dbg("net", { q, body: cut(body, 600), reply: cut(t, 3000) })).catch(() => {});
        }
      } catch (e) { /* never break the page */ }
      return p;
    };
  }
  const XO = XMLHttpRequest.prototype.open, XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) {
    const url = String(u || "");
    const hit = url.includes("christmas_town.php") && url.match(WANTED);
    this.__tctQ = hit ? hit[1] : null;
    this.__tctAny = url.includes("christmas_town.php") ? ((url.match(/[?&]q=([A-Za-z]+)/) || [])[1] || "") : null;
    return XO.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (b) {
    const q = this.__tctQ;
    if (this.__tctAny != null && this.__tctAny !== "move") {
      const qq = this.__tctAny;
      this.addEventListener("load", () => { dbg("net", { q: qq, body: cut(typeof b === "string" ? b : null, 600), reply: cut(this.responseText, 3000) }); });
    }
    if (q) {
      this.addEventListener("load", () => {
        try { handle(q, typeof b === "string" ? b : null, JSON.parse(this.responseText)); } catch (e) { /* not JSON */ }
      });
    }
    return XS.apply(this, arguments);
  };

  // ============================== map ==============================

  function readPos(m, d) {
    const cands = [m.position, m.user && m.user.position, m.player && m.player.position, d.position];
    for (const p of cands) if (p && isFinite(p.x) && isFinite(p.y)) return { x: +p.x, y: +p.y };
    return null;
  }

  // Work out once whether Torn's y grows upwards or downwards, from a step whose direction we know.
  function learnYSign(body, prev, now) {
    const dir = String(body.direction || body.dir || body.move || "").toLowerCase();
    const dy = now.y - prev.y;
    if (!dy || !dir) return;
    const up = /top|up|north/.test(dir) ? 1 : /bottom|down|south/.test(dir) ? -1 : 0;
    if (!up) return;
    const sign = Math.sign(dy) * up;
    if (store.ui.ySign !== sign) { store.ui.ySign = sign; save(); }
  }

  // Which NPCs matter: Santa gives a present (until met today), the Grinch is the one to avoid.
  const npcRole = (name) => (/santa/i.test(name || "") ? "santa" : /grinch/i.test(name || "") ? "grinch" : null);
  const santaMetToday = () => !!specialDone(today(), "santa");
  const showNpc = (role) => role === "grinch" || (role === "santa" && !santaMetToday());
  const loggedNpcNames = new Set();
  const isNpcUser = (u) => !!(u && (u.isNpc || u.npc || /npc/i.test(String(u.type || u.role || u.userType || "")) ||
    /santa|grinch|krampus|scrooge/i.test(String(u.name || u.playername || u.username || ""))));

  function onMap(q, d, body) {
    const m = d.mapData;
    if (!m) {
      // A step Torn refused without sending the map back: count it as a blocked move when it says so.
      if (q === "move" && state.pos && body && (d.success === false || /can'?t|cannot|blocked|no way|not possible/i.test(String(d.message || d.text || d.error || "")))) {
        const t = learnWall(body, state.pos); if (t) learnObjAt(t.x, t.y, "b");
        planRoute();
      }
      if (q === "move") dbg("moveNoMap", { body: cut(body, 200), reply: cut(d, 600) });
      return;
    }
    if (q === "move" && combo.open && combo.autoOpened) comboClose(0);
    if (m.cellEvent || m.miniGame || d.miniGame || (m.trigger && /game/i.test(JSON.stringify(m.trigger)))) {
      dbg("mapEvent", { q, cellEvent: cut(m.cellEvent, 1500), trigger: cut(m.trigger, 800), miniGame: cut(m.miniGame || d.miniGame, 800) });
    }
    if (state.game) endGame();
    if (q === "initMap") {
      statsEnterMap(m, d); objMap(); loadObjs(statsRun.mapKey);
      try {
        const shape = {};
        for (const [k, v] of Object.entries(m)) shape[k] = Array.isArray(v) ? `array(${v.length}) ${cut(v[0], 300)}` : v && typeof v === "object" ? `object{${Object.keys(v).slice(0, 30).join(",")}}` : cut(v, 80);
        const ob = Array.isArray(m.objects) ? m.objects : [];
        dbg("mapShape", { keys: shape, objectFields: [...new Set(ob.flatMap((o) => Object.keys(o || {})))], sampleObjects: cut(ob.filter((o) => o && o.layer > 1).slice(0, 6), 1500), top: Object.keys(d || {}) });
      } catch (e) { /* */ }
    }
    const p = readPos(m, d);
    // A step that didn't move you hit something: remember that tile as blocked. A jump of more than 2 tiles is a
    // hazard teleport (slime, icy lake → medical tent): not a step, and not used to learn directions.
    let counted = q === "move";
    if (q === "move" && !p && state.pos && body && !m.items && !m.trigger) { counted = false; const t = learnWall(body, state.pos); if (t) learnObjAt(t.x, t.y, "b"); dbg("blockedMove", { body: cut(body, 200), reply: cut(d, 600) }); }
    if (q === "move" && p && state.pos) {
      const jump = Math.max(Math.abs(p.x - state.pos.x), Math.abs(p.y - state.pos.y));
      if (jump === 0) { counted = false; if (body) { const t = learnWall(body, state.pos); if (t) learnObjAt(t.x, t.y, "b"); dbg("blockedMove", { body: cut(body, 200), reply: cut(d, 600) }); } }
      else if (jump > 2) counted = false;
      else if (body) learnYSign(body, state.pos, p);
    }
    if (counted) { today().steps++; statsStep(); state.dry++; save(); }
    if (Array.isArray(m.objects)) addObjects(m.objects);
    if (p && m.currentBlocking && typeof m.currentBlocking === "object") readBlocking(p, m.currentBlocking);
    if (p) { state.pos = p; unWall(p); markWalked(p); if (counted) learnObjAt(p.x, p.y, "w"); }
    if (q === "initMap" && !state.sweep && store.ui.sweepOn) { const sv = (store.ui.sweeps || {})[statsRun.mapKey]; if (sv) state.sweep = { mk: statsRun.mapKey, pts: sv.pts, i: 0, laps: 0, steps: sv.steps, blocks: sv.blocks, lootBlocks: sv.lootBlocks, totalBlocks: sv.totalBlocks, R: sv.R, budget: sv.budget }; }
    sweepTick();

    if (Array.isArray(m.items)) {
      state.items = m.items
        .filter((it) => it && it.position)
        .map((it) => ({ ...classify(it.image && it.image.url, it), x: +it.position.x, y: +it.position.y, src: it.image && it.image.url }));
      let fresh = false;
      for (const it of state.items) {
        const id = it.cls + "@" + it.x + "," + it.y;
        if (!state.seen.has(id)) {
          state.seen.add(id);
          if (openable(it) && (store.settings.chirpFor === "any" || it.kind !== "item")) fresh = true;
        }
      }
      if (state.seen.size > 500) state.seen.clear();
      learnViewR(state.items);
      if (fresh) chirp();
      statsItems(state.items);
    }

    for (const arr of [m.obstacles, m.blocks, m.walls]) {
      if (!Array.isArray(arr)) continue;
      for (const w of arr) {
        const x = Array.isArray(w) ? w[0] : w && (w.x != null ? w.x : w.position && w.position.x);
        const y = Array.isArray(w) ? w[1] : w && (w.y != null ? w.y : w.position && w.position.y);
        if (isFinite(x) && isFinite(y)) addWall(+x, +y);
      }
    }
    if (Array.isArray(m.users)) {
      state.npcs = m.users.filter((u) => u && u.position && isNpcUser(u)).map((u) => {
        const name = String(u.name || u.playername || u.username || "NPC");
        const role = npcRole(name);
        if (!role && !loggedNpcNames.has(name)) { loggedNpcNames.add(name); dbg("npc", { name, map: statsRun.mapKey }); }
        return { name, role, cls: role === "santa" ? "santa" : "npc", x: +u.position.x, y: +u.position.y };
      });
    } else if (q === "initMap") state.npcs = [];

    if (Array.isArray(m.inventory)) {
      let spawn = 0, speed = 0;
      const keys = {}, speedNames = [];
      for (const it of m.inventory) {
        if (!it) continue;
        if (it.modifierType === "itemSpawn") spawn += Number(it.modifier) || 0; // ornaments and snowglobes
        if (it.category === "ornaments") {
          if (it.modifierType === "speed") { speed += Number(it.modifier) || 0; speedNames.push(String(it.name || it.title || "")); }
        }
        const cat = String(it.category || "").toLowerCase();
        const img = String((it.image && (it.image.url || it.image)) || it.img || "");
        const label = [it.name, it.title, it.type, img].filter(Boolean).join(" ").toLowerCase();
        if (cat.includes("key") || /\/keys\//.test(img) || /\bkey\b/.test(label)) {
          const metal = /gold/.test(label) ? "gold" : /silver/.test(label) ? "silver" : /bronze/.test(label) ? "bronze" : null;
          const nm = metal ? cap(metal) + " key" : String(it.name || it.title || "Key");
          const k = keys[nm] || (keys[nm] = { metal, qty: 0 });
          k.qty += Number(it.quantity || it.amount) || 1;
        }
      }
      state.mods = { spawn, speed };
      state.keys = Object.entries(keys).map(([name, k]) => ({ name, metal: k.metal, qty: k.qty }));
      state.keysKnown = true;
      state.speedNames = speedNames;
    }

    for (const v of [m.bucks, m.christmasBucks, m.user && m.user.bucks, m.user && m.user.christmasBucks, d.bucks, d.christmasBucks]) {
      if (typeof v === "number" && v >= 0) { setBucks(v); break; }
    }

    const t = m.trigger;
    if (t && (t.item || /you (?:find|found|pick)/i.test(t.message || ""))) {
      const nm = findName(t);
      const mm = String((t.item && t.item.image && t.item.image.url) || "").match(/\/images\/items\/(\d+)\//);
      const isKey = /\/keys\//i.test(String((t.item && t.item.image && t.item.image.url) || "")) || /\bkey\b/i.test(nm || "");
      // Minigame prizes aren't map finds: skip them for the dry-spell/cooldown stats (and don't log a prize twice).
      const gp = state.gamePrizes, nmL = String(nm || "").toLowerCase();
      const dupPrize = !!(gp && Date.now() - gp.at < 60000 && nmL && gp.names.some((x) => x === nmL || x.includes(nmL) || nmL.includes(x)));
      const fromGame = dupPrize || !!state.game || !!(t.miniGameType || t.gameType || t.miniGame || (t.type && /game/i.test(String(t.type))));
      if (dupPrize) gp.names = gp.names.filter((x) => !(x === nmL || x.includes(nmL) || nmL.includes(x)));
      if (!fromGame) statsFind(isKey ? "key" : "item");
      if (isKey && !Array.isArray(m.inventory)) {
        const lab = (String((t.item && t.item.image && t.item.image.url) || "") + " " + (nm || "")).toLowerCase();
        gotKey(/gold/.test(lab) ? "gold" : /silver/.test(lab) ? "silver" : /bronze/.test(lab) ? "bronze" : null);
      }
      const bucksMsg = !(m.cellEvent && Array.isArray(m.cellEvent.prizes)) && String((nm || "") + " " + (t.message || "")).match(/(\d+)\s*(?:christmas\s*)?bucks/i);
      if (bucksMsg && !dupPrize && store.shop.bucks != null) { store.shop.bucks += +bucksMsg[1]; store.shop.bucksAt = Date.now(); }
      if (dupPrize) { /* already logged from the minigame's prize list */ }
      else if (mm) { const n2 = itemName(mm[1], nm); addLoot("i" + mm[1], n2, mm[1], t.item.quantity); noteFind(n2); }
      else if (t.item || nm) { addLoot("o:find:" + (nm || "gift"), nm || "Gift", null, t.item && t.item.quantity); noteFind(nm || "Gift"); }
    }
    if (m.cellEvent && Array.isArray(m.cellEvent.prizes)) recordPrizes(m.cellEvent.prizes);
    detectSpecials(m, d);

    planRoute();
    setTimeout(() => { paintMap(); drawOverlay(); }, 30);
    setTimeout(() => { paintMap(); drawOverlay(); }, 400);
  }

  // ---- once-a-day things (Santa / wheel / present) ----
  function eventTexts(m, d) {
    const t = m.trigger || {}, ce = m.cellEvent || {};
    return [t.message, t.title, t.text, ce.message, ce.title, ce.name, ce.text, ce.description, d.message]
      .filter((x) => typeof x === "string" && x).map((x) => x.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
  }
  function detectSpecials(m, d) {
    const ce = m.cellEvent || {};
    const texts = eventTexts(m, d);
    for (const x of texts) {
      if (/wheel/i.test(x) && /already|you (?:have )?spun|you (?:won|win|got|receive)|land(?:ed|s) on/i.test(x)) markSpecial("wheel", "message", x);
      if (/present/i.test(x) && /already (?:picked|chose|opened)|you (?:picked|chose|open(?:ed)?) (?:a|the|your) present/i.test(x)) markSpecial("present", "message", x);
    }
    // Santa: only when he is on your tile (0 steps away). Messages mentioning Santa are not trusted.
    if (state.pos && state.npcs.some((n) => n.cls === "santa" && distTo(n.x, n.y) === 0)) {
      const fresh = !specialDone(today(), "santa");
      markSpecial("santa", "same tile as Santa");
      setTimeout(() => paintMap(true), 30);
      const ds = today().special && today().special.santa;
      if (fresh && ds && state.lastFind && Date.now() - state.lastFind.at < 3000) { ds.gift = state.lastFind.name; save(); }
    }
    comboAuto();
  }
  function specialDone(d, k) {
    if (d.special && d.special[k]) return d.special[k];
    const g = k !== "santa" && d.games[k];
    return g && g.played ? { at: g.at || null, how: "game", msg: "" } : null;
  }
  function markSpecial(k, how, msg) {
    const d = today();
    if (specialDone(d, k)) return;
    recordPlace(k);
    (d.special || (d.special = {}))[k] = { at: Date.now(), how, msg: String(msg || "").slice(0, 160) };
    state.specialFlash = { k, at: Date.now() };
    setTimeout(scheduleRender, FLASH_MS + 100);
    save();
  }
  const santaTime = (s) => (s && s.at ? new Date(s.at).toISOString().slice(11, 16) + " TCT" : "");

  const keySig = () => (state.keysKnown ? state.keys.map((k) => k.name + k.qty).join(",") : "?");

  // ---- Christmas Bucks / speed ornaments / coupons read from Torn's own page text ----
  function setBucks(n) {
    if (!Number.isFinite(n) || n < 0) return;
    if (store.shop.bucks !== n) { store.shop.bucks = n; store.shop.bucksAt = Date.now(); save(); scheduleRender(); }
  }
  let lastPageText = "";
  function readPage() {
    const root = document.querySelector(".content-wrapper") || document.body;
    if (!root) return;
    const own = [document.getElementById("tct-panel"), document.getElementById("tct-top")].filter(Boolean);
    let txt = root.textContent || "";
    for (const el of own) if (root.contains(el)) txt = txt.replace(el.textContent, "");
    if (store.settings.comboSolver) readLock(root, txt);
    if (state.game && state.game.wreath) syncWreathCount();
    else if (!state.game && store.settings.wreathGuard && /Christmas Wreath/i.test(txt) && /Found\s+\d+\s+ornaments?/i.test(txt) &&
      document.querySelector('div[class^="ctMiniGameWrapper"]')) {
      // The Wreath sends no start request: start the guard when its screen ("Found N ornaments") appears.
      state.game = { key: "wreath", name: gameName("wreath") };
      wreathStart({});
      syncWreathCount();
      renderTop();
    }
    if (state.game && state.game.key === "wreath" && !document.querySelector('div[class^="ctMiniGameWrapper"]')) endGame();
    if (txt === lastPageText) return;
    lastPageText = txt;
    // "You have 21 Bucks"
    const b = txt.match(/You have\s*([\d,]+)\s*Bucks/i);
    if (b) setBucks(+b[1].replace(/,/g, ""));
    // Gift shop cards: "+5% walk speed  30 bucks  OWNED|BUY"
    if (/Speed Ornaments|walk speed/i.test(txt)) {
      const owned = [], seen = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const m = n.nodeValue.match(/^\s*(\d+)\s*bucks\s*$/i);
        if (!m || own.some((el) => el.contains(n))) continue;
        let card = n.parentElement;
        for (let i = 0; card && i < 5 && !/OWNED|BUY/i.test(card.textContent); i++) card = card.parentElement;
        if (!card || !/OWNED|BUY/i.test(card.textContent)) continue;
        seen.push(+m[1]);
        if (/OWNED/i.test(card.textContent) && !/\bBUY\b/i.test(card.textContent)) owned.push(+m[1]);
      }
      if (seen.length >= 3) {
        const prev = JSON.stringify(store.shop.owned);
        store.shop.owned = owned.sort((x, y) => x - y);
        store.shop.ownedAt = Date.now();
        if (prev !== JSON.stringify(store.shop.owned)) { save(); scheduleRender(); }
      }
    }
    // "0 / 5 received today" (minigame screens)
    const c = txt.match(/(\d)\s*\/\s*(\d)\s*received today/i);
    if (c) {
      const d = today(), n = +c[1];
      if (!d.couponsTorn || d.couponsTorn.n !== n) { d.couponsTorn = { n, at: Date.now() }; save(); scheduleRender(); }
    }
  }

  // Coupons today: Torn's own number when we've seen it, plus wins recorded after that moment.
  function couponsToday(d) {
    const winners = COUPON_GAMES.filter((g) => d.games[g.key] && d.games[g.key].won).map((g) => d.games[g.key])
      .concat(Object.keys(d.games).filter((k) => !GAME_BY_KEY[k] && d.games[k].won).map((k) => d.games[k]));
    if (d.couponsTorn) {
      const after = winners.filter((g) => g.wonAt && g.wonAt > d.couponsTorn.at).length;
      return Math.min(COUPONS_PER_DAY, d.couponsTorn.n + after);
    }
    return Math.min(COUPONS_PER_DAY, winners.length);
  }

  // Which speed ornaments you own: shop page first, then inventory names, then +speed% ÷ 5 (cheapest first).
  function speedStatus() {
    let owned = null, src = "";
    if (Array.isArray(store.shop.owned)) { owned = SPEED_ORNAMENTS.filter((o) => store.shop.owned.includes(o.cost)); src = "shop"; }
    else if (state.speedNames && state.speedNames.length) {
      const byName = SPEED_ORNAMENTS.filter((o) => state.speedNames.some((n) => new RegExp(o.name, "i").test(n)));
      owned = byName.length ? byName : SPEED_ORNAMENTS.slice(0, state.speedNames.length);
      src = "inventory";
    } else if (state.mods.speed) { owned = SPEED_ORNAMENTS.slice(0, Math.round(state.mods.speed / 5)); src = "speed"; }
    const left = owned ? SPEED_ORNAMENTS.filter((o) => !owned.includes(o)) : null;
    const next = left && left[0];
    const bucks = store.shop.bucks;
    const needAll = left ? left.reduce((s, o) => s + o.cost, 0) : null;
    return { owned, left, next, bucks, src,
      toNext: next && bucks != null ? Math.max(0, next.cost - bucks) : null,
      toAll: needAll != null && bucks != null ? Math.max(0, needAll - bucks) : null, needAll };
  }

  // Tag map elements so CSS can ring + label them. Only re-classifies when an element's picture changes.
  function paintMap(force) {
    for (const el of document.querySelectorAll(".items-layer .ct-item")) {
      const img = el.querySelector("img");
      if (!img) continue;
      const src = img.getAttribute("src") || "";
      const sig = src + "|" + keySig();
      if (!force && el.__tctSrc === sig) continue;
      el.__tctSrc = sig;
      const c = classify(src);
      el.setAttribute("data-tct", c.cls);
      if (c.kind === "chest" && c.metal && !haveKey(c.metal)) el.setAttribute("data-tct-nokey", "");
      else el.removeAttribute("data-tct-nokey");
      el.setAttribute("data-tct-label", c.short);
      el.title = c.name;
    }
    for (const npc of document.querySelectorAll(".ct-user.npc")) {
      const svg = npc.querySelector("svg");
      const fill = svg ? String(svg.getAttribute("fill") || "").toUpperCase() : "";
      const txt = (npc.getAttribute("title") || npc.textContent || "").trim();
      const met = santaMetToday();
      const key = fill + "|" + txt + "|" + met;
      if (!force && npc.__tctKey === key) continue;
      npc.__tctKey = key;
      let role = fill === "#FA5B27" ? "santa" : npcRole(txt);
      if (!role) role = npcRoleAt(npc); // name from the map data, matched by tile when the map can be lined up
      if (role && showNpc(role)) {
        npc.setAttribute("data-tct-npc", role);
        npc.setAttribute("data-tct-label", role === "santa" ? "Santa" : "Grinch");
      } else {
        npc.removeAttribute("data-tct-npc");
        npc.removeAttribute("data-tct-label");
      }
    }
  }

  // Direction from you to (x, y) as an arrow, using the learned y orientation.
  function arrowTo(x, y) {
    const P = state.pos;
    if (!P) return "";
    const dx = x - P.x, dyUp = (y - P.y) * (store.ui.ySign || 1);
    if (!dx && !dyUp) return "•";
    const i = Math.round(Math.atan2(dyUp, dx) / (Math.PI / 4));
    return ARROWS[(i + 8) % 8];
  }
  const distTo = (x, y) => (state.pos ? Math.max(Math.abs(x - state.pos.x), Math.abs(y - state.pos.y)) : null);
  const haveKey = (metal) => state.keys.some((k) => k.qty > 0 && (k.metal === metal || String(k.name).toLowerCase().includes(metal)));
  // A key you just picked up counts at once, even before Torn sends the inventory again.
  function gotKey(metal) {
    if (!metal) return;
    const nm = cap(metal) + " key";
    const k = state.keys.find((x) => x.name === nm);
    if (k) k.qty++; else state.keys.push({ name: nm, metal, qty: 1 });
    state.keysKnown = true;
    setTimeout(() => paintMap(true), 30);
  }

  // You opened a gold/silver/bronze chest: the key is used up and the chest is gone. Torn only sends the new
  // inventory with the next map load, so update it here (the next inventory from Torn still wins).
  function onChestOpened(body, d) {
    const failed = d && (d.success === false || d.error || /need|don't have|no key|locked/i.test(String(d.message || "")) && !Array.isArray(d.prizes));
    if (failed) return;
    const txt = JSON.stringify(body || {}) + " " + String((d && (d.message || d.text)) || "");
    let metal = (txt.match(/\b(gold|silver|bronze)\b/i) || [])[1];
    let chest = null;
    if (state.pos) {
      const near = state.items.filter((i) => i.kind === "chest" && i.cls !== "combo" && (!metal || i.metal === metal.toLowerCase()))
        .map((i) => ({ i, d: distTo(i.x, i.y) })).filter((o) => o.d != null && o.d <= 1).sort((a, b) => a.d - b.d);
      if (near.length) { chest = near[0].i; if (!metal) metal = chest.metal; }
    }
    if (metal) {
      metal = String(metal).toLowerCase();
      const k = state.keys.find((x) => x.qty > 0 && (x.metal === metal || String(x.name).toLowerCase().includes(metal)));
      if (k) k.qty = Math.max(0, k.qty - 1);
    }
    if (chest) state.items = state.items.filter((i) => i !== chest);
    if (d && Array.isArray(d.prizes)) { statsFind("chest"); recordPrizes(d.prizes); }
    planRoute();
    setTimeout(() => { paintMap(true); drawOverlay(); }, 30);
  }

  // Can you take it? Gifts, keys and combination chests yes; gold/silver/bronze only with the matching key.
  const openable = (i) => i.kind !== "chest" || i.cls === "combo" || !store.settings.keyedOnly || haveKey(i.metal);
  const isShared = (i) => i.kind === "chest" && i.cls !== "combo"; // everyone sees these; first to open takes it

  // ---- learned walls (per map) ----
  const wallCache = { key: "", set: new Set() };
  function walls() {
    const mk = statsRun.mapKey;
    if (wallCache.key !== mk) { wallCache.key = mk; wallCache.set = new Set((store.walls || {})[mk] || []); }
    return wallCache.set;
  }
  function addWall(x, y) {
    const W = walls(), k = x + "," + y;
    if (W.has(k)) return;
    W.add(k);
    const arr = (store.walls[statsRun.mapKey] = [...W]);
    if (arr.length > 4000) { arr.splice(0, arr.length - 3500); wallCache.key = ""; }
    save();
  }
  function unWall(p) {
    const W = walls(), k = p.x + "," + p.y;
    if (W.has(k)) { W.delete(k); store.walls[statsRun.mapKey] = [...W]; save(); }
  }
  function learnWall(body, pos) {
    const dir = String(body.direction || body.dir || body.move || "").toLowerCase();
    if (!dir) return;
    const ys = store.ui.ySign || 1;
    const dx = /right|east/.test(dir) ? 1 : /left|west/.test(dir) ? -1 : 0;
    const dy = /top|up|north/.test(dir) ? ys : /bottom|down|south/.test(dir) ? -ys : 0;
    if (dx || dy) { addEdge(pos.x, pos.y, pos.x + dx, pos.y + dy); return { x: pos.x + dx, y: pos.y + dy }; }
    return null;
  }
  // Torn's own wall data: mapData.currentBlocking = { top, bottom, left, right, leftTop, … } for the tile you're on.
  const BLOCK_DIRS = { top: [0, 1], bottom: [0, -1], left: [-1, 0], right: [1, 0], leftTop: [-1, 1], leftBottom: [-1, -1], rightTop: [1, 1], rightBottom: [1, -1] };
  let blockingSamples = 0;
  const isBlockedVal = (v) => v === true || v === 1 || v === "1" || v === "true" || !!(v && typeof v === "object" && (v.blocked || v.isBlocked || v.block));
  function readBlocking(p, cb) {
    if (blockingSamples < 3) { blockingSamples++; dbg("blocking", { pos: p, cb: cut(cb, 300) }); }
    const ys = store.ui.ySign || 1;
    let changed = false;
    for (const [k, [dx, dy0]] of Object.entries(BLOCK_DIRS)) {
      if (!(k in cb)) continue;
      const nx = p.x + dx, ny = p.y + dy0 * ys, key = edgeKey(p.x, p.y, nx, ny);
      if (isBlockedVal(cb[k])) {
        if (!edges().has(key)) { addEdge(p.x, p.y, nx, ny); changed = true; }
        learnObjAt(nx, ny, "b");
      } else {
        if (edges().has(key)) { edges().delete(key); store.edges[statsRun.mapKey] = [...edges()]; changed = true; }
        if (!dx || !dy0) { const sz = openSeen().size; openSeen().add(nx + "," + ny); if (openSeen().size !== sz) changed = true; }
        learnObjAt(nx, ny, "w");
      }
    }
    if (changed) { obstacleCache.key = ""; persistOpen(); }
  }
  // Tiles Torn said you can step onto (straight moves only) count as open, like walked tiles.
  const openCache = { key: "", set: new Set() };
  function openSeen() {
    const mk = statsRun.mapKey;
    if (openCache.key !== mk) { openCache.key = mk; openCache.set = new Set(String(((store.open || {})[mk]) || "").split(";").filter(Boolean)); }
    return openCache.set;
  }
  let openT = 0;
  function persistOpen() {
    clearTimeout(openT);
    openT = setTimeout(() => {
      const S = openSeen(); let arr = [...S];
      if (arr.length > 30000) { arr = arr.slice(-25000); openCache.set = new Set(arr); }
      (store.open || (store.open = {}))[statsRun.mapKey] = arr.join(";");
      save();
    }, 1000);
  }
  // Blocked moves: the border between two tiles (or a diagonal), both directions. "x1,y1|x2,y2", smaller tile first.
  const edgeKey = (ax, ay, bx, by) => (ax < bx || (ax === bx && ay < by) ? ax + "," + ay + "|" + bx + "," + by : bx + "," + by + "|" + ax + "," + ay);
  const edgeCache = { key: "", set: new Set() };
  function edges() {
    const mk = statsRun.mapKey;
    if (edgeCache.key !== mk) { edgeCache.key = mk; edgeCache.set = new Set(((store.edges || {})[mk]) || []); }
    return edgeCache.set;
  }
  function addEdge(ax, ay, bx, by) {
    const E = edges(), k = edgeKey(ax, ay, bx, by);
    if (E.has(k)) return;
    E.add(k);
    const arr = ((store.edges || (store.edges = {}))[statsRun.mapKey] = [...E]);
    if (arr.length > 6000) { arr.splice(0, arr.length - 5000); edgeCache.key = ""; }
    obstacleCache.key = "";
    save();
  }

  // ---- map knowledge: walked tiles + the map's own objects as obstacles ----
  const TILE_PX = 30;
  const walkCache = { key: "", set: new Set(), dirty: 0 };
  function walked() {
    const mk = statsRun.mapKey;
    if (walkCache.key !== mk) {
      walkCache.key = mk;
      const raw = (store.walked || {})[mk];
      walkCache.set = new Set(raw ? String(raw).split(";").filter(Boolean) : []);
    }
    return walkCache.set;
  }
  // Tiles walked recently (this session, last ~500 steps): routes prefer new ground.
  const recentTiles = new Set(), recentQ = [];
  function markRecent(p) {
    const k = p.x + "," + p.y;
    if (recentTiles.has(k)) return;
    recentTiles.add(k); recentQ.push(k);
    if (recentQ.length > 500) recentTiles.delete(recentQ.shift());
  }
  function markWalked(p) {
    markRecent(p);
    const S = walked(), k = p.x + "," + p.y;
    if (S.has(k)) return;
    S.add(k);
    if (S.size > 20000) { const keep = [...S].slice(-16000); walkCache.set = new Set(keep); }
    (store.walked || (store.walked = {}))[statsRun.mapKey] = [...walkCache.set].join(";");
  }
  // Objects Torn sends with the map: footprint tiles → object types (this map, this page view).
  const objIdx = { key: "", map: new Map() };
  function objMap() { if (objIdx.key !== statsRun.mapKey) { objIdx.key = statsRun.mapKey; objIdx.map = new Map(); objIdx.raw = new Map(); objIdx.dirBuilt = false; obstacleCache.key = ""; } return objIdx.map; }
  // Which way a tall object extends from its anchor tile (learned from blocked steps; 0 = unknown → anchor row only).
  const objDir = () => (store.ui.objDir > 2 ? 1 : store.ui.objDir < -2 ? -1 : 0);
  function footprint(o) {
    const x = +o.position.x, y = +o.position.y, w = Math.max(1, Math.round((+o.width || TILE_PX) / TILE_PX)), h = Math.max(1, Math.round((+o.height || TILE_PX) / TILE_PX));
    const out = [], dir = objDir();
    for (let i = 0; i < w; i++) for (let j = 0; j < (dir ? h : 1); j++) out.push([x + i, y + j * dir]);
    return out;
  }
  function addObjects(list) {
    const M = objMap();
    let n = 0;
    for (const o of list) {
      if (!o || !o.position || o.type == null) continue;
      const t = String(o.type);
      const OT = store.objTypes || (store.objTypes = {});
      const T = OT[t] || (OT[t] = { b: 0, w: 0 });
      T.c = String(o.category || T.c || ""); T.l = +o.layer || T.l || 0; if (o.category) { T.wd = +o.width || 30; T.ht = +o.height || 30; }
      for (const [x, y] of footprint(o)) {
        const k = x + "," + y, arr = M.get(k);
        if (!arr) M.set(k, [t]); else if (!arr.includes(t)) arr.push(t);
      }
      // keep the raw anchors too, to rebuild footprints once the direction is learned
      const rk = t + "@" + o.position.x + "," + o.position.y;
      const RAW = objIdx.raw || (objIdx.raw = new Map());
      if (!RAW.has(rk)) { RAW.set(rk, o); if (!(T.l <= 1 || OPEN.test(T.c))) objIdx.dirtyStore = true; }
      n++;
    }
    if (n) obstacleCache.key = "";
    if (objIdx.dirtyStore) persistObjs();
  }
  let persistT = 0;
  function persistObjs() {
    clearTimeout(persistT);
    persistT = setTimeout(() => {
      objIdx.dirtyStore = false;
      if (!objIdx.raw) return;
      const out = [];
      for (const o of objIdx.raw.values()) {
        const T = (store.objTypes || {})[String(o.type)];
        if (!T || T.l <= 1 || OPEN.test(T.c)) continue;
        out.push([o.type, o.position.x, o.position.y, Math.round((+o.width || 30) / TILE_PX), Math.round((+o.height || 30) / TILE_PX)].join(","));
      }
      (store.objs || (store.objs = {}))[statsRun.mapKey] = out.slice(-8000).join(";");
      save();
    }, 1500);
  }
  // Back on a map: rebuild its obstacles from what was stored last time.
  function loadObjs(mk) {
    const raw = (store.objs || {})[mk];
    if (!raw) return;
    const list = String(raw).split(";").filter(Boolean).map((r) => { const [t, x, y, w, h] = r.split(",").map(Number); return { type: t, position: { x, y }, width: w * TILE_PX, height: h * TILE_PX }; });
    const keep = objIdx.dirtyStore; addObjects(list); objIdx.dirtyStore = keep;
  }
  function learnObjAt(x, y, what) {
    const types = objMap().get(x + "," + y);
    // learn which way objects extend: a blocked tile just above/below the anchor of a tall object
    if (what === "b" && objIdx.raw) {
      for (const o of objIdx.raw.values()) {
        const h = Math.round((+o.height || 30) / TILE_PX), w = Math.round((+o.width || 30) / TILE_PX), ax = +o.position.x, ay = +o.position.y;
        if (h < 2 || x < ax || x >= ax + w || y === ay || Math.abs(y - ay) >= h) continue;
        if (blocksType(String(o.type)) === 0) continue;
        store.ui.objDir = Math.max(-5, Math.min(5, (store.ui.objDir || 0) + (y > ay ? 1 : -1)));
      }
    }
    if (!types) return;
    for (const t of types) { const T = (store.objTypes || {})[t]; if (T) T[what]++; }
    obstacleCache.key = "";
  }
  const BLOCKY = /wall|block|build|hous|area|fence|grotto|jail|tree|rock|stone|tent|stall|car\b|vehicle|statue|lake|water|river|bush|hedge|shop|booth|sign|lamp|barrel|crate|pole|tower|castle|church|mountain|cliff|igloo|sled|train|bench/i;
  const OPEN = /ground|snow patch|patches|floor|path|road(?! ?block)|grass|carpet|decal|shadow|ice\b/i;
  // 0 = open, 1 = probably an obstacle (avoid), 2 = learned obstacle (never route through)
  function blocksType(t) {
    const T = (store.objTypes || {})[t];
    if (!T) return 0;
    if (T.w >= 2 && T.w >= T.b) return 0;
    if (T.b >= 2 && T.w === 0) return 2;
    if (T.l <= 1 || OPEN.test(T.c)) return 0;
    return BLOCKY.test(T.c) ? 1 : 0;
  }
  const obstacleCache = { key: "", hard: new Set(), soft: new Set() };
  function obstacles() {
    if (obstacleCache.key === statsRun.mapKey + "#" + objMap().size) return obstacleCache;
    const hard = new Set(), soft = new Set();
    // rebuild footprints with the learned direction
    if (objIdx.raw && objDir() && !objIdx.dirBuilt) {
      objIdx.dirBuilt = true; const raws = [...objIdx.raw.values()]; objIdx.map = new Map(); objIdx.raw = new Map(); addObjects(raws);
    }
    const W = walked(), O = openSeen();
    for (const [k, types] of objMap()) {
      if (W.has(k) || O.has(k)) continue; // you've stood there / Torn said you can step there: open
      let b = 0;
      for (const t of types) b = Math.max(b, blocksType(t));
      if (b === 2) hard.add(k); else if (b === 1) soft.add(k);
    }
    obstacleCache.key = statsRun.mapKey + "#" + objMap().size; obstacleCache.hard = hard; obstacleCache.soft = soft;
    return obstacleCache;
  }

  // ============================== 📅 Daily route: once-a-day places + your usual minigames ==============================
  const ONCE_KEYS = ["santa", "wheel", "present"];
  function recordPlace(k) {
    if (!state.pos || !statsRun.mapKey) return;
    const P = (store.places || (store.places = {}))[statsRun.mapKey] || (store.places[statsRun.mapKey] = {});
    const e = P[k] || (P[k] = { x: state.pos.x, y: state.pos.y, days: [] });
    e.x = state.pos.x; e.y = state.pos.y;
    const day = tctDate();
    if (!e.days.includes(day)) { e.days.push(day); if (e.days.length > 30) e.days.shift(); }
    save();
  }
  function placeName(k) {
    const sp = SPECIALS.find((x) => x.k === k);
    if (sp) return sp.icon + " " + (k === "santa" ? "Santa (where you met him)" : sp.name);
    const g = GAMES.find((x) => x.key === k);
    return "🎲 " + (g ? g.name : k);
  }
  function placeDoneToday(k) {
    const d = today();
    if (ONCE_KEYS.includes(k)) return specialDone(d, k);
    const g = d.games[k];
    return g && g.played;
  }
  // Places worth a daily visit: the once-a-day ones, and minigames you've played on 2+ days.
  function dailyPlaces(mk) {
    const P = ((store.places || {})[mk]) || {};
    return Object.entries(P).filter(([k, v]) => ONCE_KEYS.includes(k) || (v.days || []).length >= 2)
      .map(([k, v]) => ({ k, x: v.x, y: v.y, name: placeName(k), days: (v.days || []).length, done: !!placeDoneToday(k) }));
  }
  function dailyRoute() {
    if (!store.ui.dailyOn || !state.pos) return false;
    const todo = dailyPlaces(statsRun.mapKey).filter((p) => !p.done);
    if (!todo.length) return false;
    const OB = obstacles(), K = { walk: walked(), soft: OB.soft, hard: OB.hard, legacy: walls(), open: openSeen() }, E = edges();
    // nearest-first order (few points), then real paths
    const order = [], legs = [], left = todo.slice();
    let prev = state.pos, steps = 0;
    while (left.length && order.length < 5) {
      left.sort((a, b) => cheb(prev, a) - cheb(prev, b));
      const q = left.shift();
      const box = { x0: Math.min(prev.x, q.x) - 15, x1: Math.max(prev.x, q.x) + 15, y0: Math.min(prev.y, q.y) - 15, y1: Math.max(prev.y, q.y) + 15 };
      const path = astar(prev, q, E, box, K);
      if (!path) continue;
      legs.push(path); steps += path.length - 1; prev = q;
      order.push({ x: q.x, y: q.y, cls: "daily", kind: "daily", name: q.name.replace(/^\S+\s/, ""), short: q.name });
    }
    if (!legs.length) return false;
    state.route = { order, legs, steps, skipped: 0, daily: true, sig: "D:" + routeTargetsKey(todo) };
    return true;
  }
  function dailyHtml() {
    const on = !!store.ui.dailyOn, mk = statsRun.mapKey;
    const here = dailyPlaces(mk);
    const others = Object.keys(store.places || {}).filter((k) => k !== mk).map((k) => ({ k, name: store.stats.maps[k] || k, left: dailyPlaces(k).filter((p) => !p.done) })).filter((o) => o.left.length);
    const list = here.length ? here.map((p) => `<span style="${p.done ? "opacity:.55" : ""}">${esc(p.name)} (${p.x}, ${p.y})${p.done ? " ✓" : ""}</span>`).join(" · ") : `<span class="tct-dim">none on this map yet</span>`;
    return `<div class="tct-route"><b>📅 Daily route</b> <span class="tct-dim">once-a-day places + minigames you play on 2+ days, where you played them</span>` +
      `<div>Here: ${list}</div>` +
      (others.length ? `<div class="tct-dim">Other maps: ${others.map((o) => `<b>${esc(o.name)}</b>: ${o.left.map((p) => esc(p.name)).join(", ")}`).join(" · ")}</div>` : "") +
      `<div><button class="tct-btn ${on ? "off" : ""}" data-act="dailyToggle">${on ? "Stop daily route" : "▶ Start daily route"}</button>${on ? ` <span class="tct-dim">the route goes to today's open ones on this map when nothing is in view</span>` : ""}</div></div>`;
  }

  // ============================== 🔁 Sweep route (per map) ==============================
  // A loop over the parts of the map you know you can walk, picked to see as much new ground per step as possible,
  // weighted towards the 10×10 blocks where loot showed up before. When nothing is in view, the route line follows
  // it (next waypoint, then the one after); reaching a waypoint moves on to the next, round and round.
  const SWEEP_BUDGETS = [150, 250, 400, 600];
  function viewR() { return Math.max(4, Math.min(10, store.ui.viewR || 7)); }
  function learnViewR(items) {
    if (!state.pos || !items.length) return;
    let m = 0;
    for (const i of items) m = Math.max(m, Math.abs(i.x - state.pos.x), Math.abs(i.y - state.pos.y));
    if (m > (store.ui.viewR || 0) && m <= 20) store.ui.viewR = m;
  }
  const cheb = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
  function planSweep(budget) {
    const mk = statsRun.mapKey, Wk = walked();
    if (!mk || Wk.size < 20) return { error: "Walk around this map a bit first (the sweep only uses ground you've walked)." };
    budget = budget || store.settings.sweepBudget || 250;
    const R = viewR(), A = AREA, SP = ((store.stats.spots || {})[mk]) || {};
    // blocks: value = 1 for seeing it + up to 4 for past loot there
    const blocks = new Map();
    for (const k of Wk) { const [x, y] = k.split(",").map(Number), bk = Math.floor(x / A) + "," + Math.floor(y / A); if (!blocks.has(bk)) blocks.set(bk, { tiles: [] }); blocks.get(bk).tiles.push({ x, y }); }
    let maxRate = 0;
    const rateOf = (v) => (v ? ((v.seen || 0) + (v.finds || 0)) * 100 / Math.max(v.steps || 0, 40) : 0);
    for (const v of Object.values(SP)) maxRate = Math.max(maxRate, rateOf(v));
    for (const [bk, b] of blocks) {
      const [bi, bj] = bk.split(",").map(Number), cx = bi * A + (A - 1) / 2, cy = bj * A + (A - 1) / 2;
      b.cx = cx; b.cy = cy; b.rate = rateOf(SP[bk]); b.value = 1 + (maxRate ? 4 * b.rate / maxRate : 0);
      // anchor: the walked tile closest to the block centre
      b.anchor = b.tiles.reduce((best, t) => (Math.hypot(t.x - cx, t.y - cy) < Math.hypot(best.x - cx, best.y - cy) ? t : best), b.tiles[0]);
    }
    const list = [...blocks.entries()].map(([bk, b]) => ({ bk, ...b }));
    const covers = (a, b) => Math.abs(a.x - b.cx) <= R + A / 2 - 1 && Math.abs(a.y - b.cy) <= R + A / 2 - 1;
    // greedy: best (new value seen) / (steps to get there)
    const start = state.pos || list[0].anchor;
    const seen = new Set(), way = [];
    let at = start, len = 0;
    for (const b of list) if (covers(start, b)) seen.add(b.bk);
    for (let guard = 0; guard < 40; guard++) {
      let best = null, bestScore = 0;
      for (const c of list) {
        if (way.includes(c.anchor)) continue;
        let gain = 0;
        for (const b of list) if (!seen.has(b.bk) && covers(c.anchor, b)) gain += b.value;
        if (!gain) continue;
        const d = cheb(at, c.anchor) + 1, back = cheb(c.anchor, start);
        if (len + d + back > budget * 1.15) continue;
        const sc = gain / d;
        if (sc > bestScore) { bestScore = sc; best = c; }
      }
      if (!best) break;
      way.push(best.anchor); len += cheb(at, best.anchor); at = best.anchor;
      for (const b of list) if (covers(best.anchor, b)) seen.add(b.bk);
    }
    if (way.length < 2) return { error: "Not enough walked ground on this map for a loop yet." };
    // 2-opt on the loop (start → waypoints → start)
    const P = [start, ...way];
    const tour = P.map((_, i) => i), dist = (i, j) => cheb(P[i], P[j]);
    const tl = () => tour.reduce((s, v, i) => s + dist(v, tour[(i + 1) % tour.length]), 0);
    for (let improved = true, it = 0; improved && it < 50; it++) {
      improved = false;
      for (let i = 1; i < tour.length - 1; i++) for (let j = i + 1; j < tour.length; j++) {
        const a = tour[i - 1], b = tour[i], c = tour[j], d = tour[(j + 1) % tour.length];
        if (dist(a, c) + dist(b, d) < dist(a, b) + dist(c, d) - 0.01) { tour.splice(i, j - i + 1, ...tour.slice(i, j + 1).reverse()); improved = true; }
      }
    }
    const pts = tour.slice(1).map((i) => ({ x: P[i].x, y: P[i].y }));
    // real path around obstacles for the whole loop (start from your position)
    const OB = obstacles(), K = { walk: Wk, soft: OB.soft, hard: OB.hard, legacy: walls(), open: openSeen() }, Wl = edges();
    let steps = 0, prev = start; const legs = [];
    for (const q of [...pts, pts[0]]) {
      const box = { x0: Math.min(prev.x, q.x) - 15, x1: Math.max(prev.x, q.x) + 15, y0: Math.min(prev.y, q.y) - 15, y1: Math.max(prev.y, q.y) + 15 };
      const path = astar(prev, q, Wl, box, K) || [[prev.x, prev.y], [q.x, q.y]];
      legs.push(path); steps += path.length - 1; prev = q;
    }
    const lootBlocks = list.filter((b) => seen.has(b.bk) && b.rate > 0).length;
    const sw = { mk, pts, i: 0, laps: 0, steps, legs, blocks: seen.size, lootBlocks, totalBlocks: list.length, R, at: Date.now(), budget };
    (store.ui.sweeps || (store.ui.sweeps = {}))[mk] = { pts, budget, steps, blocks: seen.size, lootBlocks, totalBlocks: list.length, R, at: sw.at };
    save();
    return sw;
  }
  function startSweep(budget) {
    const sw = planSweep(budget);
    if (sw.error) { flash(sw.error); return; }
    // begin at the waypoint nearest to you
    if (state.pos) { let bi = 0; sw.pts.forEach((p, i) => { if (cheb(state.pos, p) < cheb(state.pos, sw.pts[bi])) bi = i; }); sw.i = bi; }
    state.sweep = sw; store.ui.sweepOn = statsRun.mapKey; save();
    planRoute(); render(); renderTop();
  }
  function stopSweep() { state.sweep = null; store.ui.sweepOn = null; save(); planRoute(); render(); renderTop(); }
  function sweepTick() {
    const sw = state.sweep;
    if (!sw || !state.pos) return;
    if (sw.mk !== statsRun.mapKey) { // other map: load its saved loop if sweeping is on there
      state.sweep = null;
      const s = (store.ui.sweeps || {})[statsRun.mapKey];
      if (store.ui.sweepOn && s) state.sweep = { mk: statsRun.mapKey, pts: s.pts, i: 0, laps: 0, steps: s.steps, blocks: s.blocks, lootBlocks: s.lootBlocks, totalBlocks: s.totalBlocks, R: s.R, budget: s.budget };
      return;
    }
    if (cheb(state.pos, sw.pts[sw.i]) <= 1) { sw.i = (sw.i + 1) % sw.pts.length; if (sw.i === 0) sw.laps++; }
  }
  // Route to the next 3 sweep waypoints (used when there's nothing to pick up in view).
  function sweepRoute() {
    const sw = state.sweep;
    if (!sw || sw.mk !== statsRun.mapKey || !state.pos) return;
    const OB = obstacles(), K = { walk: walked(), soft: OB.soft, hard: OB.hard, legacy: walls(), open: openSeen() }, Wl = edges();
    const order = [], legs = [];
    let prev = state.pos, steps = 0;
    for (let n = 0; n < Math.min(3, sw.pts.length); n++) {
      const q = sw.pts[(sw.i + n) % sw.pts.length];
      const box = { x0: Math.min(prev.x, q.x) - 15, x1: Math.max(prev.x, q.x) + 15, y0: Math.min(prev.y, q.y) - 15, y1: Math.max(prev.y, q.y) + 15 };
      const path = astar(prev, q, Wl, box, K);
      if (!path) break;
      legs.push(path); steps += path.length - 1; prev = q;
      order.push({ x: q.x, y: q.y, cls: "sweep", kind: "sweep", name: `sweep point ${((sw.i + n) % sw.pts.length) + 1}/${sw.pts.length}`, short: `${((sw.i + n) % sw.pts.length) + 1}/${sw.pts.length}` });
    }
    if (legs.length) state.route = { order, legs, steps, skipped: 0, sweep: true, sig: "S:" + sw.mk + ":" + sw.pts.length };
  }
  function sweepHtml() {
    const sw = state.sweep, saved = (store.ui.sweeps || {})[statsRun.mapKey], b = store.settings.sweepBudget || 250;
    const opts = SWEEP_BUDGETS.map((n) => `<option value="${n}" ${n === b ? "selected" : ""}>~${n} steps</option>`).join("");
    const head = `<b>🔁 Sweep route</b> <span class="tct-dim">a loop over this map that sees the most ground per step, weighted to where loot showed up</span>`;
    if (sw) return `<div class="tct-route">${head}<div>Loop: <b>${sw.steps}</b> steps · ${sw.pts.length} points · sees ${sw.blocks}/${sw.totalBlocks} known blocks (${sw.lootBlocks} with past loot) · view ±${sw.R} tiles${sw.laps ? ` · lap ${sw.laps + 1}` : ""}</div>` +
      `<div>Next point: <b>${sw.i + 1}/${sw.pts.length}</b> at (${sw.pts[sw.i].x}, ${sw.pts[sw.i].y}). The route line follows the loop when nothing is in view.</div>` +
      `<div><button class="tct-btn" data-act="sweepStart">↻ Re-plan</button> <select name="sweepBudget">${opts}</select> <button class="tct-btn off" data-act="sweepStop">Stop</button></div></div>`;
    return `<div class="tct-route">${head}<div><button class="tct-btn" data-act="sweepStart">▶ Start sweep</button> <select name="sweepBudget">${opts}</select>` +
      `${saved ? ` <span class="tct-dim">last plan: ${saved.steps} steps, sees ${saved.blocks}/${saved.totalBlocks} blocks</span>` : ""}</div>` +
      `<div class="tct-dim">Only uses ground you've walked on this map (${walked().size} tiles), so it gets better as you explore.</div></div>`;
  }

  // ============================== 🗺 Map preview (new tab) ==============================
  // Everything learned about a map, for the preview tab. Current map: live data; other maps: what was stored.
  function mapView(mk) {
    mk = mk || statsRun.mapKey;
    const cur = mk === statsRun.mapKey;
    const walkedArr = cur ? [...walked()] : String((store.walked || {})[mk] || "").split(";").filter(Boolean);
    const wallsArr = (store.walls || {})[mk] || [];
    const edgesArr = cur ? [...edges()] : ((store.edges || {})[mk] || []);
    const openArr = cur ? [...openSeen()] : String((store.open || {})[mk] || "").split(";").filter(Boolean);
    let anchors;
    if (cur && objIdx.raw) anchors = [...objIdx.raw.values()].map((o) => ({ t: String(o.type), x: +o.position.x, y: +o.position.y, w: Math.max(1, Math.round((+o.width || 30) / TILE_PX)), h: Math.max(1, Math.round((+o.height || 30) / TILE_PX)) }));
    else anchors = String((store.objs || {})[mk] || "").split(";").filter(Boolean).map((r) => { const [t, x, y, w, h] = r.split(","); return { t, x: +x, y: +y, w: +w || 1, h: +h || 1 }; });
    const dir = objDir(), W = new Set(walkedArr), tiles = {}, types = {};
    for (const a of anchors) {
      const T = (store.objTypes || {})[a.t];
      if (!T || T.l <= 1 || OPEN.test(T.c)) continue;
      const v = blocksType(a.t);
      types[a.t] = types[a.t] || { c: T.c, l: T.l, w: T.wd ? Math.round(T.wd / TILE_PX) : a.w, h: T.ht ? Math.round(T.ht / TILE_PX) : a.h, b: T.b, on: T.w, v, n: 0 };
      types[a.t].n++;
      for (let i = 0; i < a.w; i++) for (let j = 0; j < (dir ? a.h : 1); j++) {
        const k = (a.x + i) + "," + (a.y + j * dir);
        const e = tiles[k] || (tiles[k] = { v: 0, t: [] });
        if (!e.t.includes(a.t)) e.t.push(a.t);
        e.v = Math.max(e.v, W.has(k) ? 0 : v);
      }
    }
    const spots = ((store.stats.spots || {})[mk]) || {};
    const r = cur ? state.route : null;
    return {
      key: mk, name: store.stats.maps[mk] || mk, cur, ySign: store.ui.ySign || 1, area: AREA, dir,
      walked: walkedArr, open: openArr, walls: wallsArr, edges: edgesArr, tiles, types, spots,
      places: Object.entries(((store.places || {})[mk]) || {}).map(([k, v]) => ({ k, x: v.x, y: v.y, n: (v.days || []).length, name: placeName(k), done: !!placeDoneToday(k) })),
      pos: cur ? state.pos : null,
      items: cur ? state.items.filter(openable).map((i) => ({ x: i.x, y: i.y, cls: i.cls, name: i.name, col: colorOf(i.cls) })) : [],
      npcs: cur ? (state.npcs || []).map((n) => ({ x: n.x, y: n.y, name: n.name, col: colorOf(n.cls || "npc") })) : [],
      route: r ? [[state.pos.x, state.pos.y], ...r.legs.flatMap((l) => l.slice(1))] : null,
      sweep: (() => { const sw = cur && state.sweep ? state.sweep : (store.ui.sweeps || {})[mk]; return sw ? { pts: sw.pts, legs: sw.legs || null, next: cur && state.sweep ? state.sweep.i : null, steps: sw.steps, blocks: sw.blocks, totalBlocks: sw.totalBlocks, lootBlocks: sw.lootBlocks, on: !!(cur && state.sweep) } : null; })(),
      at: Date.now(),
    };
  }
  function mapList() {
    const keys = new Set([...Object.keys(store.walked || {}), ...Object.keys(store.walls || {}), ...Object.keys(store.objs || {}), ...Object.keys(store.stats.spots || {})]);
    if (statsRun.mapKey) keys.add(statsRun.mapKey);
    return [...keys].filter((k) => k && k !== "unknown").map((k) => ({ key: k, name: store.stats.maps[k] || k, walked: k === statsRun.mapKey ? walked().size : String((store.walked || {})[k] || "").split(";").filter(Boolean).length }))
      .sort((a, b) => (b.key === statsRun.mapKey) - (a.key === statsRun.mapKey) || b.walked - a.walked);
  }
  // The preview is its own tab (christmas_town.php?tctmap=1). This (game) tab feeds it the live map while it's open.
  const LIVE_KEY = "tctHelper.live", PING_KEY = "tctHelper.previewPing", CMD_KEY = "tctHelper.cmd";
  function openMapPreview() {
    const w = window.open(location.origin + "/christmas_town.php?tctmap=1", "tct-map-preview");
    if (!w) { alertBox("Your browser blocked the new tab. Allow pop-ups for torn.com and try again."); return; }
    try { w.focus(); } catch (e) { /* */ }
    publishLive(true);
  }
  function publishLive(force) {
    if (PREVIEW || !statsRun.mapKey) return;
    let ping = 0;
    try { ping = +localStorage.getItem(PING_KEY) || 0; } catch (e) { /* */ }
    if (!force && Date.now() - ping > 6000) return; // no preview open
    try { localStorage.setItem(LIVE_KEY, JSON.stringify(mapView())); } catch (e) { /* quota: preview shows saved data */ }
  }
  if (!PREVIEW) {
    setInterval(() => publishLive(false), 1500);
    window.addEventListener("storage", (e) => {
      if (e.key !== CMD_KEY || !e.newValue) return;
      try {
        const c = JSON.parse(e.newValue);
        if (Date.now() - c.at > 10000) return;
        if (c.cmd === "sweep") { if (c.budget) store.settings.sweepBudget = +c.budget; startSweep(); }
        else if (c.cmd === "stopSweep") stopSweep();
        publishLive(true);
      } catch (err) { /* */ }
    });
  }
  // What the preview tab reads: saved maps from storage + the live map from the game tab.
  const PREVIEW_API = {
    version: VERSION,
    live() { try { const v = JSON.parse(localStorage.getItem(LIVE_KEY) || "null"); return v && Date.now() - v.at < 8000 ? v : null; } catch (e) { return null; } },
    refresh() { try { Object.assign(store, loadStore()); walkCache.key = ""; wallCache.key = ""; } catch (e) { /* */ } },
    current() { const L = this.live(); return L ? L.key : ""; },
    list() {
      this.refresh();
      const L = this.live(), keys = new Set([...Object.keys(store.walked || {}), ...Object.keys(store.walls || {}), ...Object.keys(store.objs || {}), ...Object.keys(store.stats.spots || {})]);
      if (L) keys.add(L.key);
      const arr = [...keys].filter((k) => k && k !== "unknown").map((k) => ({ key: k, name: (L && L.key === k && L.name) || store.stats.maps[k] || k, walked: L && L.key === k ? L.walked.length : String((store.walked || {})[k] || "").split(";").filter(Boolean).length }))
        .sort((a, b) => (L && b.key === L.key) - (L && a.key === L.key) || b.walked - a.walked);
      return JSON.stringify(arr);
    },
    view(mk) { const L = this.live(); if (L && L.key === mk) return JSON.stringify(L); return JSON.stringify(mapView(mk)); },
    sweep(budget) { if (!this.live()) return "Open Christmas Town in another tab first: the sweep is planned there."; localStorage.setItem(CMD_KEY, JSON.stringify({ cmd: "sweep", budget: +budget || 0, at: Date.now() })); return "ok"; },
    stopSweep() { localStorage.setItem(CMD_KEY, JSON.stringify({ cmd: "stopSweep", at: Date.now() })); return "ok"; },
  };
  function mountPreviewPage() {
    const doc = document;
    if (!doc.head) doc.documentElement.appendChild(doc.createElement("head"));
    doc.head.innerHTML = "<meta charset='utf-8'><title>CT Helper · Map preview</title>";
    const st = doc.createElement("style"); st.textContent = PREVIEW_CSS; doc.head.appendChild(st);
    if (doc.body) doc.body.remove();
    const body = doc.createElement("body"); body.innerHTML = PREVIEW_BODY; doc.documentElement.appendChild(body);
    const ping = () => { try { localStorage.setItem(PING_KEY, String(Date.now())); } catch (e) { /* */ } };
    ping(); setInterval(ping, 2000);
    previewController();
  }
  function alertBox(msg) { try { console.warn("[CT Helper] " + msg); } catch (e) { /* */ } flash(msg); }
  const PREVIEW_CSS = `
  :root{color-scheme:dark}
  body{margin:0;background:#101317;color:#e6e9ec;font:13px/1.4 Arial,sans-serif;display:flex;height:100vh;overflow:hidden}
  #side{width:300px;flex:0 0 300px;overflow:auto;padding:10px 12px;border-right:1px solid #2c333b;background:#171b20}
  #main{flex:1;position:relative}
  canvas{display:block;width:100%;height:100%;cursor:grab}
  canvas.drag{cursor:grabbing}
  h1{font-size:15px;margin:0 0 6px;color:#a6e3ae} h2{font-size:12px;margin:12px 0 4px;color:#a6e3ae;text-transform:uppercase;letter-spacing:.5px}
  select,button{background:#0f1215;color:#e6e9ec;border:1px solid #46505a;border-radius:4px;padding:3px 6px;font:12px Arial}
  button{cursor:pointer} button:hover{background:#2a3037}
  label{display:flex;align-items:center;gap:6px;margin:2px 0;cursor:pointer}
  .sw{display:inline-block;width:12px;height:12px;border-radius:2px;border:1px solid #000}
  .dim{color:#a7b0b9} table{border-collapse:collapse;width:100%;font-size:11.5px} td,th{padding:2px 3px;border-bottom:1px solid #262c33;text-align:left;color:#e6e9ec} th{color:#a7b0b9;font-weight:normal}
  td.n{text-align:right} .v2{color:#ff9d9d} .v1{color:#f0d36a} .v0{color:#8be895}
  #tip{position:absolute;pointer-events:none;background:#1b1f24;border:1px solid #46505a;border-radius:6px;padding:5px 8px;font-size:12px;display:none;max-width:320px;box-shadow:0 4px 14px rgba(0,0,0,.5)}
  #hud{position:absolute;left:10px;top:8px;background:rgba(16,19,23,.8);padding:3px 8px;border-radius:5px;font-size:12px}
`;
  const PREVIEW_BODY = `
<div id="side">
  <h1 id="tct-mp">🗺 Map preview</h1>
  <div class="dim" id="ver"></div>
  <div style="margin:8px 0"><select id="map" style="width:100%"></select></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap"><button id="me">🎯 Center on me</button><button id="fit">⤢ Fit map</button><label style="margin:0"><input type="checkbox" id="live" checked> Live</label></div>
  <div class="dim" id="status" style="margin-top:6px"></div>
  <h2>Sweep route</h2>
  <div id="sweepInfo" class="dim"></div>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px"><select id="sweepLen"><option value="150">~150 steps</option><option value="250" selected>~250 steps</option><option value="400">~400 steps</option><option value="600">~600 steps</option></select><button id="sweepGo">▶ Plan &amp; start</button><button id="sweepStop">Stop</button></div>
  <h2>Layers</h2>
  <div id="layers"></div>
  <h2>Counts</h2><div id="counts"></div>
  <h2>Object types (what the script concluded)</h2>
  <div class="dim" style="margin-bottom:4px">Learned from your steps: a blocked step on an object type counts as “blocked”, stepping onto it counts as “walked on”. 2 blocks and no walks → obstacle; walked on at least as often as blocked → open; otherwise a guess from the category.</div>
  <table id="types"></table>
</div>
<div id="main"><canvas id="cv"></canvas><div id="hud"></div><div id="tip"></div></div>
`;
  function previewController() {

  const api = () => PREVIEW_API;
  const LAYERS = [
    ["spots", "Loot spots (gold = loot showed up, brighter = more per step)", "#c9a227", true],
    ["walked", "Walked tiles (known open; darker = Torn says open, not walked yet)", "#2f5577", true],
    ["soft", "Likely obstacles (guess from the object's category)", "#7a5a3c", true],
    ["hard", "Learned obstacles (object types that blocked you)", "#c9692e", true],
    ["walls", "Blocked moves (red lines on tile borders; old blocked tiles shaded)", "#e5483a", true],
    ["places", "Daily places (once-a-day spots + your usual minigames)", "#c58cff", true],
    ["items", "In view now (gifts, keys, chests)", "#7cf08a", true],
    ["route", "Route line", "#ffd54a", true],
    ["sweep", "Sweep loop (numbered points)", "#56c8ff", true],
    ["grid", "Grid & 10×10 blocks", "#3a424b", true],
  ];
  const on = {}; const lay = document.getElementById("layers");
  for (const [k, label, col, def] of LAYERS) { on[k] = def; const l = document.createElement("label"); l.innerHTML = '<input type="checkbox" ' + (def ? "checked" : "") + '> <span class="sw" style="background:' + col + '"></span> ' + label; l.querySelector("input").onchange = (e) => { on[k] = e.target.checked; draw(); }; lay.appendChild(l); }
  const cv = document.getElementById("cv"), ctx = cv.getContext("2d"), tip = document.getElementById("tip"), sel = document.getElementById("map");
  let V = null, cam = { x: 0, y: 0, s: 14 }, fitted = "", walkedSet = new Set(), wallSet = new Set();
  function resize() { const r = cv.parentNode.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0); draw(); }
  window.addEventListener("resize", resize);
  const W = () => cv.width / (window.devicePixelRatio || 1), H = () => cv.height / (window.devicePixelRatio || 1);
  // tile → screen (north up)
  const sy = (y) => (V && V.ySign > 0 ? -y : y);
  const TX = (x) => (x - cam.x) * cam.s + W() / 2, TY = (y) => (sy(y) - cam.y) * cam.s + H() / 2;
  function fromScreen(px, py) { const x = Math.round((px - W() / 2) / cam.s + cam.x), yy = Math.round((py - H() / 2) / cam.s + cam.y); return { x, y: V && V.ySign > 0 ? -yy : yy }; }
  function bounds() {
    const xs = [], ys = [];
    const add = (k) => { const [x, y] = k.split(",").map(Number); xs.push(x); ys.push(sy(y)); };
    V.walked.forEach(add); V.walls.forEach(add); Object.keys(V.tiles).forEach(add);
    if (V.pos) { xs.push(V.pos.x); ys.push(sy(V.pos.y)); }
    if (!xs.length) return null;
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }
  function fit() { const b = V && bounds(); if (!b) return; cam.x = (b.x0 + b.x1) / 2; cam.y = (b.y0 + b.y1) / 2; cam.s = Math.max(2, Math.min(40, Math.min((W() - 40) / (b.x1 - b.x0 + 1), (H() - 40) / (b.y1 - b.y0 + 1)))); draw(); }
  function centerMe() { if (V && V.pos) { cam.x = V.pos.x; cam.y = sy(V.pos.y); if (cam.s < 10) cam.s = 16; draw(); } }
  function rect(x, y, col, inset) { const s = cam.s, i = inset || 0; ctx.fillStyle = col; ctx.fillRect(TX(x) - s / 2 + i, TY(y) - s / 2 + i, s - 2 * i, s - 2 * i); }
  function draw() {
    ctx.fillStyle = "#101317"; ctx.fillRect(0, 0, W(), H());
    if (!V) { ctx.fillStyle = "#a7b0b9"; ctx.font = "14px Arial"; ctx.fillText("Waiting for Christmas Town… keep the Torn tab open.", 20, 30); return; }
    const s = cam.s, vis = (x, y) => { const px = TX(x), py = TY(y); return px > -s && py > -s && px < W() + s && py < H() + s; };
    if (on.spots) for (const [bk, v] of Object.entries(V.spots)) {
      const [bi, bj] = bk.split(",").map(Number), loot = (v.seen || 0) + (v.finds || 0); if (!loot) continue;
      const a = Math.min(0.55, 0.12 + (loot * 100 / Math.max(v.steps || 0, 40)) / 40);
      const x0 = bi * V.area, y0 = bj * V.area, x1 = x0 + V.area - 1, y1 = y0 + V.area - 1;
      const L = Math.min(TX(x0), TX(x1)) - s / 2, T = Math.min(TY(y0), TY(y1)) - s / 2;
      ctx.fillStyle = "rgba(201,162,39," + a.toFixed(2) + ")"; ctx.fillRect(L, T, V.area * s, V.area * s);
    }
    if (on.walked) {
      for (const k of V.open || []) { const [x, y] = k.split(",").map(Number); if (vis(x, y)) rect(x, y, "#223a50", s > 6 ? 0.5 : 0); }
      for (const k of V.walked) { const [x, y] = k.split(",").map(Number); if (vis(x, y)) rect(x, y, "#2f5577", s > 6 ? 0.5 : 0); }
    }
    for (const [k, e] of Object.entries(V.tiles)) {
      if (e.v === 1 && !on.soft || e.v === 2 && !on.hard || e.v === 0) continue;
      const [x, y] = k.split(",").map(Number); if (vis(x, y)) rect(x, y, e.v === 2 ? "#c9692e" : "rgba(122,90,60,.85)", s > 6 ? 0.5 : 0);
    }
    if (on.walls) {
      for (const k of V.walls) { const [x, y] = k.split(",").map(Number); if (vis(x, y)) rect(x, y, "rgba(229,72,58,.28)", s > 6 ? 1 : 0); }
      ctx.strokeStyle = "#ff5a4a"; ctx.lineCap = "round"; ctx.lineWidth = Math.max(2, s / 6); ctx.beginPath();
      for (const k of V.edges || []) {
        const [[ax, ay], [bx, by]] = k.split("|").map((t) => t.split(",").map(Number));
        if (!vis(ax, ay) && !vis(bx, by)) continue;
        const mx = (TX(ax) + TX(bx)) / 2, my = (TY(ay) + TY(by)) / 2, hs = s / 2;
        if (ax !== bx && ay !== by) { ctx.moveTo(mx - hs / 2, my - hs / 2); ctx.lineTo(mx + hs / 2, my + hs / 2); ctx.moveTo(mx + hs / 2, my - hs / 2); ctx.lineTo(mx - hs / 2, my + hs / 2); }
        else if (ax !== bx) { ctx.moveTo(mx, my - hs); ctx.lineTo(mx, my + hs); } else { ctx.moveTo(mx - hs, my); ctx.lineTo(mx + hs, my); }
      }
      ctx.stroke(); ctx.lineCap = "butt";
    }
    if (on.places) for (const pl of V.places || []) {
      const px = TX(pl.x), py = TY(pl.y), r = Math.max(7, s / 1.8);
      ctx.fillStyle = pl.done ? "rgba(197,140,255,.35)" : "#c58cff"; ctx.strokeStyle = "#1b0d2a"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(px, py - r); ctx.lineTo(px + r, py); ctx.lineTo(px, py + r); ctx.lineTo(px - r, py); ctx.closePath(); ctx.fill(); ctx.stroke();
      if (s >= 8) { ctx.fillStyle = "#e6e9ec"; ctx.font = "11px Arial"; ctx.fillText(pl.name + (pl.done ? " ✓" : ""), px + r + 3, py + 4); }
    }
    if (on.grid && s >= 6) {
      ctx.strokeStyle = "rgba(58,66,75,.35)"; ctx.lineWidth = 1; ctx.beginPath();
      const a = fromScreen(0, 0), b = fromScreen(W(), H());
      for (let x = Math.min(a.x, b.x) - 1; x <= Math.max(a.x, b.x) + 1; x++) { const px = TX(x) - s / 2; ctx.moveTo(px, 0); ctx.lineTo(px, H()); }
      for (let yy = Math.min(sy(a.y), sy(b.y)) - 1; yy <= Math.max(sy(a.y), sy(b.y)) + 1; yy++) { const py = (yy - cam.y) * s + H() / 2 - s / 2; ctx.moveTo(0, py); ctx.lineTo(W(), py); }
      ctx.stroke();
    }
    if (on.grid) { // 10×10 block lines
      ctx.strokeStyle = "rgba(120,130,140,.35)"; ctx.lineWidth = 1; ctx.beginPath();
      const a = fromScreen(0, 0), b = fromScreen(W(), H()), A = V.area;
      for (let x = Math.floor(Math.min(a.x, b.x) / A) * A; x <= Math.max(a.x, b.x) + A; x += A) { const px = TX(x) - s / 2; ctx.moveTo(px, 0); ctx.lineTo(px, H()); }
      const ylo = Math.min(a.y, b.y), yhi = Math.max(a.y, b.y);
      for (let y = Math.floor(ylo / A) * A; y <= yhi + A; y += A) { const py = V.ySign > 0 ? TY(y - 1) + s / 2 : TY(y) - s / 2; ctx.moveTo(0, py); ctx.lineTo(W(), py); }
      ctx.stroke();
    }
    if (on.sweep && V.sweep && V.sweep.pts && V.sweep.pts.length) {
      const S = V.sweep, line = S.legs ? S.legs.flatMap((l, i) => (i ? l.slice(1) : l)) : S.pts.concat([S.pts[0]]).map((p) => [p.x, p.y]);
      ctx.strokeStyle = "rgba(86,200,255,.85)"; ctx.lineWidth = Math.max(2, s / 6); ctx.setLineDash([s / 2, s / 3]); ctx.beginPath();
      line.forEach((p, i) => { const x = Array.isArray(p) ? p[0] : p.x, y = Array.isArray(p) ? p[1] : p.y; i ? ctx.lineTo(TX(x), TY(y)) : ctx.moveTo(TX(x), TY(y)); }); ctx.stroke(); ctx.setLineDash([]);
      S.pts.forEach((p, i) => { const r = Math.max(6, s / 2.2); ctx.fillStyle = i === S.next ? "#56c8ff" : "#0d2a38"; ctx.strokeStyle = "#56c8ff"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(TX(p.x), TY(p.y), r, 0, 7); ctx.fill(); ctx.stroke(); ctx.fillStyle = i === S.next ? "#001018" : "#bfe9ff"; ctx.font = "bold " + Math.max(9, Math.min(14, r)) + "px Arial"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(i + 1), TX(p.x), TY(p.y) + 0.5); });
      ctx.textAlign = "start"; ctx.textBaseline = "alphabetic";
    }
    if (on.route && V.route && V.route.length > 1) {
      ctx.strokeStyle = "rgba(0,0,0,.7)"; ctx.lineWidth = Math.max(3, s / 4) + 3; ctx.lineJoin = "round"; ctx.beginPath();
      V.route.forEach(([x, y], i) => (i ? ctx.lineTo(TX(x), TY(y)) : ctx.moveTo(TX(x), TY(y)))); ctx.stroke();
      ctx.strokeStyle = "#ffd54a"; ctx.lineWidth = Math.max(3, s / 4); ctx.setLineDash([s / 1.5, s / 3]); ctx.stroke(); ctx.setLineDash([]);
    }
    if (on.items) for (const it of V.items.concat(V.npcs)) { ctx.fillStyle = it.col; ctx.strokeStyle = "#000"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(TX(it.x), TY(it.y), Math.max(3.5, s / 2.4), 0, 7); ctx.fill(); ctx.stroke(); }
    if (V.pos) { ctx.fillStyle = "#fff"; ctx.strokeStyle = "#000"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(TX(V.pos.x), TY(V.pos.y), Math.max(4.5, s / 2), 0, 7); ctx.fill(); ctx.stroke(); }
    document.getElementById("hud").textContent = V.name + (V.cur ? " · live" : " · saved") + " · zoom " + s.toFixed(0) + " px/tile";
  }
  function sidebar() {
    const nSoft = Object.values(V.tiles).filter((e) => e.v === 1).length, nHard = Object.values(V.tiles).filter((e) => e.v === 2).length;
    const S = V.sweep, si = document.getElementById("sweepInfo");
    si.innerHTML = S ? (S.on ? "<b style='color:#56c8ff'>On</b> · " : "Saved plan · ") + S.steps + " steps, " + S.pts.length + " points, sees " + S.blocks + "/" + S.totalBlocks + " known blocks (" + S.lootBlocks + " with past loot)" + (S.on && S.next != null ? " · next point " + (S.next + 1) : "") : "No sweep planned for this map yet.";
    document.getElementById("counts").innerHTML = "<div>Walked tiles: <b>" + V.walked.length.toLocaleString() + "</b></div><div>Blocked moves: <b>" + (V.edges || []).length + "</b>" + (V.walls.length ? " <span class='dim'>(+" + V.walls.length + " old blocked tiles)</span>" : "") + "</div><div>Daily places: <b>" + (V.places || []).length + "</b></div><div>Learned obstacle tiles: <b>" + nHard + "</b> · likely: <b>" + nSoft + "</b></div><div>Loot spots: <b>" + Object.values(V.spots).filter((v) => (v.seen || 0) + (v.finds || 0)).length + "</b> blocks</div>" +
      "<div class='dim'>Tall objects extend " + (V.dir > 0 ? "up the y axis" : V.dir < 0 ? "down the y axis" : "— not learned yet (only their base row counts)") + ".</div>" + (V.pos ? "<div>You: <b>(" + V.pos.x + ", " + V.pos.y + ")</b></div>" : "");
    const rows = Object.entries(V.types).sort((a, b) => b[1].v - a[1].v || (b[1].b + b[1].on) - (a[1].b + a[1].on) || b[1].n - a[1].n);
    const vt = (v, t) => v === 2 ? "<span class='v2'>blocks</span>" : v === 1 ? "<span class='v1'>probably blocks</span>" : (t.on ? "<span class='v0'>open</span>" : "<span class='v0'>open (guess)</span>");
    document.getElementById("types").innerHTML = "<tr><th>Type · category</th><th>size</th><th class='n'>×</th><th class='n'>blocked</th><th class='n'>walked on</th><th>verdict</th></tr>" +
      (rows.length ? rows.slice(0, 120).map(([t, x]) => "<tr><td>" + t + " · " + (x.c || "?").replace(/[<&]/g, "") + "</td><td>" + x.w + "×" + x.h + "</td><td class='n'>" + x.n + "</td><td class='n'>" + x.b + "</td><td class='n'>" + x.on + "</td><td>" + vt(x.v, x) + "</td></tr>").join("") : "<tr><td colspan='6' class='dim'>No map objects recorded for this map yet: walk around a bit.</td></tr>");
  }
  function load(keepCam) {
    const A = api(); const st = document.getElementById("status");
    if (!A) { st.textContent = "Loading…"; return; }
    document.getElementById("ver").textContent = "CT Helper " + A.version;
    try {
      const list = JSON.parse(A.list()), want = sel.value || A.current();
      if (sel.options.length !== list.length || [...sel.options].some((o, i) => o.value !== list[i].key)) {
        sel.innerHTML = list.map((m) => "<option value='" + m.key + "'>" + m.name.replace(/[<&']/g, "") + " (" + m.walked + " tiles)</option>").join("");
      }
      sel.value = list.some((m) => m.key === want) ? want : (list[0] && list[0].key) || "";
      if (!sel.value) { st.textContent = "No maps mapped yet: walk around Christmas Town."; return; }
      V = JSON.parse(A.view(sel.value));
      st.textContent = "Updated " + new Date(V.at).toLocaleTimeString() + (V.cur ? " · current map" : " · not the map you're on");
      if (fitted !== V.key) { fitted = V.key; fit(); }
      sidebar(); draw();
    } catch (e) { st.textContent = "Couldn't read the map data: " + e.message; }
  }
  sel.onchange = () => { fitted = ""; load(); };
  document.getElementById("sweepGo").onclick = () => { const A = api(); if (!A) return; if (sel.value !== A.current()) { document.getElementById("sweepInfo").textContent = "Switch to the map you're on: the sweep is planned for your current map."; return; } const r = A.sweep(document.getElementById("sweepLen").value); if (r !== "ok") document.getElementById("sweepInfo").textContent = r; load(); };
  document.getElementById("sweepStop").onclick = () => { const A = api(); if (A) { A.stopSweep(); load(); } };
  document.getElementById("fit").onclick = fit;
  document.getElementById("me").onclick = centerMe;
  setInterval(() => { if (document.getElementById("live").checked && !document.hidden) load(true); }, 1500);
  // pan / zoom / hover
  let drag = null;
  cv.addEventListener("mousedown", (e) => { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }; cv.classList.add("drag"); });
  window.addEventListener("mouseup", () => { drag = null; cv.classList.remove("drag"); });
  cv.addEventListener("wheel", (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; const wx = (mx - W() / 2) / cam.s + cam.x, wy = (my - H() / 2) / cam.s + cam.y; cam.s = Math.max(1.5, Math.min(60, cam.s * (e.deltaY < 0 ? 1.2 : 1 / 1.2))); cam.x = wx - (mx - W() / 2) / cam.s; cam.y = wy - (my - H() / 2) / cam.s; draw(); }, { passive: false });
  cv.addEventListener("mousemove", (e) => {
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    if (drag) { cam.x = drag.cx - (e.clientX - drag.x) / cam.s; cam.y = drag.cy - (e.clientY - drag.y) / cam.s; draw(); tip.style.display = "none"; return; }
    if (!V) return;
    const t = fromScreen(mx, my), k = t.x + "," + t.y, lines = ["<b>(" + t.x + ", " + t.y + ")</b>"];
    if (V.pos && V.pos.x === t.x && V.pos.y === t.y) lines.push("You are here");
    if (V.walls.includes(k)) lines.push("<span class='v1'>Old blocked tile (from before edge walls): avoided if possible</span>");
    const eds = (V.edges || []).filter((e) => e.split("|").includes(k));
    if (eds.length) lines.push("<span class='v2'>Blocked moves from here: " + eds.map((e) => { const o = e.split("|").find((q) => q !== k).split(",").map(Number), dx = o[0] - t.x, dy = (o[1] - t.y) * (V.ySign > 0 ? 1 : -1); return (dy > 0 ? "N" : dy < 0 ? "S" : "") + (dx > 0 ? "E" : dx < 0 ? "W" : ""); }).join(", ") + "</span>");
    for (const pl of V.places || []) if (pl.x === t.x && pl.y === t.y) lines.push("◆ " + pl.name + " (played on " + pl.n + " day" + (pl.n === 1 ? "" : "s") + ")" + (pl.done ? " · done today" : ""));
    if (V.walked.includes(k)) lines.push("<span class='v0'>Walked (open)</span>");
    const e2 = V.tiles[k];
    if (e2) for (const ty of e2.t) { const x = V.types[ty]; if (x) lines.push(x.c + " (type " + ty + ", " + x.w + "×" + x.h + "): " + (x.v === 2 ? "<span class='v2'>blocks</span>" : x.v === 1 ? "<span class='v1'>probably blocks</span>" : "<span class='v0'>open</span>") + " · blocked " + x.b + ", walked on " + x.on); }
    for (const it of V.items.concat(V.npcs)) if (it.x === t.x && it.y === t.y) lines.push("● " + String(it.name).replace(/[<&]/g, ""));
    const bk = Math.floor(t.x / V.area) + "," + Math.floor(t.y / V.area), sp = V.spots[bk];
    if (sp && (sp.seen || sp.finds)) lines.push("<span class='dim'>Block " + bk + ": " + ((sp.seen || 0) + (sp.finds || 0)) + " loot in " + (sp.steps || 0) + " steps</span>");
    if (lines.length === 1) lines.push("<span class='dim'>Unknown (not walked, no object)</span>");
    tip.innerHTML = lines.join("<br>"); tip.style.display = "block";
    tip.style.left = Math.min(mx + 14, W() - 330) + "px"; tip.style.top = Math.min(my + 14, H() - 120) + "px";
  });
  cv.addEventListener("mouseleave", () => { tip.style.display = "none"; });
  resize(); load();

  }

  // ---- best route: 8-direction A* around learned walls + best order over ≤10 targets ----
  const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  function astar(a, b, W, box, K) {
    const key = (x, y) => x + "," + y;
    // step cost: walked tiles 1, unknown 1.3, probable obstacles 15; learned walls / obstacles are not entered
    // Step costs: known-open 1, unknown 1.1, probable obstacle 15; tiles walked this session +0.35 and tiles an
    // earlier leg already uses +0.6, so routes prefer new ground over going back the same way.
    const cost = (k) => {
      if (!K) return 1;
      let c = K.walk.has(k) || (K.open && K.open.has(k)) ? 1 : K.soft.has(k) ? 15 : K.legacy && K.legacy.has(k) ? 8 : 1.1;
      if (K.used && K.used.has(k)) c += 0.6;
      else if (recentTiles.has(k)) c += 0.35;
      return c;
    };
    const blocked = (k) => !!(K && K.hard.has(k));
    // W = blocked moves (tile borders / diagonals)
    if (a.x === b.x && a.y === b.y) return [[a.x, a.y]];
    const h = (x, y) => Math.max(Math.abs(x - b.x), Math.abs(y - b.y));
    // binary heap on f = g + h
    const heap = [], push = (n) => { heap.push(n); let i = heap.length - 1; while (i) { const pi = (i - 1) >> 1; if (heap[pi][0] <= heap[i][0]) break; [heap[pi], heap[i]] = [heap[i], heap[pi]]; i = pi; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    push([h(a.x, a.y), 0, a.x, a.y]);
    const open = heap, g = new Map([[key(a.x, a.y), 0]]), from = new Map();
    let guard = 0;
    while (open.length && guard++ < 40000) {
      const [, gc, x, y] = pop();
      if (x === b.x && y === b.y) {
        const path = [[x, y]];
        let k = key(x, y);
        while (from.has(k)) { const pr = from.get(k); path.push(pr); k = key(pr[0], pr[1]); }
        return path.reverse();
      }
      if (gc > (g.get(key(x, y)) ?? Infinity)) continue;
      const pr = from.get(key(x, y)), pdx = pr ? x - pr[0] : 0, pdy = pr ? y - pr[1] : 0;
      for (const [dx, dy] of DIRS8) {
        const nx = x + dx, ny = y + dy, nk = key(nx, ny);
        if (nx < box.x0 || nx > box.x1 || ny < box.y0 || ny > box.y1) continue;
        if (blocked(nk) && !(nx === b.x && ny === b.y)) continue;
        if (W.has(edgeKey(x, y, nx, ny))) continue; // that exact move was blocked (diagonals are separate)
        // Same step count either way, but a diagonal uncovers a new row and column: prefer diagonals, in long runs.
        const ng = gc + cost(nk) + (dx && dy ? 0 : 0.02) + (pr && (dx !== pdx || dy !== pdy) ? 0.004 : 0);
        if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); from.set(nk, [x, y]); push([ng + h(nx, ny), ng, nx, ny]); }
      }
    }
    return null;
  }
  // Keep the current route while you're on it: trim the walked part; re-plan only when something changed.
  function routeTargetsKey(list) { return list.map((t) => t.x + "," + t.y).sort().join(";"); }
  function trimRoute(r) {
    const P = state.pos, at = (pt) => pt[0] === P.x && pt[1] === P.y;
    for (let guard = 0; guard < 4 && r.legs.length; guard++) {
      const leg = r.legs[0], i = leg.findIndex(at);
      if (i < 0) {
        // not on this leg: maybe already on the next one (stepped onto a stop and kept going)
        if (r.legs.length > 1 && r.legs[1].some(at) && leg[leg.length - 1]) { r.legs.shift(); r.order.shift(); continue; }
        return false;
      }
      if (i > 0) r.legs[0] = leg.slice(i);
      if (r.legs[0].length <= 1) { r.legs.shift(); r.order.shift(); continue; } // reached this stop
      break;
    }
    if (!r.legs.length) return false;
    r.steps = r.legs.reduce((a, l) => a + l.length - 1, 0);
    return true;
  }
  function routeStillOpen(r) {
    const E = edges(), H = obstacles().hard;
    for (const leg of r.legs) for (let i = 1; i < leg.length; i++) {
      const [ax, ay] = leg[i - 1], [bx, by] = leg[i];
      if (E.has(edgeKey(ax, ay, bx, by))) return false;
      if (i < leg.length - 1 && H.has(bx + "," + by)) return false;
    }
    return true;
  }
  function planRoute() {
    if (!store.settings.route || !state.pos) { state.route = null; return; }
    const P = state.pos;
    // Targets: everything you can take; chests only up to the number of matching keys you hold.
    const keysLeft = {};
    for (const k of state.keys) if (k.metal) keysLeft[k.metal] = (keysLeft[k.metal] || 0) + k.qty;
    const cands = state.items.filter(openable).map((i) => ({ ...i, d0: distTo(i.x, i.y) }))
      .sort((a, b) => (isShared(b) - isShared(a)) || a.d0 - b.d0);
    const targets = [];
    for (const i of cands) {
      if (i.d0 === 0) continue;
      if (isShared(i) && store.settings.keyedOnly) { if (!(keysLeft[i.metal] > 0)) continue; keysLeft[i.metal]--; }
      targets.push(i);
      if (targets.length >= 10) break;
    }
    // Same goals as the route you're following? Keep it (just trim what you walked).
    const old = state.route;
    if (old) {
      let want = "";
      if (targets.length) want = "T:" + routeTargetsKey(targets);
      else {
        const todo = store.ui.dailyOn ? dailyPlaces(statsRun.mapKey).filter((q) => !q.done) : [];
        if (todo.length) want = "D:" + routeTargetsKey(todo);
        else if (state.sweep && state.sweep.mk === statsRun.mapKey) want = "S:" + state.sweep.mk + ":" + state.sweep.pts.length;
      }
      if (want && trimRoute(old) && routeStillOpen(old)) {
        const have = old.sweep || old.daily ? old.sig : "T:" + routeTargetsKey(old.order);
        if (have === want) return;
      }
    }
    state.route = null;
    if (!targets.length) { if (!dailyRoute()) sweepRoute(); return; }
    const W = edges();
    const pts = [P, ...targets];
    const OB = obstacles(), K = { walk: walked(), soft: OB.soft, hard: OB.hard, legacy: walls(), open: openSeen() };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), M = 15;
    const box = { x0: Math.min(...xs) - M, x1: Math.max(...xs) + M, y0: Math.min(...ys) - M, y1: Math.max(...ys) + M };
    const n = pts.length, D = [], PATH = [];
    for (let i = 0; i < n; i++) { D.push(new Array(n).fill(Infinity)); PATH.push(new Array(n).fill(null)); }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const path = astar(pts[i], pts[j], W, box, K);
      if (path) { D[i][j] = D[j][i] = path.length - 1; PATH[i][j] = path; PATH[j][i] = path.slice().reverse(); }
    }
    // Held-Karp over the targets (open path from you). Shared chests cost extra the later you reach them.
    const T = n - 1, full = (1 << T) - 1;
    const best = new Map(); // key mask*16+last → {cost, dist, prev}
    for (let j = 1; j <= T; j++) if (D[0][j] < Infinity) {
      const dist = D[0][j];
      best.set((1 << (j - 1)) * 16 + j, { cost: dist + (isShared(pts[j]) ? 0.5 * dist : 0), dist, prev: 0 });
    }
    for (let mask = 1; mask <= full; mask++) for (let last = 1; last <= T; last++) {
      const cur = best.get(mask * 16 + last);
      if (!cur) continue;
      for (let j = 1; j <= T; j++) {
        const bit = 1 << (j - 1);
        if (mask & bit || D[last][j] === Infinity) continue;
        const dist = cur.dist + D[last][j];
        const cost = cur.cost + D[last][j] + (isShared(pts[j]) ? 0.5 * dist : 0);
        const k = (mask | bit) * 16 + j, ex = best.get(k);
        if (!ex || cost < ex.cost) best.set(k, { cost, dist, prev: last });
      }
    }
    // Take the cheapest end state that visits the most targets.
    let endK = null, endV = null, endCount = -1;
    for (const [k, v] of best) {
      const mask = Math.floor(k / 16), cnt = mask.toString(2).split("1").length - 1;
      if (cnt > endCount || (cnt === endCount && v.cost < endV.cost)) { endK = k; endV = v; endCount = cnt; }
    }
    if (!endV) return;
    const order = [];
    let mask = Math.floor(endK / 16), last = endK % 16;
    while (last) { order.unshift(last); const v = best.get(mask * 16 + last); mask &= ~(1 << (last - 1)); last = v.prev; }
    // Real legs in that order: each one avoids the tiles of the legs before it (no going and coming back the same way).
    const legs = [], used = new Set();
    let at = 0;
    for (const j of order) {
      const K2 = Object.assign({}, K, { used });
      const lg = astar(pts[at], pts[j], W, box, K2) || PATH[at][j];
      legs.push(lg);
      for (const [x, y] of lg) used.add(x + "," + y);
      at = j;
    }
    const steps = legs.reduce((a, l) => a + l.length - 1, 0);
    state.route = { order: order.map((j) => pts[j]), legs, steps, skipped: T - order.length };
  }
  // First leg as grouped arrows, e.g. "↗2 ↑1".
  function legArrows(leg) {
    const out = [];
    const ys = store.ui.ySign || 1;
    for (let i = 1; i < leg.length; i++) {
      const dx = leg[i][0] - leg[i - 1][0], dyUp = (leg[i][1] - leg[i - 1][1]) * ys;
      const a = ARROWS[(Math.round(Math.atan2(dyUp, dx) / (Math.PI / 4)) + 8) % 8];
      if (out.length && out[out.length - 1][0] === a) out[out.length - 1][1]++; else out.push([a, 1]);
    }
    return out.map(([a, n]) => a + n).join(" ");
  }
  // Small map: walls, route, targets, you.
  function miniMapSvg() {
    const r = state.route, P = state.pos;
    if (!r || !P) return "";
    const pts = [[P.x, P.y], ...r.legs.flat()];
    let x0 = Math.min(...pts.map((p) => p[0])) - 2, x1 = Math.max(...pts.map((p) => p[0])) + 2;
    let y0 = Math.min(...pts.map((p) => p[1])) - 2, y1 = Math.max(...pts.map((p) => p[1])) + 2;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, c = Math.max(3, Math.min(10, Math.floor(Math.min(240 / w, 120 / h))));
    const ys = store.ui.ySign || 1;
    const X = (x) => (x - x0) * c + c / 2, Y = (y) => (ys > 0 ? (y1 - y) : (y - y0)) * c + c / 2;
    let out = `<svg class="tct-mini" width="${w * c}" height="${h * c}" viewBox="0 0 ${w * c} ${h * c}">` +
      `<rect width="100%" height="100%" fill="#111418" rx="4"/>`;
    const inBox = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
    // where loot has shown up on this map (10×10 blocks, brighter = more loot per step)
    const SP = ((store.stats.spots || {})[statsRun.mapKey]) || {};
    for (const [bk, v] of Object.entries(SP)) {
      const [bi, bj] = bk.split(",").map(Number), bx = bi * AREA, by = bj * AREA, loot = (v.seen || 0) + (v.finds || 0);
      if (!loot) continue;
      const a = Math.min(0.55, 0.12 + (loot * 100 / Math.max(v.steps || 0, 40)) / 40);
      const xa = Math.max(bx, x0), xb = Math.min(bx + AREA - 1, x1), ya = Math.max(by, y0), yb = Math.min(by + AREA - 1, y1);
      if (xa > xb || ya > yb) continue;
      const top = ys > 0 ? Y(yb) : Y(ya);
      out += `<rect x="${X(xa) - c / 2}" y="${top - c / 2}" width="${(xb - xa + 1) * c}" height="${(yb - ya + 1) * c}" fill="rgba(255,213,74,${a.toFixed(2)})"><title>Loot here before: ${loot} in ${v.steps || 0} steps</title></rect>`;
    }
    for (const k of walked()) {
      const [x, y] = k.split(",").map(Number);
      if (inBox(x, y)) out += `<rect x="${X(x) - c / 2}" y="${Y(y) - c / 2}" width="${c}" height="${c}" fill="rgba(160,200,255,.13)"/>`;
    }
    const OB = obstacles();
    for (const [set, col] of [[OB.soft, "rgba(150,110,80,.55)"], [OB.hard, "#8a5a3c"]]) for (const k of set) {
      const [x, y] = k.split(",").map(Number);
      if (inBox(x, y)) out += `<rect x="${X(x) - c / 2}" y="${Y(y) - c / 2}" width="${c}" height="${c}" fill="${col}"/>`;
    }
    for (const k of walls()) {
      const [x, y] = k.split(",").map(Number);
      if (x < x0 || x > x1 || y < y0 || y > y1) continue;
      out += `<rect x="${X(x) - c / 2}" y="${Y(y) - c / 2}" width="${c}" height="${c}" fill="rgba(90,70,54,.6)"/>`;
    }
    for (const k of edges()) {
      const [[ax, ay], [bx, by]] = k.split("|").map((t) => t.split(",").map(Number));
      if (!inBox(ax, ay) && !inBox(bx, by)) continue;
      const mx = (X(ax) + X(bx)) / 2, my = (Y(ay) + Y(by)) / 2, hc = c / 2;
      const seg = ax !== bx && ay !== by ? [mx - hc / 2, my - hc / 2, mx + hc / 2, my + hc / 2] : ax !== bx ? [mx, my - hc, mx, my + hc] : [mx - hc, my, mx + hc, my];
      out += `<line x1="${seg[0]}" y1="${seg[1]}" x2="${seg[2]}" y2="${seg[3]}" stroke="#ff5a4a" stroke-width="${Math.max(1.5, c / 5)}" stroke-linecap="round"/>`;
    }
    const line = [[P.x, P.y], ...r.legs.flatMap((l) => l.slice(1))].map(([x, y]) => `${X(x)},${Y(y)}`).join(" ");
    out += `<polyline points="${line}" fill="none" stroke="#ffd54a" stroke-width="${Math.max(1.5, c / 4)}" stroke-linejoin="round" stroke-dasharray="${c / 1.5} ${c / 3}"/>`;
    r.order.forEach((t, i) => {
      out += `<circle cx="${X(t.x)}" cy="${Y(t.y)}" r="${Math.max(2.5, c / 2.2)}" fill="${colorOf(t.cls)}" stroke="#000" stroke-width="1"><title>${i + 1}. ${esc(t.name)}</title></circle>`;
    });
    out += `<circle cx="${X(P.x)}" cy="${Y(P.y)}" r="${Math.max(3, c / 2)}" fill="#fff" stroke="#000" stroke-width="1.5"><title>You</title></circle>`;
    return out + `</svg>`;
  }
  function routeHtml() {
    const r = state.route;
    if (!store.settings.route || !r) return "";
    const stops = r.order.map((t, i) => `<span style="color:${inkOf(t.cls)}">${i + 1}.${ICON[t.cls] || "🎁"}${t.kind === "item" ? "" : " " + esc(String(t.short || t.name).replace(/^🔑\s*/, ""))}</span>`).join(" → ");
    return `<div class="tct-route"><div><b>${r.daily ? "📅 Daily" : r.sweep ? "🔁 Sweep" : "🧭 Best route"}</b> <span class="tct-dim">${r.steps} steps · ${r.order.length} stop${r.order.length === 1 ? "" : "s"}` +
      `${r.skipped ? ` · ${r.skipped} unreachable` : ""}</span><div>${stops}</div>` +
      `<div>Next: <span class="tct-answer" style="font-size:14px">${legArrows(r.legs[0])}</span> <span class="tct-dim">to ${esc(r.order[0].name)}</span></div>` +
      `<div class="tct-dim"><button class="tct-cb-x" data-combo="mapPreview" title="Open the map preview in a new tab" style="font-size:12px">🗺 Map preview</button> This map: ${walked().size.toLocaleString()} tiles walked · ${edges().size} blocked moves · ${obstacles().hard.size} obstacle tiles learned · ${obstacles().soft.size} likely. The route avoids obstacles and prefers paths you've walked.</div></div>${miniMapSvg()}</div>`;
  }

  // NPC element → its tile (via the same calibration as the route line) → the NPC's name in the map data.
  function npcRoleAt(el) {
    try {
      const cal = calibrate();
      if (!cal) return null;
      const lr = cal.layer.getBoundingClientRect(), r = el.getBoundingClientRect();
      const x = Math.round((r.left - lr.left + r.width / 2 - cal.ox) / cal.Tx), y = Math.round((r.top - lr.top + r.height / 2 - cal.oy) / cal.Ty);
      const n = state.npcs.find((q) => q.x === x && q.y === y);
      return n ? n.role : null;
    } catch (e) { return null; }
  }

  // ---- route line on the real map (only when the map can be lined up from items with a unique picture) ----
  const urlPath = (u) => { try { return new URL(u, location.href).pathname; } catch (e) { return String(u || ""); } };
  function calibrate() {
    const layer = document.querySelector(".items-layer");
    if (!layer) return null;
    const lr = layer.getBoundingClientRect();
    const scale = layer.offsetWidth ? lr.width / layer.offsetWidth || 1 : 1;
    const dom = new Map(), dup = new Set();
    for (const el of layer.querySelectorAll(".ct-item")) {
      const img = el.querySelector("img");
      if (!img) continue;
      const k = urlPath(img.getAttribute("src")), r = el.getBoundingClientRect();
      if (dom.has(k)) dup.add(k);
      dom.set(k, { cx: (r.left - lr.left + r.width / 2) / scale, cy: (r.top - lr.top + r.height / 2) / scale });
    }
    const dataCount = new Map();
    for (const i of state.items) { const k = urlPath(i.src); dataCount.set(k, (dataCount.get(k) || 0) + 1); }
    const pairs = state.items.filter((i) => { const k = urlPath(i.src); return dom.has(k) && !dup.has(k) && dataCount.get(k) === 1; })
      .map((i) => ({ x: i.x, y: i.y, ...dom.get(urlPath(i.src)) }));
    let Tx = null, Ty = null;
    for (let a = 0; a < pairs.length; a++) for (let b = a + 1; b < pairs.length; b++) {
      const A = pairs[a], B = pairs[b];
      if (Tx == null && A.x !== B.x) Tx = (B.cx - A.cx) / (B.x - A.x);
      if (Ty == null && A.y !== B.y) Ty = (B.cy - A.cy) / (B.y - A.y);
    }
    // Remember the scale (all maps) and the layer offset (per map): one item in view is then enough.
    const C = store.ui.cal || (store.ui.cal = {}), mk = statsRun.mapKey;
    if (Tx == null && Ty == null) {
      const sc = C._scale, at = C[mk];
      if (sc && pairs.length) {
        const A = pairs[0], ox = A.cx - sc.Tx * A.x, oy = A.cy - sc.Ty * A.y;
        C[mk] = { ox, oy };
        return { layer, Tx: sc.Tx, Ty: sc.Ty, ox, oy };
      }
      if (sc && at && !pairs.length) return { layer, Tx: sc.Tx, Ty: sc.Ty, ox: at.ox, oy: at.oy };
      return null;
    }
    if (Tx == null) Tx = Math.abs(Ty);
    if (Ty == null) Ty = -Math.abs(Tx) * (store.ui.ySign || 1);
    if (Math.abs(Tx) < 5 || Math.abs(Math.abs(Tx) / Math.abs(Ty) - 1) > 0.2) return null; // tiles must be square
    const A = pairs[0], ox = A.cx - Tx * A.x, oy = A.cy - Ty * A.y;
    for (const q of pairs) if (Math.hypot(ox + Tx * q.x - q.cx, oy + Ty * q.y - q.cy) > Math.abs(Tx) / 3) return null;
    C._scale = { Tx, Ty }; C[mk] = { ox, oy };
    return { layer, Tx, Ty, ox, oy };
  }
  function drawOverlay() {
    let svg = document.getElementById("tct-route-svg");
    const r = state.route;
    const cal = store.settings.route && store.settings.routeOverlay && r && state.pos ? calibrate() : null;
    if (!cal) { if (svg) svg.remove(); return; }
    if (!svg || svg.parentNode !== cal.layer) {
      if (svg) svg.remove();
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.id = "tct-route-svg";
      cal.layer.appendChild(svg);
    }
    const px = (x) => cal.ox + cal.Tx * x, py = (y) => cal.oy + cal.Ty * y;
    const pts = [[state.pos.x, state.pos.y], ...r.legs.flatMap((l) => l.slice(1))].map(([x, y]) => `${px(x).toFixed(1)},${py(y).toFixed(1)}`).join(" ");
    const sw = Math.max(3, Math.abs(cal.Tx) / 7);
    const html = `<polyline points="${pts}" fill="none" stroke="rgba(0,0,0,.65)" stroke-width="${sw + 3}" stroke-linejoin="round" stroke-linecap="round"/>` +
      `<polyline points="${pts}" fill="none" stroke="#ffd54a" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="${sw * 2.5} ${sw * 1.5}"/>` +
      r.order.map((t, i) => `<circle cx="${px(t.x)}" cy="${py(t.y)}" r="${sw * 2.2}" fill="rgba(12,14,18,.9)" stroke="${colorOf(t.cls)}" stroke-width="2"/>` +
        `<text x="${px(t.x)}" y="${py(t.y) + sw * 0.9}" text-anchor="middle" font-family="Arial" font-weight="700" font-size="${sw * 2.6}" fill="${colorOf(t.cls)}">${i + 1}</text>`).join("");
    if (svg.__html !== html) { svg.innerHTML = html; svg.__html = html; }
  }

  function nearbyList() {
    return state.items.filter(openable).map((i) => ({ ...i, dist: distTo(i.x, i.y), arrow: arrowTo(i.x, i.y) }))
      .sort((a, b) => a.rank - b.rank || (a.dist ?? 0) - (b.dist ?? 0));
  }
  function lockIcon(i) {
    if (i.kind !== "chest" || !i.metal) return "";
    return haveKey(i.metal) ? ` <span title="You have the key">🔓</span>` : ` <span title="No ${i.metal} key" class="tct-dim">🔒</span>`;
  }

  // ============================== minigames ==============================

  // Word list + anagram index, rebuilt only when the extra words change.
  let wordCache = null;
  const sortLetters = (w) => w.replace(/[^A-Z]/gi, "").toUpperCase().split("").sort().join("");
  function words() {
    if (wordCache) return wordCache;
    const extra = String(store.customWords || "").split(/[\n,]+/).map((w) => w.trim().toLowerCase()).filter(Boolean);
    const list = [...new Set([...BASE_WORDS, ...extra])].map((w) => w.toUpperCase());
    const anagram = new Map();
    for (const w of list) {
      const k = sortLetters(w);
      if (!anagram.has(k)) anagram.set(k, []);
      anagram.get(k).push(w);
    }
    return (wordCache = { list, anagram });
  }

  function markGame(key, field) {
    if (field === "played" || field === "won") recordPlace(key);
    const d = today();
    const g = d.games[key] || (d.games[key] = { played: false, won: false });
    g[field] = true;
    if (!g.at) g.at = Date.now();
    if (field === "won") { g.played = true; if (!g.wonAt) g.wonAt = Date.now(); }
    save();
  }

  function onGame(body, d) {
    const prevKey = state.game && state.game.key;
    const isStart = body && body.action === "start" && body.gameType;
    // Some games (wheel, present, wreath, Santa Claws) only ever send "complete": count them as played then.
    const doneKey = !isStart && body && body.gameType && /^complete$/i.test(body.action || "") ? canonGame(body.gameType) : null;
    if (doneKey) markGame(doneKey, "played");
    if (isStart) {
      const key = canonGame(body.gameType);
      markGame(key, "played");
      // A combination chest you get to try is a spawn you found (once: a reopened chest resumes with lastCombination / attempt > 0).
      if (key === "combinationchest" && !(d && ((Array.isArray(d.lastCombination) && d.lastCombination.length) || Number(d.attempt) > 0))) statsFind("combo");
      if (state.game) endGame();
      state.game = { key, name: gameName(key) };
      const tip = esc((GAME_BY_KEY[key] || {}).tip || "Good luck!");
      if (key === "wordfixer" && assistOn(key)) solveWordFixer(d.progress && d.progress.word);
      else if (key === "hangman" && assistOn(key)) hangmanStart(d.progress && d.progress.words);
      else if (key === "garland" && assistOn(key)) garlandStart(d);
      else if (key === "wreath" && store.settings.wreathGuard) wreathStart(d);
      else if (key === "combinationchest" && store.settings.comboSolver) {
        state.game.isCombo = true;
        combo.open = true; combo.autoOpened = true; clearTimeout(combo.closeT); combo.closePending = false;
        combo.hist = []; combo.cacheKey = ""; combo.netOk = false; combo.attemptsLeft = null;
        comboFromNet(body, d);
      }
      else state.game.html = tip;
    } else if (state.game) {
      const k = state.game.key;
      if (d.finished && k !== "hangman") endGame();
      else if (k === "wordfixer" && assistOn(k)) {
        if (d.progress && d.progress.word) solveWordFixer(d.progress.word);
      } else if (k === "hangman" && assistOn(k)) {
        const letter = body && body.result && body.result.character;
        if (d.mistakes >= 6 || d.finished || /congrat/i.test(d.message || "")) endGame();
        else if (letter) hangmanGuess(String(letter).toUpperCase(), Array.isArray(d.positions) ? d.positions : []);
      } else if (k === "wreath" && state.game.wreath) {
        wreathUpdate(d);
      } else if (state.game.isCombo) {
        comboFromNet(body, d);
        if (comboDone()) comboClose(3000);
        else if (combo.attemptsLeft === 0) comboClose(4000);
      } else if (k === "garland" && state.game.garland) {
        const grid = garlandGrid(d);
        if (grid) garlandRecount(grid);
      }
    }
    const gk = (state.game && state.game.key) || prevKey;
    let won;
    if (gk === "combinationchest") {
      // The start reply can carry the chest's prize list: only count it once the chest actually opens.
      won = !isStart && (d.success === true || combo.hist.some((h) => h.f === "ggg") || /congrat|unlocked|opened the chest/i.test(d.message || ""));
      if (won && Array.isArray(d.prizes)) recordPrizes(d.prizes);
    } else {
      // A coupon game is "won" when Torn hands out a Prize Coupon.
      if (Array.isArray(d.prizes)) {
        won = d.prizes.some((p) => p && (p.category === "coupon" || /prize coupon/i.test(p.name || "")));
        recordPrizes(d.prizes);
        state.gamePrizes = { at: Date.now(), names: d.prizes.map((p) => String((p && (p.name || p.title)) || "").toLowerCase()).filter(Boolean) };
      } else won = /congrat|you (have )?won|you win/i.test(d.message || "") && !/no coupon/i.test(d.message || "");
    }
    const wonKey = doneKey || (state.game && state.game.key) || prevKey;
    if (won && wonKey) markGame(wonKey, "won");
    renderTop();
  }

  // ---- Word Fixer ----
  function solveWordFixer(jumbled) {
    if (!jumbled) return;
    const hits = words().anagram.get(sortLetters(String(jumbled))) || [];
    state.game.html = hits.length
      ? `Scrambled <b>${esc(String(jumbled).toUpperCase())}</b> → <span class="tct-answer">${hits.map(esc).join(" / ")}</span><div class="tct-dim">Type it yourself.</div>`
      : `No match for <b>${esc(jumbled)}</b>. When you solve it, add it under Settings → Extra words.`;
  }

  // ---- Hangman ----
  function hangmanStart(lengths) {
    const L = (Array.isArray(lengths) ? lengths : [lengths]).map(Number).filter((n) => n > 0);
    state.game.hm = {
      lengths: L, guessed: [],
      list: words().list.filter((w) => {
        const parts = w.split(" ");
        return parts.length === L.length && parts.every((p, i) => p.length === L[i]);
      }),
    };
    hangmanRender();
  }

  function hangmanGuess(letter, positions) {
    const hm = state.game.hm;
    if (!hm) return;
    hm.guessed.push(letter);
    hm.list = hm.list.filter((w) => {
      if (!positions.length) return !w.includes(letter);
      const count = w.split("").filter((c) => c === letter).length;
      return count === positions.length && positions.every((i) => w[i] === letter);
    });
    hangmanRender();
  }

  function hangmanRender() {
    const hm = state.game.hm;
    const freq = {};
    for (const w of hm.list) for (const c of new Set(w.replace(/[^A-Z]/g, ""))) if (!hm.guessed.includes(c)) freq[c] = (freq[c] || 0) + 1;
    let best = Object.entries(freq).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5)
      .map(([c, n]) => `${c} <span class="tct-dim">(${Math.round((n / hm.list.length) * 100)}%)</span>`);
    if (!best.length) best = "ETAOINSRHLDCUMFPGWYBVKXJQZ".split("").filter((c) => !hm.guessed.includes(c)).slice(0, 5);
    const shown = hm.list.slice(0, 20);
    state.game.html =
      `Pattern: ${hm.lengths.join(" + ")} letters · guessed: ${esc(hm.guessed.join(" ") || "—")}` +
      `<div>Best letters: <span class="tct-answer">${best.join(", ")}</span></div>` +
      (hm.list.length
        ? `<div>${hm.list.length} possible: ${shown.map((w) => `<b>${esc(w)}</b>`).join(", ")}${hm.list.length > shown.length ? "…" : ""}</div>`
        : `<div class="tct-dim">No word in the list fits. Guess common letters; add the answer under Settings → Extra words afterwards.</div>`);
  }

  // ---- Garland Assemble ----
  // Grid: tails[row][col] = {imageName, rotation, connections} | null; ends: [{position:[row,col], side}]
  // Each click on a tile rotates it +90°. We solve with backtracking and mark how many clicks each tile needs.
  const G_DIRS = { t: [-1, 0], b: [1, 0], l: [0, -1], r: [0, 1] };
  const G_OPP = { t: "b", b: "t", l: "r", r: "l" };
  const normRot = (r) => (((Number(r) || 0) % 360) + 360) % 360;

  function tileConns(img, rot) {
    rot = normRot(rot);
    if (/cross/i.test(img)) return ["t", "r", "b", "l"];
    if (/straight/i.test(img)) return rot % 180 === 0 ? ["l", "r"] : ["t", "b"];
    if (/angle/i.test(img)) return { 0: ["r", "t"], 90: ["r", "b"], 180: ["b", "l"], 270: ["l", "t"] }[rot] || null;
    return null;
  }
  function tileRotations(cell) {
    const img = cell.imageName || "";
    if (/cross/i.test(img)) return [normRot(cell.rotation)];
    if (/straight/i.test(img)) return [0, 90];
    if (/angle/i.test(img)) return [0, 90, 180, 270];
    return [normRot(cell.rotation)];
  }
  function clicksNeeded(cell, target) {
    const img = cell.imageName || "", cur = normRot(cell.rotation);
    if (/straight/i.test(img)) return cur % 180 === target % 180 ? 0 : 1;
    if (/angle/i.test(img)) return ((target - cur + 360) % 360) / 90;
    return 0;
  }

  function garlandGrid(d) {
    for (const c of [d, d && d.progress, d && d.board, d && d.grid]) {
      if (c && Array.isArray(c.tails) && Array.isArray(c.ends)) return c;
    }
    return null;
  }

  function solveGarland(grid) {
    const T = grid.tails, R = T.length, C = (T[0] || []).length;
    const has = (a, b) => a >= 0 && a < R && b >= 0 && b < C && T[a][b] != null;
    const endAt = {};
    for (const e of grid.ends || []) if (e && Array.isArray(e.position)) endAt[e.position[0] + "_" + e.position[1]] = e.side;
    const cells = [];
    for (let a = 0; a < R; a++) for (let b = 0; b < C; b++) if (has(a, b)) cells.push([a, b]);
    const pick = {};

    const fits = (a, b, conns) => {
      const end = endAt[a + "_" + b];
      if (end && !conns.includes(end)) return false;
      for (const dir of ["t", "b", "l", "r"]) {
        const na = a + G_DIRS[dir][0], nb = b + G_DIRS[dir][1];
        const open = conns.includes(dir);
        if (!has(na, nb)) { if (open && dir !== end) return false; continue; }
        const other = pick[na + "_" + nb];
        if (other && open !== other.conns.includes(G_OPP[dir])) return false;
      }
      return true;
    };
    const go = (i) => {
      if (i === cells.length) return true;
      const [a, b] = cells[i], cell = T[a][b];
      for (const rot of tileRotations(cell)) {
        const conns = tileConns(cell.imageName || "", rot) || cell.connections || [];
        if (!fits(a, b, conns)) continue;
        pick[a + "_" + b] = { rot, conns };
        if (go(i + 1)) return true;
        delete pick[a + "_" + b];
      }
      return false;
    };
    return go(0) ? pick : null;
  }

  function garlandStart(d) {
    const grid = garlandGrid(d);
    if (!grid) { state.game.html = "Couldn't read the puzzle. Rotate so both ends join with no gaps."; return; }
    const sol = solveGarland(grid);
    if (!sol) { state.game.html = "No solution found for this board. Rotate so both ends join with no gaps."; return; }
    state.game.garland = { sol, rows: grid.tails.length, cols: (grid.tails[0] || []).length, counts: {} };
    garlandRecount(grid);
    state.game.timer = setInterval(garlandMark, 700);
  }

  function garlandRecount(grid) {
    const g = state.game.garland;
    g.counts = {};
    let total = 0;
    for (const [k, v] of Object.entries(g.sol)) {
      const [a, b] = k.split("_").map(Number);
      const n = clicksNeeded(grid.tails[a][b], v.rot);
      g.counts[k] = n;
      total += n;
    }
    garlandHtml(total);
    setTimeout(garlandMark, 50);
  }
  function garlandHtml(total) {
    state.game.html = total
      ? `Click each <span class="tct-answer">numbered</span> tile that many times (<b>${total}</b> clicks in all). Go slowly; the number goes down as you click. Leave unmarked tiles alone.`
      : `<span class="tct-answer">All tiles are in place.</span>`;
  }

  function garlandTiles() {
    const rows = document.querySelectorAll('div[class^="ctMiniGameWrapper"] div[class^="fixedSizeBoard"] div[class^="tileRow"]');
    const out = [];
    rows.forEach((row, a) => {
      let tiles = row.querySelectorAll(':scope > div[class^="tile"]');
      if (!tiles.length) tiles = row.querySelectorAll('div[class^="tile"]');
      tiles.forEach((el, b) => out.push([a, b, el]));
    });
    return out;
  }

  function garlandMark() {
    const g = state.game && state.game.garland;
    if (!g) return;
    for (const [a, b, el] of garlandTiles()) {
      const n = g.counts[a + "_" + b] || 0;
      const want = n > 0 ? String(n) : null;
      if (el.getAttribute("data-tct-garland") !== want) {
        if (want) el.setAttribute("data-tct-garland", want);
        else el.removeAttribute("data-tct-garland");
      }
      if (!el.__tctBound) {
        el.__tctBound = true;
        el.addEventListener("click", () => {
          const gg = state.game && state.game.garland;
          if (!gg) return;
          const k = a + "_" + b;
          if (gg.counts[k] > 0) {
            gg.counts[k]--;
            garlandHtml(Object.values(gg.counts).reduce((s, x) => s + x, 0));
            garlandMark();
            renderTop();
          }
        }, true);
      }
    }
  }

  // ---- Christmas Wreath: count ornaments, block misclicks (they take time off) ----
  // Only ever STOPS a click from reaching the game; never clicks anything itself.
  const WREATH_TOTAL = 42;
  function wreathStart(d) {
    state.game.wreath = { found: 0, seen: new WeakSet(), blocked: 0, server: false };
    wreathUpdate(d);
  }
  function wreathServerCount(d) {
    const p = (d && d.progress) || {};
    for (const v of [p.found, p.foundDecorations, p.clickedDecorations, p.clicked]) if (Array.isArray(v)) return v.length;
    for (const v of [p.found, p.foundCount, p.clicked, p.score, d && d.found, d && d.score]) {
      if (typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v))) return +v;
    }
    return null;
  }
  function wreathUpdate(d) {
    const w = state.game.wreath;
    const n = wreathServerCount(d);
    if (n != null) { w.server = true; w.found = Math.min(WREATH_TOTAL, n); }
    wreathHtml();
  }
  function wreathHtml() {
    const w = state.game.wreath;
    const done = w.found >= WREATH_TOTAL;
    // All found: show the wreath again (the hide assist) so misses can end the game quickly.
    if (done) document.documentElement.setAttribute("data-tct-wreath-done", "1");
    else document.documentElement.removeAttribute("data-tct-wreath-done");
    state.game.html = (done
      ? `<span class="tct-answer">All ${WREATH_TOTAL} ornaments found.</span> The wreath is back and nothing is blocked: miss on purpose to end the game fast.`
      : `Ornaments found: <span class="tct-answer">${w.found} / ${WREATH_TOTAL}</span>`) +
      (done ? "" : `<div class="tct-dim">Clicks on the background are blocked${w.blocked ? ` (${w.blocked} so far)` : ""}. Hold Alt to click through anyway.</div>`);
  }
  const wreathActive = () => !!(store.settings.wreathGuard && state.game && state.game.key === "wreath" && state.game.wreath);

  // Torn's own count in the game header, e.g. "Found 42 ornaments". Wins over counting clicks.
  function tornWreathCount() {
    const root = document.querySelector('div[class^="ctMiniGameWrapper"]') || document.querySelector(".content-wrapper") || document.body;
    const m = (root.textContent || "").match(/Found\s+(\d+)\s+ornaments?/i);
    return m ? +m[1] : null;
  }
  function syncWreathCount() {
    const w = state.game && state.game.wreath;
    if (!w) return;
    const n = tornWreathCount();
    if (n != null && (!w.server || w.found !== Math.min(WREATH_TOTAL, n))) { w.server = true; w.found = Math.min(WREATH_TOTAL, n); wreathHtml(); renderTop(); }
  }
  // Decide once per press: let it through (ornament / button / all found) or block it (background).
  function wreathClassify(e) {
    syncWreathCount();
    const board = document.querySelector('div[class^="ctMiniGameWrapper"]');
    const t = e.target;
    if (!board || !(t instanceof Element) || !board.contains(t) || e.altKey) return { block: false };
    if (t.closest("button, a, input, select, textarea, [role=button]")) return { block: false };
    if (t.closest('[class*="header"], [class*="Header"], [class*="title"], [class*="Title"], [class*="timer"], [class*="Timer"]')) return { block: false };
    if (t.tagName === "CANVAS") return { block: false }; // can't tell ornaments apart on a canvas
    if (state.game.wreath.found >= WREATH_TOTAL) return { block: false }; // all found (per Torn's header): hands off
    if (t === board) return { block: true };
    const br = board.getBoundingClientRect(), r = t.getBoundingClientRect();
    const boardArea = br.width * br.height;
    if (boardArea > 0 && (r.width * r.height) / boardArea > 0.15) return { block: true }; // big = background / wreath
    if (t.matches("img[alt='christmas wreath']")) return { block: true };
    return { block: false, ornament: t.closest("img") || t };
  }
  let wreathPress = null;
  function wreathGuard(e) {
    if (!wreathActive()) { wreathPress = null; return; }
    if (e.type === "pointerdown" || !wreathPress || Date.now() - wreathPress.at > 1500) {
      const c = wreathClassify(e);
      wreathPress = { block: c.block, at: Date.now() };
      const w = state.game.wreath;
      if (c.block) { w.blocked++; showBlocked(e); wreathHtml(); renderTop(); }
      else if (c.ornament && !w.server && !w.seen.has(c.ornament)) {
        w.seen.add(c.ornament);
        w.found = Math.min(WREATH_TOTAL, w.found + 1);
        wreathHtml(); renderTop();
      }
    }
    if (!wreathPress.block) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function showBlocked(e) {
    const x = e.clientX, y = e.clientY;
    if (!isFinite(x) || !isFinite(y)) return;
    const dot = document.createElement("div");
    dot.className = "tct-blocked";
    dot.style.left = x + "px"; dot.style.top = y + "px";
    document.body.appendChild(dot);
    setTimeout(() => dot.remove(), 450);
  }
  for (const type of ["pointerdown", "mousedown", "touchstart", "pointerup", "mouseup", "touchend", "click"]) {
    window.addEventListener(type, wreathGuard, { capture: true, passive: false });
  }

  // ---- shared ----
  function endGame() {
    if (state.game && state.game.timer) clearInterval(state.game.timer);
    if (state.game && state.game.isCombo) comboClose(comboDone() ? 3000 : 4000);
    for (const el of document.querySelectorAll("[data-tct-garland]")) el.removeAttribute("data-tct-garland");
    document.documentElement.removeAttribute("data-tct-wreath-done");
    state.game = null;
    state.lastGameEnd = Date.now();
    renderTop();
  }

  // ============================== combination chest solver ==============================
  // Mastermind-style: 3 different digits 1–9 (no repeats), 4 tries. Feedback per digit: g = right position,
  // y = in the code but wrong position, x = not in the code. The helper suggests and can pre-set the dials once; UNLOCK is yours.
  const COMBO_TRIES = 4;
  const combo = { open: false, hist: [], autoAt: "", cacheKey: "", cache: null };
  function comboCodes() {
    const out = [];
    for (let a = 1; a <= 9; a++) for (let b = 1; b <= 9; b++) for (let c = 1; c <= 9; c++) {
      if (a === b || a === c || b === c) continue; // Torn never repeats a digit
      out.push("" + a + b + c);
    }
    return out;
  }
  function comboFb(g, c) {
    const r = ["x", "x", "x"], left = {};
    for (let i = 0; i < 3; i++) { if (g[i] === c[i]) r[i] = "g"; else left[c[i]] = (left[c[i]] || 0) + 1; }
    for (let i = 0; i < 3; i++) if (r[i] !== "g" && left[g[i]] > 0) { r[i] = "y"; left[g[i]]--; }
    return r.join("");
  }
  function comboSolve() {
    const key = "h:" + combo.attemptsLeft + ":" + combo.hist.map((h) => h.g + h.f).join(",");
    if (combo.cacheKey === key) return combo.cache;
    const all = comboCodes();
    const known = combo.hist.filter((h) => !h.f.includes("?"));
    const cand = all.filter((c) => known.every((h) => comboFb(h.g, c) === h.f));
    const triesLeft = combo.attemptsLeft != null ? combo.attemptsLeft : COMBO_TRIES - combo.hist.length;
    let best = null;
    if (cand.length && triesLeft > 0) {
      if (!combo.hist.length) best = { g: "123", worst: null }; // opening guess: 123
      else if (cand.length <= 2 || triesLeft === 1) best = { g: cand[0], worst: cand.length - 1, sure: cand.length === 1 };
      else {
        const candSet = new Set(cand);
        for (const g of all) {
          const buckets = new Map();
          for (const c of cand) { const f = comboFb(g, c); buckets.set(f, (buckets.get(f) || 0) + 1); }
          let worst = 0, sq = 0;
          for (const [f, n] of buckets) { const left = f === "ggg" ? 0 : n; if (left > worst) worst = left; sq += left * left; }
          // Most distinct colour patterns first (with 2 tries left that is exactly your win chance), then a guess that
          // could itself be the code, then the smaller expected leftover.
          const score = [-buckets.size, candSet.has(g) ? 0 : 1, sq];
          if (!best || score[0] < best.s[0] || (score[0] === best.s[0] && (score[1] < best.s[1] || (score[1] === best.s[1] && score[2] < best.s[2])))) {
            best = { g, worst, parts: buckets.size, s: score, inCand: candSet.has(g) };
          }
        }
      }
    }
    combo.cacheKey = key;
    combo.cache = { cand, best, triesLeft };
    return combo.cache;
  }
  const COMBO_ICON = { x: "⬛", y: "🟨", g: "🟩" };
  function comboHtml() {
    const { cand, best, triesLeft } = comboSolve();
    const solved = combo.hist.some((h) => h.f === "ggg");
    const rows = combo.hist.map((h, i) => `<div class="tct-cb-row"><span class="tct-dim">#${i + 1}</span>` +
      [0, 1, 2].map((j) => `<button class="tct-cb-cell ${h.f[j] === "?" ? "q" : h.f[j]}" data-combo="cycle" data-i="${i}" data-j="${j}" title="Tap to change the colour">${h.g[j]}</button>`).join("") +
      `<span class="tct-dim">${[...h.f].map((f) => COMBO_ICON[f] || "❔").join("")}</span><button class="tct-cb-x" data-combo="del" data-i="${i}" title="Remove this try">✕</button></div>`).join("");
    // Big suggestion line, always first.
    let next, why = "";
    if (solved) next = `<span class="tct-answer">Opened 🎉</span>`;
    else if (!cand.length) next = `<span style="color:var(--tct-bad)">No code fits these colours</span>`, why = "Check the colours below (tap a digit to fix).";
    else if (triesLeft <= 0) next = `<span class="tct-dim">No tries left</span>`, why = `Still possible: ${cand.slice(0, 12).join(", ")}`;
    else {
      const sure = cand.length === 1;
      next = `${sure ? "The code is" : "Next:"} <span class="tct-cb-big">${best.g}</span>`;
      why = sure ? "Set the dials and press UNLOCK."
        : !combo.hist.length ? "Opening guess. The helper reads the colours after you press UNLOCK."
        : triesLeft === 1 || best.parts == null ? `${triesLeft === 1 ? "Last try: " : ""}1 in ${cand.length}.`
        : triesLeft === 2 ? `Then you'll know it in ${best.parts} of ${cand.length} cases${best.inCand ? "; could be it now" : ""}.`
        : `Splits ${cand.length} codes into ${best.parts} colour patterns${best.inCand ? "; could be it" : ""}.`;
    }
    const list = cand.length && !solved && cand.length > 1 && cand.length <= 40 ? `Possible (${cand.length}): ${cand.join(" ")}`
      : cand.length > 40 && !solved ? `${cand.length} codes still possible.` : "";
    const unread = combo.hist.some((h) => h.f.includes("?"));
    const manual = combo.manual || unread
      ? `<div class="tct-cb-manual">${best && !solved && cand.length ? `<button class="tct-btn tct-cb-add" data-combo="add" data-g="${best.g}">I tried ${best.g}</button>` : ""}` +
        `<span class="tct-dim"> or another: </span><input class="tct-cb-in" maxlength="3" inputmode="numeric" placeholder="e.g. 456"><button class="tct-btn tct-cb-add off" data-combo="addOther">Add</button></div>` : "";
    return `<div class="tct-gb-title"><span>🔢 Combination chest <span class="tct-dim">· ${Math.max(0, triesLeft)} of ${COMBO_TRIES} tries left</span></span>` +
      `<span><button class="tct-cb-x" data-combo="manual" title="Enter a guess by hand">✎</button><button class="tct-cb-x" data-combo="reset" title="Start over">↺</button><button class="tct-cb-x" data-combo="close" title="Close">✕</button></span></div>` +
      `<div class="tct-cb-next">${next}</div>` +
      (why ? `<div class="tct-dim">${why}</div>` : "") +
      (combo.attemptsLeft != null && COMBO_TRIES - combo.attemptsLeft > combo.hist.length && !solved
        ? `<div style="color:var(--tct-gold)">Chest reopened: Torn only tells the last try, so earlier tries aren't counted. ✎ to add them.</div>` : "") +
      (list ? `<div class="tct-dim">${list}</div>` : "") +
      (rows ? `<div style="margin-top:4px">${rows}</div><div class="tct-dim">${unread ? `<span style="color:var(--tct-gold)">Couldn't read some colours: tap the dashed digits to set them.</span> ` : combo.hist.some((h) => h.auto) ? "Read from the lock. " : ""}Tap a digit to correct its colour: ⬛ not in the code → 🟨 wrong position → 🟩 right position.</div>` : "") +
      manual;
  }
  // Close a solver that opened by itself (chest game / lock screen), after an optional delay to show the result.
  function comboClose(delay) {
    if (!combo.autoOpened) return;
    if (delay && combo.closePending) return; // already counting down: don't restart it on every check
    clearTimeout(combo.closeT);
    combo.closePending = !!delay;
    combo.closeT = setTimeout(() => {
      combo.closePending = false;
      if (!combo.autoOpened) return;
      combo.open = false; combo.autoOpened = false;
      combo.hist = []; combo.attemptsLeft = null; combo.cacheKey = ""; combo.netOk = false;
      if (state.game && state.game.isCombo) state.game = null;
      for (const el of document.querySelectorAll("[data-tct-target],[data-tct-ok]")) { el.removeAttribute("data-tct-target"); el.removeAttribute("data-tct-ok"); }
      const lb = document.getElementById("tct-lockbadges"); if (lb) lb.remove();
      renderTop();
    }, delay || 0);
  }
  const comboDone = () => combo.hist.some((h) => h.f === "ggg");

  function onComboClick(e) {
    const b = e.target.closest("[data-combo]");
    if (!b) return;
    e.preventDefault();
    const act = b.dataset.combo;
    if (act === "open") { combo.open = true; combo.autoOpened = false; clearTimeout(combo.closeT); combo.closePending = false; }
    else if (act === "mapPreview") { openMapPreview(); return; }
    else if (act === "manual") { combo.manual = !combo.manual; }
    else if (act === "close") { combo.open = false; if (state.game && state.game.isCombo) state.game.isCombo = false; }
    else if (act === "reset") { combo.hist = []; }
    else if (act === "add") { if (combo.hist.length < COMBO_TRIES) combo.hist.push({ g: b.dataset.g, f: "xxx" }); }
    else if (act === "addOther") {
      const v = (b.parentElement.querySelector(".tct-cb-in") || {}).value || "";
      if (!/^[1-9]{3}$/.test(v) || new Set(v).size < 3) { b.parentElement.querySelector(".tct-cb-in").style.outline = "2px solid #ff8a8a"; return; }
      if (combo.hist.length < COMBO_TRIES) combo.hist.push({ g: v, f: "xxx" });
    } else if (act === "cycle") {
      const h = combo.hist[+b.dataset.i], j = +b.dataset.j;
      const nxt = { x: "y", y: "g", g: "x", "?": "x" }[h.f[j]];
      h.f = h.f.slice(0, j) + nxt + h.f.slice(j + 1);
    } else if (act === "del") combo.hist.splice(+b.dataset.i, 1);
    if (document.activeElement && document.activeElement.classList.contains("tct-cb-in")) document.activeElement.blur();
    renderTop();
  }
  // Open by itself when you step onto a combination chest (once per chest).
  // ---- read guesses + colours by themselves ----
  // Whole words only (class names, picture file names, reply values): "digitRed" → red, "none" → nothing.
  const CW_G = new Set(["green", "correct", "right", "exact"]);
  const CW_Y = new Set(["yellow", "orange", "amber", "present", "misplaced", "partial", "exists", "exist"]);
  const CW_X = new Set(["red", "grey", "gray", "absent", "incorrect", "wrong", "miss", "missed"]);
  const COLOR_WORD = (v) => {
    const toks = String(v == null ? "" : v).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/);
    const joined = toks.join(" ");
    if (/\b(wrong|incorrect) (position|place|spot)\b|\bnot in (position|place)\b/.test(joined)) return "y";
    if (toks.some((t) => CW_G.has(t))) return "g";
    if (toks.some((t) => CW_Y.has(t))) return "y";
    if (toks.some((t) => CW_X.has(t))) return "x";
    return null;
  };
  function pushGuess(g, f, src) {
    if (!/^[1-9]{3}$/.test(g)) return false;
    const last = combo.hist[combo.hist.length - 1];
    if (last && last.g === g && last.auto) { if (!f.includes("?") && last.f !== f) { last.f = f; combo.cacheKey = ""; } return true; }
    if (combo.hist.length >= COMBO_TRIES) return false;
    combo.hist.push({ g, f, auto: src });
    combo.cacheKey = "";
    return true;
  }
  // Torn's reply format for the lock isn't documented: look for a 3-digit guess in what was sent and 3 colours /
  // states in the reply. Whatever is found here wins over reading the screen.
  const CHECK = { 0: "x", 1: "y", 2: "g" };
  function comboFromNet(body, d) {
    try {
      // Torn's format: request {action:"complete", result:{combination:[1,5,6]}} → reply {check:[1,2,1], attempt:3,
      // success:false}. The start reply of a reopened chest has lastCombination + check + attempt.
      if (d && (Array.isArray(d.check) || typeof d.attempt === "number" || d.success != null)) {
        if (typeof d.attempt === "number") {
          const left = Math.max(0, COMBO_TRIES - d.attempt);
          if (combo.attemptsLeft !== left) combo.cacheKey = "";
          combo.attemptsLeft = left;
        }
        const comb = body && body.result && body.result.combination;
        const arr = Array.isArray(comb) && comb.length === 3 ? comb : Array.isArray(d.lastCombination) && d.lastCombination.length === 3 ? d.lastCombination : null;
        const guess = arr ? arr.join("") : null;
        if (guess && d.success === true) { combo.netOk = true; pushGuess(guess, "ggg", "net"); return; }
        if (guess && Array.isArray(d.check) && d.check.length === 3 && d.check.every((v) => CHECK[v])) {
          combo.netOk = true;
          pushGuess(guess, d.check.map((v) => CHECK[v]).join(""), "net");
          return;
        }
        if (combo.netOk || d.attempt === 0) return;
      }
      const nums = [];
      const scanGuess = (o, depth) => {
        if (o == null || depth > 4 || nums.length) return;
        if (typeof o === "string" && /^[1-9]{3}$/.test(o)) { nums.push(o); return; }
        if (Array.isArray(o) && o.length === 3 && o.every((v) => /^[1-9]$/.test(String(v)))) { nums.push(o.join("")); return; }
        if (typeof o === "object") for (const v of Object.values(o)) scanGuess(v, depth + 1);
      };
      if (!(body && body.action === "start")) scanGuess(body, 0);
      let fb = null;
      const scanFb = (o, depth) => {
        if (o == null || depth > 5 || fb) return;
        if (Array.isArray(o) && o.length === 3) {
          const f = o.map((v) => COLOR_WORD(typeof v === "object" && v ? (v.color || v.colour || v.status || v.state || v.result || v.type) : v));
          if (f.every(Boolean)) { fb = f.join(""); return; }
        }
        if (typeof o === "object") for (const v of Object.values(o)) scanFb(v, depth + 1);
      };
      scanFb(d, 0);
      const att = [d.attemptsLeft, d.attempts, d.triesLeft, d.progress && (d.progress.attemptsLeft || d.progress.attempts || d.progress.triesLeft)].find((v) => typeof v === "number");
      if (att != null && att >= 0 && att <= COMBO_TRIES) combo.attemptsLeft = att;
      if (nums.length && fb) { combo.netOk = true; pushGuess(nums[0], fb, "net"); }
    } catch (e) { /* never break the page */ }
  }
  // Read the lock on screen: the 3 digits, each tile's colour, and "N attempts remaining".
  function tileColour(el) {
    for (let n = el, i = 0; n && i < 4; n = n.parentElement, i++) {
      const cs = getComputedStyle(n);
      const bgi = cs.backgroundImage && cs.backgroundImage !== "none" ? cs.backgroundImage.split("/").pop() : "";
      const c = COLOR_WORD(typeof n.className === "string" ? n.className : "") || COLOR_WORD(bgi);
      if (c) return c;
      const m = (cs.backgroundColor || "").match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
      if (m && (m[4] == null || +m[4] > 0.2)) {
        const r = m[1] / 255, g = m[2] / 255, b = m[3] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
        const sat = mx === mn ? 0 : (mx - mn) / (1 - Math.abs(2 * l - 1));
        if (sat > 0.25) {
          let h = mx === r ? ((g - b) / (mx - mn)) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
          h = (h * 60 + 360) % 360;
          return h < 18 || h >= 330 ? "x" : h < 70 ? "y" : h < 170 ? "g" : null;
        }
      }
    }
    return null;
  }
  let lockSeen = false, lockKey = "";
  function readLock(root, txt) {
    const on = /correct combination/i.test(txt);
    if (!on) {
      if (lockSeen) { comboClose(0); const lb = document.getElementById("tct-lockbadges"); if (lb) lb.remove(); }
      lockSeen = false; return;
    }
    const att = (txt.match(/(\d)\s*attempts?\s*remaining/i) || [])[1];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let anchor = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (/correct combination/i.test(n.nodeValue)) { anchor = n.parentElement; break; }
    let box = anchor, cells = [];
    // Torn's lock: 3 "number-block" dials, each a swiper wheel (current digit = active slide) with an overlay
    // whose class says wrong / exist / correct after an UNLOCK.
    const blocks = [...root.querySelectorAll('[class*="number-block"]')];
    if (blocks.length === 3) { cells = blocks; box = blocks[0].parentElement; }
    for (let i = 0; box && i < 8 && cells.length < 3; i++) {
      box = box.parentElement;
      if (!box) break;
      cells = [];
      const w2 = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      for (let n = w2.nextNode(); n; n = w2.nextNode()) if (/^\s*[1-9]\s*$/.test(n.nodeValue) && n.parentElement) cells.push(n.parentElement);
      for (const inp of box.querySelectorAll("input")) if (/^[1-9]$/.test(inp.value)) cells.push(inp);
    }
    if (!lockSeen && cells.length === 3) recordDials(cells);
    if (!lockSeen) {
      lockSeen = true; combo.presetKey = "";
      if (!combo.open || (att != null && +att === COMBO_TRIES)) { combo.open = true; combo.hist = []; combo.cacheKey = ""; }
      combo.autoOpened = true; clearTimeout(combo.closeT); combo.closePending = false;
      dbg("lock", { html: (box || anchor || root).outerHTML.slice(0, 6000) });
    }
    if (att != null && !combo.netOk) { if (combo.attemptsLeft !== +att) combo.cacheKey = ""; combo.attemptsLeft = +att; if (+att === 0) comboClose(4000); }
    if (cells.length !== 3) { renderTop(); return; }
    const digitOf = (c) => {
      const act = c.querySelector && c.querySelector(".swiper-slide-active");
      return ((act ? act.textContent : c.value || c.textContent) || "").trim();
    };
    const colourOf = (c) => {
      const ov = c.querySelector && c.querySelector('[class*="overlay"]');
      if (ov) return COLOR_WORD(ov.className) || "?";
      return tileColour(c) || "?";
    };
    const g = cells.map(digitOf).join("");
    markLock(cells, g);
    maybePreset(cells, g);
    const f = cells.map(colourOf).join("");
    const used = att != null ? COMBO_TRIES - +att : null;
    const key = g + f + att;
    if (key === lockKey) return;
    lockKey = key;
    dbg("lockRead", { g, f, att, classes: cells.map((c) => String(c.className || "") + " | " + String((c.parentElement && c.parentElement.className) || "")) });
    // A guess counts once Torn has used an attempt for it (attempts went down).
    if (!combo.netOk && used != null && used > combo.hist.length) pushGuess(g, f, "screen");
    else if (!combo.netOk && used != null && used === combo.hist.length && combo.hist.length && combo.hist[combo.hist.length - 1].g === g) pushGuess(g, f, "screen");
    if (comboDone()) comboClose(3000);
    maybePreset(cells, g);
    renderTop();
  }
  // Turn Torn's dials to the suggested code, once per suggestion (new chest, or after a try). Only the dials move
  // (their own swiper wheels); nothing is pressed or sent: you still press UNLOCK, and can turn them yourself.
  function maybePreset(cells, g) {
    if (store.settings.comboPreset === false || !/^[1-9]{3}$/.test(g || "")) return;
    if (combo.hist.some((h) => h.f === "ggg")) return;
    const { cand, best, triesLeft } = comboSolve();
    if (!cand.length || triesLeft <= 0) return;
    const target = String(cand.length === 1 ? cand[0] : (best && best.g) || "");
    if (!/^[1-9]{3}$/.test(target)) return;
    const pk = combo.hist.length + ":" + combo.hist.map((h) => h.g + h.f).join(",");
    if (combo.presetKey === pk) return;
    combo.presetKey = pk; // once, even if it can't be done
    if (target === g) return;
    let ok = false;
    try { ok = setDials(cells, target); } catch (e) { dbg("comboPresetFail", { why: [String(e && e.message)] }); }
    dbg("comboPreset", { target, from: g, ok });
  }
  // ---- dial recorder: how Torn's rotating dials work (for the preset). Debug log only, ~2 min per lock. ----
  let dialRec = null;
  function recordDials(cells) {
    try {
      if (dialRec) { dialRec.mo.disconnect(); dialRec.off(); }
      const box = cells[0].parentElement && cells[0].parentElement.parentElement ? cells[0].parentElement.parentElement : cells[0].parentElement;
      const desc = (el) => el ? (el.tagName || "").toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 3).join(".") : "") : "?";
      const which = (el) => cells.findIndex((c) => c === el || c.contains(el));
      const props = (el) => Object.keys(el).filter((k) => /^__react|swiper|^_/.test(k)).slice(0, 8);
      const info = cells.map((c) => {
        const all = [c, ...c.querySelectorAll("*")];
        const host = all.find((e) => e && e.swiper);
        const st = getComputedStyle(c);
        return {
          cls: desc(c), props: props(c), swiperOn: host ? desc(host) : null,
          inner: [...c.querySelectorAll("*")].slice(0, 25).map((e) => desc(e) + (e.getAttribute("style") ? ` style="${e.getAttribute("style").slice(0, 120)}"` : "") + (e.children.length ? "" : ` text="${(e.textContent || "").trim().slice(0, 4)}"`)),
          transform: st.transform, childProps: all.slice(1, 6).map((e) => props(e)),
        };
      });
      dbg("comboDials", { box: desc(box), html: cut(box.outerHTML, 5000), cells: info });
      let n = 0;
      const until = Date.now() + 120000;
      const mo = new MutationObserver((list) => {
        if (Date.now() > until || n > 60) { mo.disconnect(); return; }
        for (const m of list) {
          if (n++ > 60) break;
          const t = m.target.nodeType === 3 ? m.target.parentElement : m.target;
          dbg("comboDialChange", { dial: which(t), el: desc(t), type: m.type, attr: m.attributeName || null, old: cut(m.oldValue, 160), now: m.attributeName ? cut(t.getAttribute(m.attributeName), 160) : cut(t.textContent, 40) });
        }
      });
      mo.observe(box, { attributes: true, attributeOldValue: true, childList: true, subtree: true, characterData: true, characterDataOldValue: true });
      const evs = ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "wheel", "touchstart", "touchend", "keydown", "transitionend", "animationend"];
      let m2 = 0;
      const onEv = (e) => {
        if (Date.now() > until || m2++ > 40) return;
        dbg("comboDialEvent", { type: e.type, dial: which(e.target), el: desc(e.target), x: e.clientX, y: e.clientY, dy: e.deltaY, key: e.key, prop: e.propertyName || e.animationName || null });
      };
      evs.forEach((t) => box.addEventListener(t, onEv, { capture: true, passive: true }));
      dialRec = { mo, off: () => evs.forEach((t) => box.removeEventListener(t, onEv, { capture: true })) };
    } catch (e) { dbg("comboDialsError", { msg: String(e && e.message) }); }
  }
  function setDials(cells, target) {
    let ok = true;
    const why = [];
    cells.forEach((cell, i) => {
      try {
        const want = target[i];
        const act = cell.querySelector(".swiper-slide-active");
        if (act && act.textContent.trim() === want) return;
        const host = [cell, ...cell.querySelectorAll("*")].find((e) => e && e.swiper);
        if (!host) { ok = false; why.push(i + ":no swiper"); return; }
        const sw = host.swiper;
        // Swiper keeps slides in a Dom7 list (array-like, not iterable): read it by index.
        const list = sw.slides && sw.slides.length != null ? sw.slides : cell.querySelectorAll(".swiper-slide");
        const slides = Array.from({ length: list.length }, (_, k) => list[k]).filter(Boolean);
        let idx = slides.findIndex((sl) => sl.textContent.trim() === want && !/duplicate/.test(sl.className));
        if (idx < 0) idx = slides.findIndex((sl) => sl.textContent.trim() === want);
        if (idx < 0) { ok = false; why.push(i + ":no slide " + want); return; }
        const real = slides[idx].getAttribute("data-swiper-slide-index");
        if (sw.params && sw.params.loop && real != null && typeof sw.slideToLoop === "function") sw.slideToLoop(+real, 250);
        else if (typeof sw.slideTo === "function") sw.slideTo(idx, 250);
        else { ok = false; why.push(i + ":no slideTo"); }
      } catch (e) { ok = false; why.push(i + ":" + String(e && e.message).slice(0, 80)); }
    });
    setTimeout(() => {
      const got = cells.map((c) => { const a = c.querySelector(".swiper-slide-active"); return a ? a.textContent.trim() : "?"; }).join("");
      dbg("comboPresetCheck", { want: target, got });
    }, 800);
    if (why.length) dbg("comboPresetFail", { why });
    return ok;
  }

  // Badge each lock tile with the digit it should show next (display only; nothing is set for you).
  function markLock(cells, current) {
    const { best, cand } = comboSolve();
    const solved = combo.hist.some((h) => h.f === "ggg");
    const target = !solved && best && cand.length ? best.g : null;
    // Badges live in their own layer under each dial (Torn's dials clip anything drawn outside them).
    let layer = document.getElementById("tct-lockbadges");
    if (!layer) { layer = document.createElement("div"); layer.id = "tct-lockbadges"; document.body.appendChild(layer); }
    let html = "";
    cells.forEach((c, i) => {
      const want = target && target[i] !== current[i] ? "→" + target[i] : null;
      if (want) {
        const r = c.getBoundingClientRect();
        html += `<div class="tct-lockbadge" style="left:${Math.round(r.left + scrollX + r.width / 2)}px;top:${Math.round(r.bottom + scrollY + 6)}px">${want}</div>`;
      }
      if (c.getAttribute("data-tct-target") !== want) { if (want) c.setAttribute("data-tct-target", want); else c.removeAttribute("data-tct-target"); }
      const ok = target && target[i] === current[i] ? "1" : null;
      if (c.getAttribute("data-tct-ok") !== ok) { if (ok) c.setAttribute("data-tct-ok", ok); else c.removeAttribute("data-tct-ok"); }
    });
    if (layer.__html !== html) { layer.innerHTML = html; layer.__html = html; }
  }

  // ---- debug recorder (Christmas Town only; exported on request) ----
  const DBG_KEY = "tctHelper.debug";
  let dbgBuf = null;
  function dbg(kind, data) {
    if (PREVIEW) return;
    try {
      if (!dbgBuf) dbgBuf = JSON.parse(localStorage.getItem(DBG_KEY) || "[]");
      dbgBuf.push({ t: new Date().toISOString(), kind, ...data });
      if (dbgBuf.length > 300) dbgBuf.splice(0, dbgBuf.length - 300);
      clearTimeout(dbg.timer);
      dbg.timer = setTimeout(() => { try { localStorage.setItem(DBG_KEY, JSON.stringify(dbgBuf)); } catch (e) { dbgBuf.splice(0, 50); } }, 500);
    } catch (e) { /* ignore */ }
  }
  const cut = (v, n) => { const t = typeof v === "string" ? v : JSON.stringify(v); return t && t.length > n ? t.slice(0, n) + "…" : t; };

  function comboAuto() {
    if (!store.settings.comboSolver || !state.pos) return;
    const here = state.items.find((i) => i.cls === "combo" && distTo(i.x, i.y) === 0);
    if (!here) return;
    const id = statsRun.mapKey + "@" + here.x + "," + here.y;
    if (combo.autoAt === id) return;
    combo.autoAt = id; combo.open = true; combo.autoOpened = true; combo.hist = [];
  }

  // ============================== top banner (minigame answer / items on the map) ==============================

  function topHtml() {
    if (state.game && state.game.isCombo) return comboHtml();
    if (state.game && state.game.html) {
      return `<div class="tct-gb-title">🎄 ${esc(state.game.name)} helper</div><div>${state.game.html}</div>`;
    }
    if (combo.open && store.settings.comboSolver) return comboHtml();
    const s = store.settings;
    if (!s.banner) return "";
    const chips = [];
    const sf = state.specialFlash;
    if (sf && Date.now() - sf.at < FLASH_MS) {
      const sp = SPECIALS.find((x) => x.k === sf.k);
      chips.push(`<span class="tct-chip found">${sp.icon} ${esc(sp.name)}: ${sp.done} today!</span>`);
    }
    if (state.lastFind && Date.now() - state.lastFind.at < FLASH_MS) {
      chips.push(`<span class="tct-chip found">🎁 Found <b>${esc(state.lastFind.name)}</b></span>`);
    }
    for (const n of state.npcs.filter((q) => showNpc(q.role))) {
      const d = distTo(n.x, n.y);
      chips.push(`<span class="tct-chip warn" style="border-color:${colorOf(n.cls)}">${ICON[n.cls]} ${esc(n.name)}` +
        `${d == null ? "" : ` · ${d} ${arrowTo(n.x, n.y)}`}</span>`);
    }
    const bf = state.backFlash;
    if (bf && Date.now() - bf.at < 10000) chips.push(`<span class="tct-chip found">✅ Loot is back after ${fmtDur(bf.ms)} / ${bf.steps} steps</span>`);
    const dc = dryChip();
    if (dc) chips.push(dc);
    const list = nearbyList();
    const max = Math.max(1, Number(s.bannerMax) || 8);
    for (const i of list.slice(0, max)) {
      chips.push(`<span class="tct-chip" style="border-color:${colorOf(i.cls)}"${isShared(i) ? ' title="Shared chest: anyone can open it, first come first served"' : ""}><span style="color:${inkOf(i.cls)}">${ICON[i.cls] || "🎁"} ${esc(i.name)}</span>${lockIcon(i)}` +
        `${i.dist == null ? "" : ` · <b>${i.dist}</b> ${i.arrow}`}</span>`);
    }
    if (list.length > max) chips.push(`<span class="tct-dim">+${list.length - max} more (Nearby tab)</span>`);
    if (!chips.length) chips.push(`<span class="tct-dim">Nothing in view yet. Keep walking.</span>`);
    const chests = list.filter((i) => i.kind === "chest").length;
    const keys = list.filter((i) => i.kind === "key").length;
    const summary = [chests && `${chests} chest${chests === 1 ? "" : "s"}`, keys && `${keys} key${keys === 1 ? "" : "s"}`,
      list.length - chests - keys && `${list.length - chests - keys} gift${list.length - chests - keys === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
    const dd = today();
    const status = SPECIALS.map((sp) => {
      const x = specialDone(dd, sp.k);
      return `<span class="tct-santa${x ? " met" : ""}" title="${esc(sp.name)}: ${x ? sp.done + " " + santaTime(x) + (x.msg ? " — " + esc(x.msg) : "") : sp.todo + " today"}">${sp.icon}${x ? "✓" : "✗"}</span>`;
    }).join("");
    const spd = speedStatus();
    const bk = spd.bucks == null ? "" : `<span class="tct-santa" title="${spd.next ? `Next: ${spd.next.name} (${spd.next.cost})` : "All speed ornaments owned"}">💰${spd.bucks}${spd.next ? (spd.toNext ? ` · ${spd.toNext} to ${spd.next.name}` : ` · buy ${spd.next.name}!`) : ""}</span>`;
    return `<div class="tct-gb-title"><span>🎄 On this map${summary ? ": " + summary : ""}</span><span class="tct-once">${bk}${status}${s.comboSolver ? `<button class="tct-cb-x" data-combo="open" title="Combination chest solver">🔢</button>` : ""}<button class="tct-cb-x" data-combo="mapPreview" title="Map preview: what the helper has learned about this map (new tab)">🗺</button></span></div>${sessionLine() ? `<div class="tct-sesline">${sessionLine()}</div>` : ""}<div class="tct-chips">${chips.join("")}</div>${routeHtml()}`;
  }

  function renderTop() {
    const html = topHtml();
    let box = document.getElementById("tct-top");
    if (!html) { if (box) box.remove(); return; }
    const fixed = store.settings.bannerPos === "top";
    if (!box) { box = document.createElement("div"); box.id = "tct-top"; box.addEventListener("click", onComboClick); }
    // Don't wipe the code you're typing into the solver.
    if (box.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    if (fixed) {
      if (box.parentNode !== document.body) document.body.appendChild(box);
    } else {
      const anchor = document.querySelector(".ct-wrap");
      if (!anchor || !anchor.parentNode) {          // map not on the page (e.g. a chest or game screen): pin to the top
        if (box.parentNode !== document.body) document.body.appendChild(box);
        box.classList.add("tct-fixed");
        box.classList.toggle("tct-isgame", !!state.game);
        if (box.__html !== html) { box.innerHTML = html; box.__html = html; }
        return;
      }
      if (box.nextElementSibling !== anchor) anchor.parentNode.insertBefore(box, anchor);
    }
    box.classList.toggle("tct-fixed", fixed);
    box.classList.toggle("tct-isgame", !!state.game);
    if (box.__html !== html) { box.innerHTML = html; box.__html = html; }
  }

  // ============================== Item Market prices (no API key needed) ==============================
  // Runs on page.php?sid=ItemMarket only: reads the JSON Torn sends to that page, keeps the item value (market value).
  function marketReader() {
    const KEY = "tctHelper.prices", MAXLOG = 25, log = [];
    const readP = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };
    const hashInfo = () => {
      let h = location.hash || ""; try { h = decodeURIComponent(h); } catch (e) { /* keep raw */ }
      return { id: (h.match(/itemID=(\d+)/i) || [])[1] || null, name: ((h.match(/itemName=([^&]+)/i) || [])[1] || "").replace(/\+/g, " ") || null };
    };
    const idOf = (o) => { const v = o.itemID != null ? o.itemID : o.itemId != null ? o.itemId : o.item_id != null ? o.item_id : o.item && typeof o.item === "object" ? (o.item.id != null ? o.item.id : o.item.ID) : null; return v != null && /^\d+$/.test(String(v)) ? String(v) : null; };
    const nameOf = (o) => o.itemName || (o.item && typeof o.item === "object" && o.item.name) || null;
    // Torn's item value: average/market value fields (number or "$1,234" text). Listings (price + amount) are ignored.
    const VALUE_KEY = /^(average_?price|avg_?price|market_?value|market_?price|item_?value|value)$/i;
    const money = (v) => { if (typeof v === "number") return v; const m = String(v || "").replace(/[$,\s]/g, "").match(/^\d+(\.\d+)?$/); return m ? Number(m[0]) : NaN; };
    function scan(d, fbId, fbName) {
      const found = {};
      const walk = (o, cid, cname, depth) => {
        if (!o || typeof o !== "object" || depth > 8) return;
        if (Array.isArray(o)) { for (const e of o) walk(e, cid, cname, depth + 1); return; }
        const own = idOf(o), id = own || cid, nm = (own && (nameOf(o) || o.name)) || cname;
        const isListing = o.amount != null && (o.price != null || o.listingID != null || o.itemListingID != null);
        if (id && !isListing) for (const [k, v] of Object.entries(o)) {
          if (!VALUE_KEY.test(k)) continue;
          const n = money(v);
          if (n > 0 && !found[id]) found[id] = { v: n, key: k, name: nm ? String(nm) : null };
        }
        for (const v of Object.values(o)) if (v && typeof v === "object") walk(v, id, nm, depth + 1);
      };
      walk(d, fbId, fbName, 0);
      return found;
    }
    // On-screen fallback: the item's info shows "Value: $1,234" / "Market value $1,234".
    function domValue() {
      const root = document.getElementById("item-market-root") || document.body;
      if (!root) return null;
      const txt = (root.innerText || root.textContent || "").replace(/\s+/g, " ");
      const m = txt.match(/(?:market\s+)?value\s*:?\s*\$\s*([\d,]+)/i);
      return m ? Number(m[1].replace(/,/g, "")) : null;
    }
    const bodyId = (b) => {
      try {
        if (b && typeof b.get === "function") return b.get("itemID") || b.get("itemId") || null;
        const m = String(b || "").match(/item_?id["=:\s]+(\d+)/i); return m ? m[1] : null;
      } catch (e) { return null; }
    };
    let toastT;
    function toast(html, debug) {
      let t = document.getElementById("tct-mkt");
      if (!t) {
        if (!document.body) return;
        t = document.createElement("div"); t.id = "tct-mkt";
        const lt = !document.body.classList.contains("dark-mode");
        t.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:99999;" + (lt ? "background:#fdfdfd;color:#1c1f23;border:1px solid #b9c0c7;" : "background:#1b1f24;color:#e6e9ec;border:1px solid #46505a;") + "border-radius:8px;padding:7px 10px;font:12px/1.4 Arial,sans-serif;max-width:340px;box-shadow:0 4px 18px rgba(0,0,0,.5)";
        document.body.appendChild(t);
      }
      t.innerHTML = "🎄 <b>CT Helper</b>: " + html + (debug ? ' <button id="tct-mkt-dbg" style="margin-left:6px;background:#2b3138;color:#ddd;border:1px solid #4a525c;border-radius:4px;cursor:pointer">Save debug</button>' : "");
      const btn = document.getElementById("tct-mkt-dbg");
      if (btn) btn.onclick = () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([JSON.stringify({ page: location.href, log }, null, 2)], { type: "application/json" }));
        a.download = "ct-helper-market-debug.json"; a.click();
      };
      clearTimeout(toastT); toastT = setTimeout(() => t.remove(), debug ? 20000 : 6000);
    }
    let lastSaved = null;
    function onJson(url, body, d) {
      const h = hashInfo(), fb = bodyId(body) || h.id;
      log.push({ t: new Date().toISOString(), url: String(url).slice(0, 200), body: typeof body === "string" ? body.slice(0, 300) : null, fb, reply: JSON.stringify(d).slice(0, 4000) });
      if (log.length > MAXLOG) log.shift();
      const found = scan(d, fb, h.name);
      const ids = Object.keys(found);
      if (ids.length) save(found, h);
    }
    function save(found, h) {
      const ids = Object.keys(found);
      const P = readP(), now = Date.now();
      for (const id of ids) P[id] = { p: found[id].v, at: now, name: (id === h.id ? h.name : null) || found[id].name || (P[id] && P[id].name) || null, src: found[id].key };
      try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { return; }
      const main = (h.id && found[h.id]) ? h.id : ids[0];
      lastSaved = main;
      const r = P[main];
      toast(`saved value of ${r.name ? "<b>" + String(r.name).replace(/[<&]/g, "") + "</b>" : "item " + main}: $${Math.round(r.p).toLocaleString()}${ids.length > 1 ? ` <span style="opacity:.7">(+${ids.length - 1} more item${ids.length > 2 ? "s" : ""})</span>` : ""}`);
    }
    const same = (u) => { try { return new URL(u, location.href).origin === location.origin; } catch (e) { return false; } };
    const of = window.fetch;
    if (typeof of === "function") window.fetch = function (input, init) {
      const p = of.apply(this, arguments);
      try {
        const url = typeof input === "string" ? input : (input && input.url) || "";
        if (same(url)) p.then((r) => r.clone().json()).then((d) => onJson(url, init && init.body, d)).catch(() => {});
      } catch (e) { /* never break the page */ }
      return p;
    };
    const xo = XMLHttpRequest.prototype.open, xs = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m, u) { this.__tctU = String(u || ""); return xo.apply(this, arguments); };
    XMLHttpRequest.prototype.send = function (b) {
      if (same(this.__tctU)) this.addEventListener("load", () => { try { onJson(this.__tctU, b, JSON.parse(this.responseText)); } catch (e) { /* not JSON */ } });
      return xs.apply(this, arguments);
    };
    // Opened an item but nothing readable came back? Offer the debug file so the reader can be fixed.
    let watchT;
    const watch = () => {
      clearTimeout(watchT);
      const h = hashInfo();
      if (!h.id) return;
      const tryDom = (left) => {
        if (lastSaved === h.id || readFresh(h.id)) return;
        const v = domValue();
        if (v > 0) { save({ [h.id]: { v, key: "screen", name: h.name } }, h); return; }
        if (left > 0) watchT = setTimeout(() => tryDom(left - 1), 1000);
        else showFail();
      };
      watchT = setTimeout(() => tryDom(6), 1500);
      const showFail = () => { log.push({ t: new Date().toISOString(), screen: ((document.getElementById("item-market-root") || {}).innerText || "").slice(0, 3000) }); toast(`couldn't read a price for ${h.name ? "<b>" + h.name.replace(/[<&]/g, "") + "</b>" : "this item"} yet. If the item's value is showing, press Save debug and send me the file.`, true); };
    };
    const readFresh = (id) => { const r = readP()[id]; return r && Date.now() - r.at < 15000; };
    window.addEventListener("hashchange", watch);
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch); else watch();
  }

  // CT side: market prices saved by marketReader (another tab may update them: refresh on "storage").
  const MKT_KEY = "tctHelper.prices", MKT_OLD_MS = 2 * 86400000;
  let mktCache = null;
  function mktPrices() {
    if (!mktCache) { try { mktCache = JSON.parse(localStorage.getItem(MKT_KEY)) || {}; } catch (e) { mktCache = {}; } }
    return mktCache;
  }
  window.addEventListener("storage", (e) => { if (e.key === MKT_KEY) { mktCache = null; scheduleRender(); } });
  function unitPrice(id) {
    if (!id) return null;
    const m = mktPrices()[id];
    if (m && m.p > 0) return { p: m.p, src: "market", at: m.at };
    const a = store.itemDb && store.itemDb[id];
    return a && a[1] > 0 ? { p: a[1], src: "api", at: store.itemDbAt } : null;
  }
  const mktUrl = (id, name) => `https://www.torn.com/page.php?sid=ItemMarket#/market/view=search&itemID=${id}&itemName=${encodeURIComponent(name || "")}`;

  // ============================== API prices (optional) ==============================

  async function loadPrices() {
    const key = String(store.settings.apiKey || "").trim();
    if (!/^[A-Za-z0-9]{16}$/.test(key)) { flash("Paste a 16-character Torn API key in Settings first."); return; }
    flash("Loading item prices…");
    const db = {};
    try {
      const r = await origFetch.call(window, "https://api.torn.com/v2/torn/items?key=" + encodeURIComponent(key));
      const j = await r.json();
      if (j.error) throw new Error(j.error.error || "API error");
      for (const it of j.items || []) db[it.id] = [it.name, (it.value && (it.value.market_price || it.value.sell_price)) || 0];
    } catch (e) {
      try {
        const r = await origFetch.call(window, "https://api.torn.com/torn/?selections=items&key=" + encodeURIComponent(key));
        const j = await r.json();
        if (j.error) throw new Error(j.error.error || "API error");
        for (const [id, it] of Object.entries(j.items || {})) db[id] = [it.name, it.market_value || 0];
      } catch (e2) {
        flash("Couldn't load prices: " + (e2.message || e2));
        return;
      }
    }
    store.itemDb = db;
    store.itemDbAt = Date.now();
    for (const t of Object.values(store.loot)) if (t.id && db[t.id]) t.name = db[t.id][0];
    // Re-name gifts already on the map now that ids → names are known.
    state.items = state.items.map((i) => (i.id && db[i.id] ? { ...i, ...classify("/images/items/" + i.id + "/"), x: i.x, y: i.y } : i));
    save();
    paintMap(true);
    flash("Prices loaded for " + Object.keys(db).length + " items.");
    scheduleRender();
  }

  // ============================== styles ==============================

  const CSS = `
  /* Colour themes: dark (default) and light, picked from Torn's mode or Settings -> Theme. Text >= 4.5:1 contrast. */
  #tct-panel,#tct-top{--tct-bg:#1b1f24;--tct-fg:#e6e9ec;--tct-fg2:#c3cad1;--tct-dim:#a7b0b9;--tct-strong:#fff;--tct-bd:#46505a;
    --tct-line:#30363d;--tct-hover:#2a3037;--tct-sub:#22272d;--tct-rail:#161a1e;--tct-track:#14171b;--tct-thumb:#5f6a75;--tct-input:#0f1215;
    --tct-accent:#a6e3ae;--tct-gold:#ffd54a;--tct-good:#8be895;--tct-note:#f0d36a;--tct-warnbg:#4a1f1f;--tct-warnfg:#ffc4c4;--tct-bad:#ff9d9d;
    --tct-offbg:#3d454e;--tct-offfg:#dfe3e7}
  html[data-tct-theme=light] #tct-panel,html[data-tct-theme=light] #tct-top{--tct-bg:#fdfdfd;--tct-fg:#1c1f23;--tct-fg2:#3a4148;--tct-dim:#58616b;
    --tct-strong:#000;--tct-bd:#b9c0c7;--tct-line:#dde2e7;--tct-hover:#e9edf1;--tct-sub:#f2f4f6;--tct-rail:#eef1f4;--tct-track:#eef1f4;
    --tct-thumb:#9aa4ae;--tct-input:#fff;--tct-accent:#1d6b2a;--tct-gold:#7a5c00;--tct-good:#1b7a2b;--tct-note:#7a5200;--tct-warnbg:#fde4e4;
    --tct-warnfg:#8f1d1d;--tct-bad:#b3261e;--tct-offbg:#d9dee3;--tct-offfg:#2c3238}
  html[data-tct-theme=light] #tct-panel{box-shadow:0 4px 18px rgba(0,0,0,.25)}
  #tct-panel{position:fixed;right:12px;bottom:12px;width:min(410px,94vw);max-height:72vh;display:flex;flex-direction:column;
    background:var(--tct-bg);color:var(--tct-fg);font:12px/1.4 Arial,sans-serif;border:1px solid var(--tct-bd);border-radius:8px;z-index:99999;box-shadow:0 4px 18px rgba(0,0,0,.5)}
  #tct-panel *{box-sizing:border-box}
  #tct-panel .tct-head{display:flex;align-items:center;gap:6px;padding:7px 10px;background:#7a1f1f;border-radius:8px 8px 0 0;cursor:grab;font-weight:bold;color:#fff;user-select:none;touch-action:none}
  #tct-panel.tct-dragging .tct-head{cursor:grabbing}
  #tct-panel.tct-collapsed .tct-head{border-radius:8px}
  #tct-panel .tct-head{white-space:nowrap}
  #tct-panel .tct-head > span:first-child{flex:0 0 auto}
  #tct-panel .tct-ver{font-weight:normal;font-size:10px;opacity:.75;margin-left:2px}
  #tct-panel .tct-sum{flex:1 1 auto;min-width:0;margin-left:auto;text-align:right;font-weight:normal;opacity:.85;overflow:hidden;text-overflow:ellipsis}
  #tct-panel .tct-win{flex:0 0 auto}
  #tct-panel .tct-win{display:inline-flex;gap:1px;margin-left:4px}
  #tct-panel .tct-win button{background:none;border:0;color:#fff;opacity:.7;cursor:pointer;font:14px/1 Arial;padding:1px 4px;border-radius:3px}
  #tct-panel .tct-win button:hover{opacity:1;background:rgba(255,255,255,.15)}
  #tct-panel.tct-collapsed .tct-main{display:none}
  #tct-panel .tct-main{display:flex;flex:1 1 auto;min-height:0}
  #tct-panel .tct-body{position:relative;flex:1 1 auto;min-width:0;overflow-y:auto;padding:8px 10px;min-height:0;
    scrollbar-gutter:stable;scrollbar-width:thin;scrollbar-color:var(--tct-thumb) var(--tct-track)}
  #tct-panel .tct-body::-webkit-scrollbar,#tct-panel .tct-rail::-webkit-scrollbar{width:9px}
  #tct-panel .tct-body::-webkit-scrollbar-track,#tct-panel .tct-rail::-webkit-scrollbar-track{background:var(--tct-track)}
  #tct-panel .tct-body::-webkit-scrollbar-thumb,#tct-panel .tct-rail::-webkit-scrollbar-thumb{background:var(--tct-thumb);border-radius:5px;border:2px solid var(--tct-track)}
  #tct-panel .tct-rail{flex:0 0 78px;overflow-y:auto;border-left:1px solid var(--tct-bd);background:var(--tct-rail);padding:3px 0;scrollbar-width:thin;scrollbar-color:var(--tct-thumb) var(--tct-track)}
  #tct-panel .tct-rt{display:flex;flex-direction:column;align-items:center;width:100%;background:none;border:0;color:var(--tct-fg2);padding:5px 2px;cursor:pointer;font:11px/1.2 Arial,sans-serif}
  #tct-panel .tct-rt .i{font-size:16px;line-height:1.2}
  #tct-panel .tct-rt.on{color:var(--tct-strong);background:var(--tct-hover);box-shadow:inset 3px 0 #3fa34d}
  #tct-panel .tct-rs{display:block;width:100%;text-align:left;background:var(--tct-sub);border:0;color:var(--tct-dim);font:10px/1.25 Arial,sans-serif;padding:4px 4px 4px 9px;
    cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #tct-panel .tct-rs.on{color:var(--tct-accent);box-shadow:inset 3px 0 var(--tct-accent)}
  #tct-panel .tct-rt:hover,#tct-panel .tct-rs:hover{color:var(--tct-strong)}
  #tct-panel .tct-handle{display:none}
  #tct-panel .tct-rz{position:absolute;z-index:4;touch-action:none}
  #tct-panel .tct-rz[data-rz=n]{top:-4px;left:10px;right:10px;height:8px;cursor:ns-resize}
  #tct-panel .tct-rz[data-rz=s]{bottom:-4px;left:10px;right:10px;height:8px;cursor:ns-resize}
  #tct-panel .tct-rz[data-rz=e]{right:-4px;top:10px;bottom:10px;width:8px;cursor:ew-resize}
  #tct-panel .tct-rz[data-rz=w]{left:-4px;top:10px;bottom:10px;width:8px;cursor:ew-resize}
  #tct-panel .tct-rz[data-rz=ne]{top:-5px;right:-5px;width:14px;height:14px;cursor:nesw-resize}
  #tct-panel .tct-rz[data-rz=sw]{bottom:-5px;left:-5px;width:14px;height:14px;cursor:nesw-resize}
  #tct-panel .tct-rz[data-rz=nw]{top:-5px;left:-5px;width:14px;height:14px;cursor:nwse-resize}
  #tct-panel .tct-rz[data-rz=se]{bottom:-5px;right:-5px;width:14px;height:14px;cursor:nwse-resize}
  #tct-panel.tct-max .tct-rz,#tct-panel.tct-side .tct-rz:not([data-rz=w]),#tct-panel.tct-side:not(.tct-open) .tct-rz,
  #tct-panel.tct-collapsed .tct-rz:not([data-rz=e]):not([data-rz=w]){display:none}
  #tct-panel.tct-resizing,#tct-panel.tct-resizing *{user-select:none!important}
  /* maximized: big centred window */
  #tct-panel.tct-max:not(.tct-side){left:50%!important;top:3vh!important;right:auto!important;bottom:auto!important;transform:translateX(-50%);
    width:min(980px,96vw);height:94vh;max-height:none!important}
  #tct-panel.tct-max .tct-head,#tct-panel.tct-side .tct-head{cursor:pointer}
  /* drawer on the right edge of the screen */
  #tct-panel.tct-side{top:0!important;right:0!important;bottom:0!important;left:auto!important;height:100vh;max-height:none!important;border-radius:0;
    border-right:0;transform:translateX(100%);transition:transform .22s ease}
  #tct-panel.tct-side.tct-open{transform:none}
  #tct-panel.tct-side.tct-max{width:min(780px,96vw)}
  #tct-panel.tct-side .tct-head{border-radius:0}
  #tct-panel.tct-side .tct-handle{display:flex;position:absolute;left:-30px;top:30%;width:30px;padding:12px 0;background:#7a1f1f;color:#fff;border-radius:8px 0 0 8px;
    writing-mode:vertical-rl;align-items:center;justify-content:center;cursor:pointer;font:bold 12px Arial,sans-serif;box-shadow:-3px 2px 10px rgba(0,0,0,.45);user-select:none}
  #tct-panel h4{margin:8px 0 4px;font-size:12px;color:var(--tct-accent)}
  #tct-panel h4.tct-fold{display:flex;align-items:baseline;gap:6px;cursor:pointer;user-select:none;padding:3px 4px;margin:6px -4px 3px;border-radius:4px}
  #tct-panel h4.tct-fold:hover{background:var(--tct-hover)}
  #tct-panel .tct-fs{font-weight:normal;font-size:11px;color:var(--tct-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  #tct-panel .tct-caret{margin-left:auto;color:var(--tct-dim);font-weight:normal}
  #tct-panel table{width:100%;border-collapse:collapse}
  #tct-panel td{padding:2px 3px;border-bottom:1px solid var(--tct-line);vertical-align:middle}
  #tct-panel td.n{text-align:right;white-space:nowrap}
  #tct-panel td img{height:20px;display:block}
  #tct-panel .tct-row{display:flex;justify-content:space-between;gap:8px}
  #tct-panel .tct-bar{height:8px;background:var(--tct-line);border-radius:4px;overflow:hidden;margin:3px 0 6px}
  #tct-panel .tct-bar i{display:block;height:100%;background:#3fa34d}
  #tct-panel td,#tct-panel th,#tct-panel li,#tct-panel span,#tct-panel label,#tct-top td,#tct-top span{color:inherit}
  #tct-panel .tct-game{cursor:pointer}
  #tct-panel .tct-game:hover{background:var(--tct-hover)}
  #tct-panel .tct-dim,#tct-top .tct-dim{color:var(--tct-dim)}
  #tct-panel input[type=text],#tct-panel input[type=password],#tct-panel input[type=number],#tct-panel textarea,#tct-panel select{width:100%;background:var(--tct-input);color:var(--tct-fg);border:1px solid var(--tct-bd);border-radius:4px;padding:4px;font:inherit}
  #tct-panel select,#tct-panel input[type=number]{width:auto}
  #tct-panel input[type=number]{width:52px}
  #tct-panel input[type=color]{width:26px;height:18px;padding:0;border:0;background:none;vertical-align:middle;cursor:pointer}
  #tct-panel .tct-opt{display:flex;align-items:center;gap:6px;margin:2px 0}
  #tct-panel .tct-opt label{flex:1}
  #tct-panel textarea{height:70px}
  #tct-panel .tct-btn{background:#2f5d37;color:#fff;border:0;border-radius:4px;padding:4px 8px;cursor:pointer;font:inherit;margin:4px 4px 0 0}
  #tct-panel .tct-btn.red{background:#6b2525}
  #tct-panel .tct-btn.off{background:var(--tct-offbg);color:var(--tct-offfg)}
  #tct-panel ul{margin:2px 0 6px 16px;padding:0}
  #tct-panel li{margin:2px 0}
  #tct-panel .tct-flash{color:var(--tct-note);min-height:14px}
  #tct-top{margin:6px 0;padding:6px 10px;background:var(--tct-bg);color:var(--tct-fg);border:2px solid #3fa34d;border-radius:6px;font:13px/1.5 Arial,sans-serif}
  #tct-top.tct-fixed{position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:99998;margin:0;width:max-content;max-width:94vw;box-shadow:0 4px 18px rgba(0,0,0,.5)}
  #tct-top .tct-gb-title{font-weight:bold;color:var(--tct-accent);margin-bottom:2px;display:flex;gap:10px;justify-content:space-between;align-items:baseline}
  #tct-top .tct-santa{font-weight:normal;font-size:12px;color:var(--tct-dim);white-space:nowrap}
  #tct-top .tct-santa.met{color:var(--tct-good)}
  #tct-top .tct-once{display:inline-flex;gap:8px}
  #tct-top .tct-answer{font-weight:bold;font-size:15px;color:var(--tct-gold);letter-spacing:.5px}
  #tct-top .tct-cb-next{font-size:15px;margin:2px 0}
  #tct-top .tct-cb-big{font:bold 26px/1.1 Arial,sans-serif;color:var(--tct-gold);letter-spacing:3px;vertical-align:-3px}
  #tct-top .tct-cb-manual{margin-top:4px}
  #tct-top .tct-cb-row{display:flex;align-items:center;gap:5px;margin:2px 0}
  #tct-top .tct-cb-cell{width:30px;height:30px;border-radius:5px;border:2px solid var(--tct-thumb);background:var(--tct-line);color:var(--tct-strong);font:bold 16px Arial,sans-serif;cursor:pointer}
  #tct-top .tct-cb-cell.y{background:#b38f00;border-color:#ffd54a;color:#fff}
  #tct-top .tct-cb-cell.g{background:#2e7d32;border-color:#7fe08a;color:#fff}
  #tct-top .tct-cb-cell.q{background:var(--tct-line);border-style:dashed;border-color:var(--tct-gold)}
  #tct-top .tct-cb-x{background:none;border:0;color:var(--tct-dim);cursor:pointer;font:13px Arial;padding:0 4px}
  #tct-top .tct-cb-x:hover{color:var(--tct-strong)}
  #tct-top .tct-btn{background:#2f5d37;color:#fff;border:0;border-radius:4px;padding:3px 8px;cursor:pointer;font:12px Arial;margin-left:6px}
  #tct-top .tct-btn.off{background:var(--tct-offbg);color:var(--tct-offfg)}
  #tct-top .tct-cb-in{width:56px;background:var(--tct-input);color:var(--tct-fg);border:1px solid var(--tct-bd);border-radius:4px;padding:2px 4px;font:13px Arial}
  #tct-top .tct-route{display:flex;gap:10px;align-items:flex-start;justify-content:space-between;margin-top:5px;padding-top:5px;border-top:1px solid var(--tct-line);font-size:12px}
  #tct-top .tct-mini{flex:0 0 auto;border:1px solid var(--tct-bd);border-radius:4px}
  #tct-route-svg{position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;pointer-events:none;z-index:25}
  #tct-top .tct-sesline{font-size:12px;color:var(--tct-fg2);margin:0 0 4px}
  #tct-top .tct-chips{display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center;min-height:22px}
  #tct-top:not(.tct-isgame){min-height:58px}
  #tct-top .tct-chip{display:inline-flex;gap:3px;align-items:center;padding:1px 8px;border:1px solid var(--tct-bd);border-radius:11px;background:var(--tct-hover);white-space:nowrap;font-size:12px}
  #tct-top .tct-chip b{color:var(--tct-strong)}
  #tct-top .tct-chip.warn{background:var(--tct-warnbg);color:var(--tct-warnfg)}
  #tct-top .tct-chip.warn[style*="white-space:normal"]{display:block;flex:1 1 100%;border-radius:8px;padding:3px 10px;line-height:1.45}
  #tct-top .tct-chip.found{border-color:var(--tct-gold);color:var(--tct-gold);animation:tctPulse 1.2s ease-in-out 3}
  [data-tct-target]{position:relative;outline:3px solid #ffd54a;outline-offset:-3px}
  .tct-lockbadge{position:absolute;transform:translateX(-50%);background:#c62828;color:#fff;font:bold 15px/20px Arial,sans-serif;padding:0 7px;
    border-radius:10px;white-space:nowrap;pointer-events:none;z-index:99997;box-shadow:0 1px 4px rgba(0,0,0,.6)}
  [data-tct-ok]{outline:3px solid #7fe08a;outline-offset:-3px}
  [data-tct-garland]{position:relative;outline:3px solid #ffd54a;outline-offset:-3px;background-color:rgba(255,213,74,.35)!important}
  [data-tct-garland]::after{content:attr(data-tct-garland);position:absolute;top:2px;right:4px;min-width:16px;padding:0 3px;border-radius:8px;
    background:#c62828;color:#fff;font:bold 12px/16px Arial,sans-serif;text-align:center;pointer-events:none;z-index:5}
  .tct-blocked{position:fixed;width:34px;height:34px;margin:-17px 0 0 -17px;border:3px solid #ff3b3b;border-radius:50%;pointer-events:none;z-index:100000;animation:tctBlocked .45s ease-out forwards}
  .tct-blocked::after{content:"✕";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#ff3b3b;font:bold 16px Arial}
  @keyframes tctBlocked{from{transform:scale(.6);opacity:1}to{transform:scale(1.4);opacity:0}}
  @keyframes tctPulse{0%,100%{opacity:1}50%{opacity:.55}}
  @keyframes tctNpc{0%,100%{transform:translate(-50%,-50%) scale(1);opacity:.9}50%{transform:translate(-50%,-50%) scale(1.6);opacity:.35}}
  `;

  // Map highlight + label rules, rebuilt whenever a highlight setting or colour changes.
  function highlightCss() {
    const s = store.settings;
    const out = [];
    for (const t of HL_TYPES) {
      if (!s.hl[t.k]) continue;
      const c = colorOf(t.k);
      const isNpc = t.k === "santa" || t.k === "npc";
      const sel = isNpc ? `.ct-user.npc[data-tct-npc=${t.k === "santa" ? "santa" : "grinch"}]` : `.items-layer .ct-item[data-tct=${t.k}]`;
      if (s.highlight) {
        if (isNpc) {
          out.push(`${sel}{position:relative;z-index:10}${sel}::before{content:"";position:absolute;left:50%;top:50%;width:64px;height:64px;border-radius:50%;` +
            `transform:translate(-50%,-50%);border:6px solid ${c};animation:tctNpc 1s ease-in-out infinite;pointer-events:none}`);
        } else {
          const big = t.k === "gold" || t.k === "silver";
          const ring = s.keyedOnly && (t.k === "gold" || t.k === "silver" || t.k === "bronze") ? sel + ":not([data-tct-nokey])" : sel;
          out.push(`${ring}{border-radius:50%;box-shadow:0 0 0 ${big ? 4 : 3}px ${c},0 0 ${big ? 20 : 14}px ${big ? 8 : 4}px ${c};` +
            `animation:tctPulse ${t.k === "gold" ? 1.2 : 1.6}s ease-in-out infinite}`);
        }
      }
      if (s.labels) {
        const lsel = s.keyedOnly && (t.k === "gold" || t.k === "silver" || t.k === "bronze") ? sel + ":not([data-tct-nokey])" : sel;
        out.push(`${lsel}{overflow:visible!important}${lsel}::after{content:attr(data-tct-label);position:absolute;left:50%;top:-17px;transform:translateX(-50%);` +
          `font:700 11px/14px Arial,sans-serif;letter-spacing:.3px;color:${c};background:rgba(12,14,18,.92);border:1px solid ${c};padding:0 5px;border-radius:7px;` +
          `white-space:nowrap;pointer-events:none;z-index:30;text-shadow:0 0 2px #000;box-shadow:0 1px 4px rgba(0,0,0,.7)}`);
      }
    }
    return out.join("\n");
  }

  // Minigame visual assists + map tweaks, rebuilt when settings change.
  function assistCss() {
    const s = store.settings, out = [];
    if (s.clearVignette) out.push(".ct-user-wrap .user-map:before{display:none!important}");
    if (s.games.wreath) out.push("html:not([data-tct-wreath-done]) img[alt='christmas wreath']{display:none!important}");
    if (s.games.snowball) out.push("div[class^='moving-block'] img[alt^='santa']{display:none!important}");
    if (s.games.santaclaw) out.push(CLAWS_DECOYS.map((x) => `[class^='cell'] img[src^='${CLAWS_PREFIX}${x}']`).join(",") + "{display:none!important}");
    return out.join("\n");
  }

  function applyStyles() {
    const set = (id, css) => {
      let el = document.getElementById(id);
      if (!el) { el = document.createElement("style"); el.id = id; (document.head || document.documentElement).appendChild(el); }
      if (el.textContent !== css) el.textContent = css;
    };
    set("tct-style-base", CSS);
    set("tct-style-hl", highlightCss());
    set("tct-style-assist", assistCss());
  }

  // ============================== UI ==============================

  const GUIDE_HTML = `
    <h4>Every day</h4>
    <ul>
      <li><b>Bump into Santa once a day</b> for a free present (he remembers you across all maps). Rarely it's an ornament: +1–5% item spawn rate, permanent.</li>
      <li><b>Win 5 different coupon minigames.</b> Each first win gives 1 Prize Coupon (max ${COUPONS_PER_DAY}/day); rare cosmetic hats only drop inside coupon games. Easy ones with this helper: Word Fixer, Hangman, Garland, Santa Claws, Snowball Shooter.</li>
      <li>Then walk. Presents spawn around you as you move and only you can see them.</li>
    </ul>
    <h4>Where to walk</h4>
    <ul>
      <li><b>Stick to Snowglobe maps: +50% loot.</b> 🌐 marks them in Stats. Christmas Town (official), Tinseltown, Christmas Mountain, Rickmas Torn, Police Navidad, Goblin King Quest, Winter in Gatlin, Holiday terror, Kiss My Festivus 19, Chedburn Towers, Pokemon CT v2.0, Kidnapped Santa, Among Us in Torn, DoggoQuest, Long way from home, Stanley Hotel, Maltese Snow Globe, Christmystery Town, Legend of Torn.</li>
      <li>Finishing a map's story earns its Snowglobe item: +1% item spawn rate, permanent.</li>
      <li><b>Your finds:</b> presents, keys and combination chests spawn around you and only you see them. Gold/silver/bronze chests are shared and don't count as finds.</li>
      <li><b>Loot comes in batches capped by a cooldown.</b> When it stops, it's not a bug: wander off, do some crimes and come back later. The helper counts finds per batch, learns your usual batch size and cooldown length, and warns when you reach the batch size or go about 4× your usual gap without a find (2×: try another area).</li>
      <li>Presents you miss aren't lost: they go back into your pool and can spawn again.</li>
      <li>Follow the 🧭 route in the banner. Hazards (slime, icy lakes) send you to the medical tent far away; note your coordinates first.</li>
    </ul>
    <h4>Keys &amp; chests</h4>
    <ul>
      <li><b>Gold, silver and bronze chests are shared:</b> everyone on the map sees them and they vanish when anyone opens them, so be quick. They need the matching key; the helper only shows the ones you hold a key for. Gold and silver may spawn a little more this year.</li>
      <li><b>Combination chests are yours alone</b> (3 different digits 1–9, 4 tries). Use the 🔢 solver: start with 123.</li>
      <li>Unused keys carry over to next year. Avoid the Grinch.</li>
    </ul>
    <h4>Bucks, coupons, shops</h4>
    <ul>
      <li>Christmas Bucks come from minigames, chests, Santa and the wheel's bucks slice.</li>
      <li><b>Speed ornaments first</b> (+5% walk speed each, only sold for Bucks): Snowshoes 30, Skis 85, Snowboard 120, Sleigh 270, Snowmobile 495. Shop at 123,63 on the official map. Bucks carry over.</li>
      <li>Beer Tent: a Glass of Beer for 1 Buck (+2 nerve), worth stockpiling.</li>
      <li><b>Prize Coupons: save them and exchange all at once on the last day</b> at the Coupon Exchange (77,48 on the official map). You can't pick prizes, everything is exchanged together, and more coupons = better haul. Unspent coupons carry over, but the exchange only works while CT is open.</li>
    </ul>
    <h4>Turning loot into money</h4>
    <ul>
      <li>To see what your haul is worth: open your loot items on the Item Market (the Loot tab lists the ones still missing, with links), or add an API key in Settings and press <b>Load prices</b> (this also names gifts on the map).</li>
      <li>Prices usually dip while everyone dumps loot during the event. Sell common junk early and hold the rarer stuff until the flood passes.</li>
    </ul>
    <div class="tct-dim">2026: Christmas Town is open Dec 19 → Dec 31, from your own event start time (set in Settings; yours is 16:00 TCT). Rules from Torn's 2026 announcement.</div>`;

  let panel, flashMsg = "", flashTimer = 0;
  function flash(msg) {
    flashMsg = msg;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashMsg = ""; scheduleRender(); }, 5000);
    scheduleRender();
  }

  let renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(() => { renderQueued = false; render(); renderTop(); }, 30);
  }

  // Hide the panel in the map editor / "my maps" pages, where it's just in the way.
  function updateVisibility() {
    if (!panel) return;
    const editor = /mapeditor|parametereditor|mymaps/i.test(location.href);
    panel.style.display = editor ? "none" : "";
  }

  // ---- floating / dragging ----
  function placePanel(x, y) {
    const w = panel.offsetWidth || 340;
    x = Math.min(Math.max(0, x), Math.max(0, innerWidth - w));
    y = Math.min(Math.max(0, y), Math.max(0, innerHeight - 34)); // header always reachable
    panel.style.left = x + "px";
    panel.style.top = y + "px";
    panel.style.right = "auto";
    panel.style.bottom = "auto";
    const sz = store.ui.size;
    if (sz && !isCollapsed()) {
      panel.style.height = Math.max(140, Math.min(sz.h, innerHeight - y - 4)) + "px";
      panel.style.maxHeight = "none";
    } else {
      panel.style.height = "";
      panel.style.maxHeight = Math.max(140, innerHeight - y - 8) + "px";
    }
  }
  function applyPanelPos() {
    const p = store.ui.pos, sz = store.ui.size;
    panel.style.width = sz ? Math.min(sz.w, innerWidth - 8) + "px" : "";
    if (p && isFinite(p.x) && isFinite(p.y)) { placePanel(p.x, p.y); return; }
    if (sz) { // custom size but no position yet: keep it in the bottom-right corner
      const h = isCollapsed() ? panel.offsetHeight : Math.min(sz.h, innerHeight - 24);
      placePanel(innerWidth - Math.min(sz.w, innerWidth - 8) - 12, innerHeight - h - 12);
      return;
    }
    panel.style.left = panel.style.top = panel.style.height = "";
    panel.style.right = "12px";
    panel.style.bottom = "12px";
    panel.style.maxHeight = "";
  }
  function initResize() {
    for (const h of panel.querySelectorAll(".tct-rz")) {
      h.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        if (isSide()) store.ui.sideW = null; else store.ui.size = null;
        save(); applyLayout();
      });
      h.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        const dir = h.dataset.rz, r = panel.getBoundingClientRect();
        const st = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, w: r.width, h: r.height };
        try { h.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
        panel.classList.add("tct-resizing");
        const MINW = 290, MINH = 150;
        const move = (ev) => {
          const dx = ev.clientX - st.x, dy = ev.clientY - st.y;
          if (isSide()) {
            const w = Math.min(Math.max(MINW, st.w - dx), innerWidth - 40);
            panel.style.width = w + "px"; store.ui.sideW = Math.round(w);
            return;
          }
          let l = st.l, t = st.t, w = st.w, hh = st.h;
          if (dir.includes("e")) w = st.w + dx;
          if (dir.includes("w")) { w = st.w - dx; l = st.l + dx; }
          if (dir.includes("s")) hh = st.h + dy;
          if (dir.includes("n")) { hh = st.h - dy; t = st.t + dy; }
          if (w < MINW) { if (dir.includes("w")) l -= MINW - w; w = MINW; }
          if (hh < MINH) { if (dir.includes("n")) t -= MINH - hh; hh = MINH; }
          if (l < 0) { w += l; l = 0; }
          if (t < 0) { hh += t; t = 0; }
          w = Math.min(w, innerWidth - l); hh = Math.min(hh, innerHeight - t);
          Object.assign(panel.style, { left: l + "px", top: t + "px", right: "auto", bottom: "auto", width: w + "px" });
          if (!isCollapsed()) Object.assign(panel.style, { height: hh + "px", maxHeight: "none" });
        };
        const up = () => {
          h.removeEventListener("pointermove", move); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up);
          panel.classList.remove("tct-resizing");
          if (!isSide()) {
            const r2 = panel.getBoundingClientRect();
            store.ui.pos = { x: Math.round(r2.left), y: Math.round(r2.top) };
            store.ui.size = { w: Math.round(r2.width), h: isCollapsed() ? (store.ui.size ? store.ui.size.h : 420) : Math.round(r2.height) };
          }
          save(); spyRail();
        };
        h.addEventListener("pointermove", move); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up);
      });
    }
  }
  // ---- window modes: float (drag), minimized, maximized, drawer on the right edge ----
  const isSide = () => store.ui.mode === "side";
  const isCollapsed = () => !!store.ui.collapsed && !isSide() && !store.ui.max;
  function applyLayout() {
    if (!panel) return;
    const ui = store.ui;
    panel.classList.toggle("tct-side", isSide());
    panel.classList.toggle("tct-open", isSide() && !!ui.sideOpen);
    panel.classList.toggle("tct-max", !!ui.max);
    panel.classList.toggle("tct-collapsed", isCollapsed());
    if (!isSide() && !ui.max) applyPanelPos();
    else {
      panel.style.height = "";
      panel.style.width = isSide() && !ui.max && ui.sideW ? Math.min(ui.sideW, innerWidth - 40) + "px" : "";
    }
    const b = (k) => panel.querySelector(`.tct-win [data-win=${k}]`);
    b("min").title = isSide() ? "Close the drawer" : "Minimize";
    b("max").textContent = ui.max ? "❐" : "□";
    b("max").title = ui.max ? "Restore size (Esc)" : "Maximize";
    b("side").textContent = isSide() ? "⧉" : "⇥";
    b("side").title = isSide() ? "Back to a floating window" : "Drawer on the right edge";
    panel.querySelector(".tct-head").title = isSide() ? "Click to close" : ui.max ? "Click to restore size" : "Drag to move · click to fold";
  }
  function onWinButton(e) {
    const btn = e.target.closest("[data-win]");
    if (!btn) return;
    e.stopPropagation();
    const ui = store.ui;
    switch (btn.dataset.win) {
      case "min": if (isSide()) ui.sideOpen = false; else { ui.max = false; ui.collapsed = true; } break;
      case "max": ui.max = !ui.max; if (ui.max) { ui.collapsed = false; if (isSide()) ui.sideOpen = true; } break;
      case "side": if (isSide()) ui.mode = "float"; else { ui.mode = "side"; ui.sideOpen = true; ui.collapsed = false; } break;
      case "dock": ui.mode = "float"; ui.max = false; ui.pos = null; ui.collapsed = false; break;
    }
    save(); applyLayout(); render();
  }

  // ---- navigation rail: tabs + a jump link for every part (h4) of the open tab ----
  const TABS = [["today", "📋", "Today"], ["nearby", "🧭", "Nearby"], ["loot", "💰", "Loot"], ["stats", "📊", "Stats"], ["guide", "📖", "Guide"], ["settings", "⚙️", "Settings"]];
  let railKey = "";
  function renderRail() {
    const rail = panel.querySelector(".tct-rail"), body = panel.querySelector(".tct-body");
    const heads = [...body.querySelectorAll("h4")].map((h) => (h.firstChild && h.firstChild.textContent || h.textContent).trim().replace(/[:(].*$/, "").trim());
    const key = store.ui.tab + "|" + heads.join("|");
    if (key === railKey) return;
    railKey = key;
    rail.innerHTML = TABS.map(([k, icon, label]) => `<button class="tct-rt${k === store.ui.tab ? " on" : ""}" data-tab="${k}" title="${label}"><span class="i">${icon}</span>${label}</button>` +
      (k === store.ui.tab ? heads.map((h, i) => `<button class="tct-rs" data-sec="${i}" title="${esc(h)}">${esc(h)}</button>`).join("") : "")).join("");
    spyRail();
  }
  function spyRail() {
    const body = panel.querySelector(".tct-body");
    const heads = body.querySelectorAll("h4");
    let cur = 0;
    heads.forEach((h, i) => { if (h.offsetTop - 12 <= body.scrollTop) cur = i; });
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4 && heads.length) cur = heads.length - 1;
    panel.querySelectorAll(".tct-rail .tct-rs").forEach((b) => b.classList.toggle("on", +b.dataset.sec === cur));
  }

  function initDrag() {
    const head = panel.querySelector(".tct-head");
    let st = null;
    head.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.target.closest("button")) return;
      const r = panel.getBoundingClientRect();
      st = { x: e.clientX, y: e.clientY, l: r.left, t: r.top, moved: false, fixed: isSide() || !!store.ui.max };
      try { head.setPointerCapture(e.pointerId); } catch (err) { /* old browsers */ }
    });
    head.addEventListener("pointermove", (e) => {
      if (!st) return;
      const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (st.fixed || (!st.moved && Math.abs(dx) + Math.abs(dy) < 5)) return;
      if (!st.moved) { st.moved = true; panel.classList.add("tct-dragging"); }
      placePanel(st.l + dx, st.t + dy);
    });
    head.addEventListener("pointerup", () => {
      if (!st) return;
      const moved = st.moved;
      st = null;
      panel.classList.remove("tct-dragging");
      if (moved) {
        const r = panel.getBoundingClientRect();
        store.ui.pos = { x: Math.round(r.left), y: Math.round(r.top) };
      } else if (isSide()) store.ui.sideOpen = false;
      else if (store.ui.max) store.ui.max = false;
      else store.ui.collapsed = !store.ui.collapsed;
      save(); applyLayout(); render();
    });
    head.addEventListener("pointercancel", () => { st = null; panel.classList.remove("tct-dragging"); });
    let rz = 0;
    window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(applyLayout, 100); });
  }

  // ---- map observer: watches only the map once it exists, falls back to body until then ----
  let mapObs = null, mapObsTarget = null;
  function attachObserver() {
    const target = document.querySelector(".ct-wrap") || document.body;
    if (target === mapObsTarget && target.isConnected) return;
    if (mapObs) mapObs.disconnect();
    mapObsTarget = target;
    let queued = false;
    mapObs = new MutationObserver((recs) => {
      if (queued) return;
      if (target === document.body && recs.every((r) => panel.contains(r.target))) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (mapObsTarget === document.body) attachObserver(); // map appeared → narrow the observer
        paintMap();
        drawOverlay();
        readPage();
        if (!document.getElementById("tct-top")) renderTop(); // React re-rendered the wrapper
      });
    });
    mapObs.observe(target, { childList: true, subtree: true });
  }

  function buildUI() {
    if (document.getElementById("tct-panel")) return;
    applyStyles();
    applyTheme();
    if (document.body) new MutationObserver(applyTheme).observe(document.body, { attributes: true, attributeFilter: ["class"] });

    panel = document.createElement("div");
    panel.id = "tct-panel";
    panel.innerHTML = `
      <div class="tct-head" title="Drag to move · click to fold"><span>🎄 CT <span class="tct-ver" title="CT Helper version">v${esc(SHOWN_VERSION)}</span></span><span class="tct-sum"></span><span class="tct-win">` +
      `<button data-win="min" title="Minimize">–</button><button data-win="max" title="Maximize">□</button>` +
      `<button data-win="side" title="Drawer on the right edge">⇥</button><button data-win="dock" title="Back to the corner">⌂</button></span></div>
      <div class="tct-main"><div class="tct-body"></div><nav class="tct-rail"></nav></div>
      <div class="tct-handle" title="Open / close">🎄 CT Helper · v${esc(SHOWN_VERSION)}</div>` +
      ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map((d) => `<div class="tct-rz" data-rz="${d}" title="Drag to resize · double-click to reset"></div>`).join("");
    document.body.appendChild(panel);
    applyLayout();
    initDrag();
    initResize();

    panel.querySelector(".tct-rail").addEventListener("click", (e) => {
      const t = e.target.closest("[data-tab]");
      if (t) {
        if (store.ui.tab !== t.dataset.tab) { store.ui.tab = t.dataset.tab; save(); render(); }
        panel.querySelector(".tct-body").scrollTop = 0;
        return;
      }
      const sec = e.target.closest("[data-sec]");
      if (sec) {
        const body = panel.querySelector(".tct-body");
        const h = body.querySelectorAll("h4")[+sec.dataset.sec];
        if (h) body.scrollTo({ top: Math.max(0, h.offsetTop - 4), behavior: "smooth" });
      }
    });
    panel.querySelector(".tct-body").addEventListener("scroll", spyRail, { passive: true });
    panel.querySelector(".tct-win").addEventListener("click", onWinButton);
    panel.querySelector(".tct-handle").addEventListener("click", () => {
      store.ui.sideOpen = !store.ui.sideOpen; save(); applyLayout(); render();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || !panel) return;
      if (store.ui.max) { store.ui.max = false; save(); applyLayout(); render(); }
    });
    panel.querySelector(".tct-body").addEventListener("click", onBodyClick);
    panel.querySelector(".tct-body").addEventListener("change", onBodyChange);

    attachObserver();
    setInterval(() => {
      if (!mapObsTarget || !mapObsTarget.isConnected || mapObsTarget === document.body) attachObserver();
      if (document.hidden) return;
      readPage();
      if (!state.game && store.settings.banner) renderTop(); // keep "session / since last find" times ticking
      if (store.ui.collapsed) return;
      const el = panel.querySelector(".tct-clock");
      if (el) el.textContent = clockText();
    }, 1000);
    window.addEventListener("hashchange", updateVisibility);
    updateVisibility();
    render();
    renderTop();
  }

  function clockText() {
    const now = new Date();
    const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const s = Math.max(0, Math.floor((next - now.getTime()) / 1000));
    const hh = String(Math.floor(s / 3600)).padStart(2, "0"), mm = String(Math.floor(s / 60) % 60).padStart(2, "0"), ss = String(s % 60).padStart(2, "0");
    const left = eventLeftMs();
    const ev = left == null ? "" : left <= 0 ? " · CT closed" : ` · CT closes in ${Math.floor(left / 86400000)}d ${Math.floor(left / 3600000) % 24}h`;
    return `TCT ${now.toISOString().slice(11, 19)} · daily reset in ${hh}:${mm}:${ss}${ev}`;
  }
  // Christmas Town closes on Dec 31 at your own event start time (TCT).
  function eventEndMs() {
    const now = new Date(), m = String(store.settings.eventStart || "16:00").match(/^(\d{1,2}):(\d{2})$/) || [0, 16, 0];
    if (now.getUTCMonth() !== 11) return null;
    return Date.UTC(now.getUTCFullYear(), 11, 31, +m[1], +m[2]);
  }
  function eventLeftMs() { const e = eventEndMs(); return e == null ? null : e - Date.now(); }

  function onBodyClick(e) {
    const fold = e.target.closest("[data-fold]");
    if (fold) {
      const k = fold.dataset.fold;
      const cur = foldState(k, fold.dataset.auto === "1");
      (store.ui.folds || (store.ui.folds = {}))[k] = { v: !cur, day: tctDate() };
      save(); render(); return;
    }
    const g = e.target.closest("[data-game]");
    if (g) {
      // Manual override: cycle not played → played → won → not played
      const d = today(), k = g.dataset.game;
      const cur = d.games[k] || { played: false, won: false };
      d.games[k] = cur.won ? { played: false, won: false } : cur.played ? { played: true, won: true } : { played: true, won: false };
      save(); render(); return;
    }
    const act = e.target.closest("[data-act]");
    if (!act) return;
    const a = act.dataset.act;
    if (a === "mapPreview") { openMapPreview(); return; }
    if (a === "sweepStart") { startSweep(); return; }
    if (a === "dailyToggle") { store.ui.dailyOn = !store.ui.dailyOn; save(); planRoute(); render(); renderTop(); return; }
    if (a === "sweepStop") { stopSweep(); return; }
    if (a === "lootToday") { store.ui.lootView = "today"; save(); render(); }
    else if (a === "statsToday") { store.ui.statsView = "today"; save(); render(); }
    else if (a === "statsAll") { store.ui.statsView = "all"; save(); render(); }
    else if (a === "csvAgg") exportCsv("agg");
    else if (a === "csvLog") exportCsv("log");
    else if (a === "csvFat") exportCsv("fatigue");
    else if (a === "csvSes") exportCsv("sessions");
    else if (a === "lootAll") { store.ui.lootView = "all"; save(); render(); }
    else if (a === "prices") loadPrices();
    else if (a === "testBeep") chirp(true);
    else if (a === "dock") { Object.assign(store.ui, { mode: "float", max: false, pos: null, collapsed: false }); save(); applyLayout(); render(); }
    else if (a === "forgetWalls") { store.walls[statsRun.mapKey] = []; wallCache.key = ""; save(); planRoute(); drawOverlay(); flash("Walls forgotten for this map."); }
    else if (a === "resetSize") { store.ui.size = null; store.ui.sideW = null; save(); applyLayout(); }
    else if (a === "sideMode") { Object.assign(store.ui, { mode: "side", sideOpen: true, collapsed: false }); save(); applyLayout(); render(); }
    else if (a === "special") {
      const d = today(), k = act.dataset.k;
      if (specialDone(d, k)) {
        if (d.special) delete d.special[k];
        if (k !== "santa" && d.games[k]) d.games[k] = { played: false, won: false };
      } else (d.special || (d.special = {}))[k] = { at: Date.now(), how: "manual", msg: "" };
      save(); render(); renderTop(); paintMap(true);
    }
    else if (a === "resetColors") {
      store.settings.colors = { ...DEFAULTS.settings.colors }; save(); applyStyles(); render(); renderTop();
    } else if (a === "exportDbg") {
      const raw = (() => { try { return localStorage.getItem(DBG_KEY) || "[]"; } catch (e) { return "[]"; } })();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([JSON.stringify({ version: SHOWN_VERSION, combo: { hist: combo.hist, attemptsLeft: combo.attemptsLeft }, log: JSON.parse(raw) }, null, 1)], { type: "application/json" }));
      link.download = "ct-helper-debug-" + tctDate() + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    } else if (a === "export") {
      const blob = new Blob([JSON.stringify(store, (k, v) => (k === "apiKey" || k === "itemDb" ? undefined : v), 2)], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = "ct-helper-" + tctDate() + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    } else if (a === "resetToday") {
      if (confirm("Clear today's checklist and loot counts?")) { delete store.days[tctDate()]; save(); render(); }
    } else if (a === "resetAll") {
      if (confirm("Clear ALL CT Helper data (loot history, checklists)? Settings and API key are kept.")) {
        store.days = {}; store.loot = {}; store.stats = { maps: {}, days: {}, log: [], sessions: [], spots: {}, spotsSeeded: true }; save(); render();
      }
    }
  }

  function onBodyChange(e) {
    const t = e.target, n = t.name || "", s = store.settings;
    if (n === "highlight") s.highlight = t.checked;
    else if (n === "labels") s.labels = t.checked;
    else if (n === "keyedOnly") s.keyedOnly = t.checked;
    else if (n === "theme") { s.theme = t.value; save(); applyTheme(); return; }
    else if (n === "sweepBudget") { s.sweepBudget = +t.value || 250; save(); if (state.sweep) startSweep(); return; }
    else if (n === "route") s.route = t.checked;
    else if (n === "routeOverlay") s.routeOverlay = t.checked;
    else if (n === "eventStart") { if (/^\d{1,2}:\d{2}$/.test(t.value.trim())) s.eventStart = t.value.trim(); }
    else if (n === "banner") s.banner = t.checked;
    else if (n === "bannerPos") s.bannerPos = t.value === "top" ? "top" : "map";
    else if (n === "bannerMax") s.bannerMax = Math.min(30, Math.max(1, Math.round(Number(t.value) || 8)));
    else if (n.startsWith("hl:")) s.hl[n.slice(3)] = t.checked;
    else if (n.startsWith("color:")) s.colors[n.slice(6)] = safeColor(t.value, s.colors[n.slice(6)]);
    else if (n.startsWith("game:")) s.games[n.slice(5)] = t.checked;
    else if (n === "vignette") s.clearVignette = t.checked;
    else if (n === "wreathGuard") s.wreathGuard = t.checked;
    else if (n === "comboSolver") s.comboSolver = t.checked;
    else if (n === "comboPreset") s.comboPreset = t.checked;
    else if (n === "chirp") s.chirp = t.checked;
    else if (n === "chirpFor") s.chirpFor = t.value === "any" ? "any" : "chests";
    else if (n === "apiKey") s.apiKey = t.value.trim();
    else if (n === "words") { store.customWords = t.value; wordCache = null; }
    save();
    applyStyles();
    paintMap(true);
    planRoute();
    drawOverlay();
    renderTop();
  }

  let lastBodyHtml = "";
  function render() {
    if (!panel) return;
    panel.classList.toggle("tct-collapsed", isCollapsed());
    const d = today();
    const won = couponsToday(d);
    const chests = state.items.filter((i) => i.kind === "chest" && openable(i)).length;
    const sum = `🎟 ${Math.min(won, COUPONS_PER_DAY)}/${COUPONS_PER_DAY}` + (chests ? ` · 📦 ${chests}` : "") + ` · 🎁 ${d.finds}` + (store.shop.bucks != null ? ` · 💰${store.shop.bucks}` : "") + (SPECIALS.some((sp) => specialDone(d, sp.k)) ? " · " + SPECIALS.filter((sp) => specialDone(d, sp.k)).map((sp) => sp.icon).join("") + "✓" : "");
    const sumEl = panel.querySelector(".tct-sum");
    if (sumEl.textContent !== sum) sumEl.textContent = sum;
    if (isCollapsed() || (isSide() && !store.ui.sideOpen)) return;

    const body = panel.querySelector(".tct-body");
    // Don't clobber a field the user is typing in.
    if (body.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
    const tab = store.ui.tab;
    const html =
      (tab === "today" ? renderToday(d, won)
        : tab === "nearby" ? renderNearby()
          : tab === "loot" ? renderLoot(d)
            : tab === "stats" ? renderStats()
            : tab === "guide" ? GUIDE_HTML
              : renderSettings()) +
      `<div class="tct-flash">${esc(flashMsg)}</div>`;
    // The clock line changes every second on its own; compare without it so we don't rebuild for nothing.
    const cmp = html.replace(/<div class="tct-dim tct-clock">[^<]*<\/div>/, "");
    if (cmp === lastBodyHtml && body.firstChild) { renderRail(); return; }
    lastBodyHtml = cmp;
    const scroll = body.scrollTop;
    body.innerHTML = html;
    body.scrollTop = scroll;
    renderRail();
  }

  function renderToday(d, won) {
    const pct = Math.min(100, (won / COUPONS_PER_DAY) * 100);
    const extraKeys = Object.keys(d.games).filter((k) => !GAME_BY_KEY[k]);
    const rows = [...COUPON_GAMES.map((g) => g.key), ...extraKeys].map((k) => {
      const s = d.games[k] || {};
      const icon = s.won ? "✅" : s.played ? "🟡" : "⬜";
      const meta = GAME_BY_KEY[k] || {};
      const helped = meta.assist && assistOn(k) ? ` <span class="tct-dim" title="Helper on">🤖</span>` : "";
      return `<tr class="tct-game" data-game="${esc(k)}" title="${esc(meta.tip || "")}"><td>${icon}</td><td>${esc(gameName(k))}${helped}</td><td class="n tct-dim">${s.won ? "won" : s.played ? "played" : ""}</td></tr>`;
    }).join("");
    const todo = [];
    if (won < COUPONS_PER_DAY) todo.push(`Win ${COUPONS_PER_DAY - won} more different minigame${COUPONS_PER_DAY - won === 1 ? "" : "s"} for coupons (🤖 = helper does the hard part).`);
    else todo.push("All 5 coupons banked today. Now just walk and loot.");
    const evLeft = eventLeftMs();
    if (evLeft != null && evLeft > 0 && evLeft < 86400000) todo.unshift(`<b>Last day:</b> exchange all your Prize Coupons at the Coupon Exchange (77,48 on the official map) before ${esc(store.settings.eventStart)} TCT. More coupons at once = better haul.`);
    const curMap = store.stats.maps[statsRun.mapKey];
    if (curMap && isSnowglobeMap(curMap) === false) todo.push(`You're on <b>${esc(curMap)}</b>, which has no Snowglobe. Snowglobe maps give 50% more loot (list in the Guide).`);
    const dryT = dryInfo();
    if (dryT && dryT.level === 2) {
      const est = cooldownEstimate();
      todo.unshift(`${dryT.steps} steps / ${fmtDur(dryT.ms)} without a find (4× your usual ~${dryT.gap}): probably on the loot cooldown: walking won't bring it back sooner. ` +
        (est.ms ? `It usually came back after ~${fmtDur(est.ms)}${dryT.ms < est.ms ? ` (come back in ~${fmtDur(est.ms - dryT.ms)})` : ""}.` : "Do some crimes and come back later."));
    }
    else if (dryT && dryT.level === 1) {
      const sp = bestSpots(2);
      todo.unshift(`${dryT.steps} steps without a find (usual ~${dryT.gap}): ` + (sp.length ? `try ${sp.map(spotText).join(" or ")}.` : `try a different area${freshDirection() ? " (head " + freshDirection() + ")" : ""} or another map.`));
    }
    const sp = speedStatus();
    if (sp.next && sp.bucks != null) {
      todo.push(sp.toNext === 0 ? `You can buy <b>${sp.next.name}</b> (${sp.next.cost} bucks) in the Gift shop now.`
        : `Next speed ornament: <b>${sp.next.name}</b> (${sp.next.cost}). ${sp.toNext} bucks to go.`);
    } else if (sp.owned && !sp.next) todo.push("All 5 speed ornaments owned.");
    else todo.push("Open the Gift shop once so the helper can read your bucks and speed ornaments.");
    if (state.items.some((i) => i.kind === "chest")) todo.push("There's a chest on screen. Follow the banner above the map.");
    const keys = state.keys.length ? state.keys.map((k) => `${esc(k.name)} ×${k.qty}`).join(", ")
      : state.keysKnown ? "none" : "<span class=\"tct-dim\">— (shown after the map loads)</span>";
    const mods = state.mods.spawn === null ? "<span class=\"tct-dim\">— (shown after the map loads)</span>"
      : `spawn +${state.mods.spawn}% · speed +${state.mods.speed}%`;
    const onceDone = SPECIALS.filter((x) => specialDone(d, x.k));
    const onceStatus = SPECIALS.map((x) => x.icon + (specialDone(d, x.k) ? "✓" : "✗")).join(" ");
    const onceRows = SPECIALS.map((x) => {
      const v = specialDone(d, x.k);
      return `<div class="tct-row tct-game" data-act="special" data-k="${x.k}" title="${esc(v && v.msg ? v.msg : "Tap to fix by hand")}"><span>${x.icon} ${esc(x.name)}</span>` +
        `<span>${v ? `✅ ${x.done}${v.at ? " " + santaTime(v) : ""}${v.how === "manual" ? " (by hand)" : ""}${v.gift ? ` · 🎁 ${esc(v.gift)}` : ""}` : `⬜ ${x.todo}`}</span></div>`;
    }).join("");
    const couponStatus = `${won}/${COUPONS_PER_DAY}${won >= COUPONS_PER_DAY ? " ✓" : ` · ${COUPONS_PER_DAY - won} left`}${d.couponsTorn ? " · checked with Torn" : ""}`;
    return `
      <div class="tct-dim tct-clock">${clockText()}</div>
      ${foldSection("once", "Once a day", onceStatus, onceDone.length === SPECIALS.length, onceRows)}
      ${foldSection("coupons", "Prize coupons", couponStatus, won >= COUPONS_PER_DAY, `
        <div class="tct-bar"><i style="width:${pct}%"></i></div>
        <table>${rows}</table>
        <div class="tct-dim">Ticks itself when you play or win. Tap a row to fix it by hand.</div>`)}
      ${foldSection("todo", "What to do now", "", false, `<ul>${todo.map((t) => `<li>${t}</li>`).join("")}</ul>`)}
      ${foldSection("you", "You", "", false, `
        <div class="tct-row"><span>Ornaments</span><span>${mods}</span></div>
        <div class="tct-row"><span>Keys</span><span>${keys}</span></div>
        <div class="tct-row"><span>Steps today</span><span>${d.steps.toLocaleString()}</span></div>
        ${(() => { const ses = sessionNow(), dr = dryInfo(); return (ses ? `<div class="tct-row"><span>This session</span><span>${fmtDur(Date.now() - ses.start)} · ${ses.steps.toLocaleString()} steps</span></div>` : "") +
          (dr ? `<div class="tct-row"><span>Since last find</span><span>${fmtAgo(dr.ms)} · ${dr.steps.toLocaleString()} steps <span class="tct-dim">(usual ~${dr.gap})</span></span></div>` : ""); })()}
        <div class="tct-row"><span>Finds today</span><span>${d.finds.toLocaleString()}</span></div>`)}
      ${foldSection("bucks", "Christmas Bucks &amp; speed ornaments", sp.bucks != null ? "💰" + sp.bucks : "", false, speedHtml(sp))}`;
  }

  // Foldable section. A fold you set by hand holds for the rest of the TCT day; otherwise it folds itself when done.
  function foldState(key, autoDone) {
    const m = (store.ui.folds || {})[key];
    return m && m.day === tctDate() ? m.v : !!autoDone;
  }
  function foldSection(key, title, status, autoDone, inner) {
    const folded = foldState(key, autoDone);
    return `<h4 class="tct-fold" data-fold="${key}" data-auto="${autoDone ? 1 : 0}" title="Click to ${folded ? "open" : "fold"}">${title}` +
      `<span class="tct-fs">${status}</span><span class="tct-caret">${folded ? "▸" : "▾"}</span></h4>${folded ? "" : `<div class="tct-sec">${inner}</div>`}`;
  }

  function speedHtml(sp) {
    const bucks = sp.bucks == null ? `<span class="tct-dim">— (open the Gift shop once)</span>` : `💰 <b>${sp.bucks}</b>`;
    if (!sp.owned) return `<div class="tct-row"><span>Bucks</span><span>${bucks}</span></div><div class="tct-dim">Owned ornaments show after you open the Gift shop.</div>`;
    const spent = SPEED_ORNAMENTS.filter((o) => sp.owned.includes(o)).reduce((s, o) => s + o.cost, 0);
    const total = SPEED_ORNAMENTS.reduce((s, o) => s + o.cost, 0);
    const pct = Math.min(100, ((spent + (sp.bucks || 0)) / total) * 100);
    return `<div class="tct-row"><span>Bucks</span><span>${bucks}</span></div>
      <table>${SPEED_ORNAMENTS.map((o) => {
        const own = sp.owned.includes(o);
        const go = !own && sp.bucks != null ? (sp.bucks >= o.cost ? "can buy" : `${o.cost - sp.bucks} to go`) : "";
        return `<tr><td>${own ? "✅" : o === sp.next ? "➡️" : "⬜"}</td><td>${o.name} <span class="tct-dim">+5%</span></td><td class="n">${o.cost}</td><td class="n tct-dim">${own ? "owned" : go}</td></tr>`;
      }).join("")}</table>
      <div class="tct-bar"><i style="width:${pct}%"></i></div>
      <div class="tct-dim">${sp.owned.length}/5 owned (+${sp.owned.length * 5}% speed)${sp.left.length ? ` · ${sp.needAll} bucks for the rest${sp.toAll != null ? `, ${sp.toAll} to go` : ""}` : ""}${sp.src !== "shop" ? " · from inventory; open the Gift shop to confirm" : ""}</div>`;
  }

  function renderStats() {
    const range = store.ui.statsView === "today" ? "today" : "all";
    const maps = statsSum(range, "maps"), hours = statsSum(range, "hours");
    const tot = aggOf({}, "t");
    for (const a of Object.values(maps)) {
      tot.steps += a.steps; tot.ms += a.ms;
      for (const [c, n] of Object.entries(a.sp)) tot.sp[c] = (tot.sp[c] || 0) + n;
      for (const [c, n] of Object.entries(a.f)) tot.f[c] = (tot.f[c] || 0) + n;
    }
    const btns = `<div><button class="tct-btn ${range === "today" ? "" : "off"}" data-act="statsToday">Today</button><button class="tct-btn ${range === "all" ? "" : "off"}" data-act="statsAll">Whole event</button></div>`;
    if (!tot.steps) return btns + `<div class="tct-dim" style="margin-top:6px">No steps recorded ${range === "today" ? "today" : "yet"}. Walk a bit and come back.</div>` +
      ((store.stats.sessions || []).length ? sessionsHtml(range) + `<h4>Export</h4><button class="tct-btn" data-act="csvSes">Sessions CSV</button>` : "");
    const MIN = 150; // steps before a map/hour is trusted for "best"
    const row = (label, a, best) => `<tr${best ? ' style="background:#24352a"' : ""}><td>${label}${best ? " ⭐" : ""}</td><td class="n">${a.steps}</td>` +
      `<td class="n tct-dim">${a.ms ? fmtDur(a.ms) : ""}</td><td class="n">${f1(per100(a.sp.item || 0, a.steps))}</td><td class="n">${f1(per100(a.sp.key || 0, a.steps))}</td>` +
      `<td class="n">${f1(per100(spChests(a), a.steps))}</td><td class="n"><b>${f1(per100(findsOf(a), a.steps))}</b></td></tr>`;
    const head = (first) => `<tr class="tct-dim"><td>${first}</td><td class="n">steps</td><td class="n">time</td><td class="n" title="gifts seen per 100 steps">🎁</td>` +
      `<td class="n" title="keys seen per 100 steps">🔑</td><td class="n" title="chests seen per 100 steps">📦</td><td class="n" title="gifts + keys picked up per 100 steps">finds</td></tr>`;
    const score = (a) => per100(findsOf(a), a.steps) + per100(a.sp.key || 0, a.steps) + 2 * per100(spChests(a), a.steps);
    const bestOf = (obj) => Object.entries(obj).filter(([, a]) => a.steps >= MIN).sort((x, y) => score(y[1]) - score(x[1]))[0];
    const bm = bestOf(maps), bh = bestOf(hours);
    const mapRows = Object.entries(maps).sort((x, y) => y[1].steps - x[1].steps)
      .map(([k, a]) => row(esc(store.stats.maps[k] || k) + (isSnowglobeMap(store.stats.maps[k]) ? ' <span title="Snowglobe map: +50% loot">🌐</span>' : ""), a, bm && bm[0] === k)).join("");
    const hourRows = Object.entries(hours).sort((x, y) => +x[0] - +y[0])
      .map(([h, a]) => row(String(h).padStart(2, "0") + ":00", a, bh && bh[0] === h)).join("");
    const speed = tot.ms ? Math.round(tot.steps / (tot.ms / 60000)) : null;
    const tips = [];
    if (bm && Object.keys(maps).length > 1) tips.push(`Best map so far: <b>${esc(store.stats.maps[bm[0]] || bm[0])}</b> (${f1(per100(findsOf(bm[1]), bm[1].steps))} finds, ${f1(per100(spChests(bm[1]), bm[1].steps))} chests per 100 steps).`);
    if (bh && Object.keys(hours).length > 1) tips.push(`Best hour so far: <b>${String(bh[0]).padStart(2, "0")}:00 TCT</b>.`);
    const chestsSeen = spChests(tot), keysGot = tot.f.key || 0;
    if (chestsSeen && keysGot < chestsSeen) tips.push(`You've seen ${chestsSeen} chest${chestsSeen === 1 ? "" : "s"} but picked up ${keysGot} key${keysGot === 1 ? "" : "s"}: keys are the bottleneck, grab every one.`);
    if (!bm) tips.push(`Walk at least ${MIN} steps on a map (or in an hour) before trusting its numbers.`);
    return btns + `
      <h4>Summary</h4>
      <div class="tct-row"><span>Steps</span><span>${tot.steps.toLocaleString()}${speed ? ` · ${speed}/min walking` : ""}</span></div>
      <div class="tct-row"><span>Walking time</span><span>${fmtDur(tot.ms)}</span></div>
      <div class="tct-row"><span>Seen while walking</span><span>🎁 ${tot.sp.item || 0} · 🔑 ${tot.sp.key || 0} · 📦 ${chestsSeen}</span></div>
      <div class="tct-row"><span>Picked up / opened</span><span>🎁 ${tot.f.item || 0} · 🔑 ${keysGot} · 🔢 ${tot.f.combo || 0} tried · 📦 ${tot.f.chest || 0}</span></div>
      <div class="tct-row"><span>Per 100 steps</span><span>${f1(per100(findsOf(tot), tot.steps))} finds · ${f1(per100(chestsSeen, tot.steps))} chests seen</span></div>
      ${tips.length ? `<h4>Strategy</h4><ul>${tips.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}
      <h4>By map <span class="tct-dim">(per 100 steps)</span></h4>
      <table>${head("map")}${mapRows}</table>
      <h4>By hour, TCT <span class="tct-dim">(per 100 steps)</span></h4>
      <table>${head("hour")}${hourRows}</table>
      <div class="tct-dim" style="margin-top:4px">"Seen" = came into view while walking (what's already there when you enter a map isn't counted). Approximate: presents you miss are put back in your pool and can be counted again when they reappear. 🌐 = Snowglobe map (+50% loot). Walking time ignores breaks over ${STEP_GAP_MS / 1000} s. ⭐ = best with at least ${MIN} steps.</div>
      ${spotsHtml()}
      ${cooldownsHtml()}
      ${sessionsHtml(range)}
      ${fatigueHtml(range)}
      <h4>Export</h4>
      <button class="tct-btn" data-act="csvAgg">Stats CSV (day × map × hour)</button>
      <button class="tct-btn" data-act="csvFat">Fatigue CSV</button>
      <button class="tct-btn" data-act="csvSes">Sessions CSV</button>
      <button class="tct-btn off" data-act="csvLog">Event log CSV (${store.stats.log.length})</button>`;
  }

  function cooldownsHtml() {
    const D = (store.stats.dry || []).slice(-10).reverse();
    const est = cooldownEstimate();
    const ub = usualBatch(), nb = (store.stats.batches || []).length;
    const bl = ub ? `<div>Usual batch: <b>~${ub} finds</b> before the cooldown <span class="tct-dim">(median of last ${Math.min(nb, 15)})</span></div>` : `<div class="tct-dim">Batch size: ${nb}/2 batches recorded.</div>`;
    if (!D.length) return `<h4>Cooldowns</h4>${bl}<div class="tct-dim">Recorded when a find ends a long dry spell (≥ 2× your usual gap): how long it lasted, in minutes and steps.</div>`;
    return `<h4>Cooldowns <span class="tct-dim">(dry spells ended by a find)</span></h4>${bl}
      ${est.ms ? `<div>Loot usually came back after <b>~${fmtDur(est.ms)}</b> / <b>~${est.steps} steps</b> <span class="tct-dim">(median of ${est.n} long spells)</span></div>` : `<div class="tct-dim">${est.n}/3 long spells recorded before an estimate.</div>`}
      <table><tr class="tct-dim"><td>ended</td><td>map</td><td class="n">lasted</td><td class="n">steps</td><td class="n">level</td></tr>` +
      D.map((x) => `<tr><td>${new Date(x.at).toISOString().slice(5, 16).replace("T", " ")}</td><td>${esc(store.stats.maps[x.map] || x.map || "")}</td>` +
        `<td class="n">${fmtDur(x.ms)}${x.brk ? ' <span class="tct-dim" title="Spans a break, not used for the estimate">(break)</span>' : ""}</td><td class="n">${x.steps}</td><td class="n">${x.level >= 2 ? "😴" : "🧭"}</td></tr>`).join("") + `</table>`;
  }
  function spotsHtml() {
    const all = bestSpotsAll();
    const mpBtn = `<div style="margin:4px 0"><button class="tct-btn" data-act="mapPreview">🗺 Map preview (new tab)</button> <span class="tct-dim">walked tiles, obstacles and loot spots for every map you've visited</span></div>`;
    if (!all.length) return `<h4>Loot spots</h4>${mpBtn}<div class="tct-dim">Builds up as you walk: where gifts, keys and combination chests show up, per 100 steps walked there.</div>`;
    return `<h4>Loot spots <span class="tct-dim">(10×10-tile blocks, loot per 100 steps walked there)</span></h4>${mpBtn}
      <table><tr class="tct-dim"><td>map</td><td class="n">around</td><td class="n">loot</td><td class="n">steps</td><td class="n">/100</td></tr>` +
      all.slice(0, 10).map((sp) => `<tr><td>${esc(sp.map)}${isSnowglobeMap(sp.map) ? " 🌐" : ""}</td><td class="n">(${Math.round(sp.x)}, ${Math.round(sp.y)})</td><td class="n">${sp.loot}</td>` +
        `<td class="n">${sp.steps}</td><td class="n"><b>${f1(sp.rate)}</b></td></tr>`).join("") +
      `</table><div class="tct-dim">Loot spawns around you as you walk, so treat this as "where it went well", not a guarantee. Blocks with &lt; 40 steps count as 40.</div>`;
  }
  function bestSpotsAll() {
    const keep = statsRun.visited; statsRun.visited = null;   // list everything, including blocks walked this session
    const out = bestSpots(50).sort((a, b) => b.rate - a.rate);
    statsRun.visited = keep;
    return out;
  }

  // ---- sessions: long vs short, and the effect of the break before ----
  function sessionsHtml(range) {
    const day0 = Date.parse(tctDate() + "T00:00:00Z");
    const all = (store.stats.sessions || []).filter((x) => x.steps > 0 && (range !== "today" || x.end >= day0));
    if (!all.length) return `<h4>Sessions</h4><div class="tct-dim">Recording from now on. A ${SESSION_GAP_MS / 60000}-min break ends a session (changing maps doesn't, if you're back within ${MAPCHANGE_GAP_MS / 60000} min).</div>`;
    const MIN_STEPS = 300, MIN_EARLY = 200;
    const dur = (x) => x.end - x.start;
    const sum = (list, early) => {
      const o = { n: list.length, steps: 0, g: 0, c: 0, f: 0 };
      for (const x of list) { const a = early ? x.e : x; o.steps += a.steps; o.g += a.sp.item || 0; o.c += a.sp.combo || 0; o.f += findsOf(a); }
      return o;
    };
    const cells = (o, min) => o.steps < min
      ? `<td class="n">${o.n}</td><td class="n">${o.steps}</td><td class="n tct-dim" colspan="3">need ${min}+ steps</td>`
      : `<td class="n">${o.n}</td><td class="n">${o.steps}</td><td class="n"><b>${f1(per100(o.g, o.steps))}</b></td><td class="n"><b>${f1(per100(o.c, o.steps))}</b></td><td class="n">${f1(per100(o.f, o.steps))}</td>`;
    const head = (first) => `<tr class="tct-dim"><td>${first}</td><td class="n">#</td><td class="n">steps</td><td class="n" title="gifts seen per 100 steps">🎁</td><td class="n" title="combination chests seen per 100 steps">🔢</td><td class="n">finds</td></tr>`;
    const M = 60000;
    const LEN = [["< 15 min", 0, 15], ["15–45 min", 15, 45], ["45 min–2 h", 45, 120], ["> 2 h", 120, 1e9]];
    const BRK = [["< 30 min", 0, 30], ["30 min–2 h", 30, 120], ["2–6 h", 120, 360], ["> 6 h", 360, 1e9]];
    const lenGroups = LEN.map(([lab, a, b]) => [lab, sum(all.filter((x) => dur(x) >= a * M && dur(x) < b * M))]);
    const brkGroups = BRK.map(([lab, a, b]) => [lab, sum(all.filter((x) => x.brk != null && x.brk >= a * M && x.brk < b * M), true)]);
    // verdicts: first vs last group that has enough steps
    const verdict = (groups, min, what) => {
      const ok = groups.filter(([, o]) => o.steps >= min);
      if (ok.length < 2) return "";
      const [la, A] = ok[0], [lb, B] = ok[ok.length - 1];
      const ch = (x, y) => (x ? Math.round((y / x - 1) * 100) : 0);
      const gA = per100(A.g, A.steps), gB = per100(B.g, B.steps), cA = per100(A.c, A.steps), cB = per100(B.c, B.steps);
      const tag = (d) => (d <= -25 ? `<span style="color:var(--tct-bad)">${d}%</span>` : d >= 25 ? `<span style="color:var(--tct-good)">+${d}%</span>` : `<span class="tct-dim">${d >= 0 ? "+" : ""}${d}%</span>`);
      return `<li>${what} <b>${lb}</b> vs <b>${la}</b>: 🎁 ${f1(gB)} vs ${f1(gA)} (${tag(ch(gA, gB))}), 🔢 ${f1(cB)} vs ${f1(cA)} (${tag(ch(cA, cB))}) per 100 steps.</li>`;
    };
    const v1 = verdict(lenGroups, MIN_STEPS, "Sessions of"), v2 = verdict(brkGroups, MIN_EARLY, "First 200 steps after a break of");
    const hhmm = (t) => new Date(t).toISOString().slice(range === "today" ? 11 : 5, 16).replace("T", " ");
    const fmtBrk = (ms) => (ms == null ? "—" : ms < 3600000 ? Math.round(ms / M) + "m" : (ms / 3600000).toFixed(1) + "h");
    const recent = all.slice(-8).reverse().map((x) => `<tr><td>${hhmm(x.start)}</td><td class="n">${fmtDur(dur(x))}</td><td class="n">${x.steps}</td>` +
      `<td class="n tct-dim">${fmtBrk(x.brk)}</td><td class="n">${f1(per100(x.sp.item || 0, x.steps))}</td><td class="n">${f1(per100(x.sp.combo || 0, x.steps))}</td></tr>`).join("");
    return `<h4>Sessions <span class="tct-dim">(🎁 gifts · 🔢 combination chests, per 100 steps)</span></h4>
      ${v1 || v2 ? `<ul>${v1}${v2}</ul>` : `<div class="tct-dim">Comparisons appear once two groups have enough steps (${MIN_STEPS} per session group, ${MIN_EARLY} per break group).</div>`}
      <div class="tct-dim">Recent sessions:</div>
      <table><tr class="tct-dim"><td>start TCT</td><td class="n">length</td><td class="n">steps</td><td class="n">break</td><td class="n">🎁</td><td class="n">🔢</td></tr>${recent}</table>
      <div class="tct-dim" style="margin-top:4px">By session length (whole session):</div>
      <table>${head("length")}${lenGroups.map(([lab, o]) => `<tr><td>${lab}</td>${cells(o, MIN_STEPS)}</tr>`).join("")}</table>
      <div class="tct-dim" style="margin-top:4px">By break before the session (its first ${EARLY_STEPS} steps):</div>
      <table>${head("break")}${brkGroups.map(([lab, o]) => `<tr><td>${lab}</td>${cells(o, MIN_EARLY)}</tr>`).join("")}</table>`;
  }

  // Early vs late rate for one metric across ordered blocks: first half of the steps vs second half.
  function earlyLate(rows, metric) {
    const total = rows.reduce((s, [, a]) => s + a.steps, 0);
    let acc = 0; const E = { steps: 0, n: 0 }, L = { steps: 0, n: 0 };
    for (const [, a] of rows) {
      const side = acc < total / 2 ? E : L;
      side.steps += a.steps; side.n += metric(a); acc += a.steps;
    }
    return { e: per100(E.n, E.steps), l: per100(L.n, L.steps), eSteps: E.steps, lSteps: L.steps, nE: E.n, nL: L.n };
  }
  function fatigueHtml(range) {
    const MIN_SIDE = 300; // steps needed on each side before giving a verdict
    const sb = Object.entries(statsSum(range, "sb")).sort((x, y) => +x[0] - +y[0]);
    const tb = Object.entries(statsSum(range, "tb")).sort((x, y) => +x[0] - +y[0]);
    if (!sb.length) return `<h4>Does it slow down?</h4><div class="tct-dim">Collecting from now on. Needs a few hundred steps.</div>`;
    const metrics = [
      ["🎁 Gifts seen", (a) => a.sp.item || 0],
      ["🔢 Combination chests", (a) => a.sp.combo || 0],
      ["📦 All chests", spChests],
      ["🔑 Keys seen", (a) => a.sp.key || 0],
      ["✋ Finds", findsOf],
    ];
    const verdicts = (rows, unit) => metrics.map(([label, fn]) => {
      const r = earlyLate(rows, fn);
      if (r.eSteps < MIN_SIDE || r.lSteps < MIN_SIDE) return `<tr><td>${label}</td><td class="n tct-dim" colspan="3">need ${MIN_SIDE}+ steps early and late</td></tr>`;
      if (r.nE + r.nL < 6) return `<tr><td>${label}</td><td class="n">${f1(r.e)}</td><td class="n">${f1(r.l)}</td><td class="n tct-dim">too few to tell</td></tr>`;
      const ch = r.e ? r.l / r.e - 1 : r.l ? 1 : 0;
      const tag = ch <= -0.3 ? `<span style="color:var(--tct-bad)">▼ ${Math.round(ch * 100)}% drops</span>` : ch >= 0.3 ? `<span style="color:var(--tct-good)">▲ +${Math.round(ch * 100)}%</span>`
        : `<span class="tct-dim">≈ steady (${ch >= 0 ? "+" : ""}${Math.round(ch * 100)}%)</span>`;
      return `<tr><td>${label}</td><td class="n">${f1(r.e)}</td><td class="n">${f1(r.l)}</td><td class="n">${tag}</td></tr>`;
    }).join("");
    const blockRows = (rows, lab) => rows.map(([b, a]) => `<tr><td>${lab(+b)}</td><td class="n">${a.steps}</td><td class="n">${f1(per100(a.sp.item || 0, a.steps))}</td>` +
      `<td class="n">${f1(per100(a.sp.combo || 0, a.steps))}</td><td class="n">${f1(per100(spChests(a), a.steps))}</td><td class="n"><b>${f1(per100(findsOf(a), a.steps))}</b></td></tr>`).join("");
    const bh = (first) => `<tr class="tct-dim"><td>${first}</td><td class="n">steps</td><td class="n">🎁</td><td class="n">🔢</td><td class="n">📦</td><td class="n">finds</td></tr>`;
    const vh = `<tr class="tct-dim"><td></td><td class="n">early</td><td class="n">late</td><td class="n">change</td></tr>`;
    // Plain-language conclusion from the steps-today view (the reported daily cap would show up there).
    const g = earlyLate(sb, (a) => a.sp.item || 0), c = earlyLate(sb, (a) => a.sp.combo || 0);
    const enough = g.eSteps >= MIN_SIDE && g.lSteps >= MIN_SIDE;
    let concl = "";
    if (enough && g.nE + g.nL >= 6) {
      const gd = g.e ? g.l / g.e - 1 : 0, cd = c.e ? c.l / c.e - 1 : 0;
      let cut = null; // first block where the gift rate falls under half the early rate
      for (const [b, a] of sb) if (a.steps >= 100 && g.e && per100(a.sp.item || 0, a.steps) < g.e / 2) { cut = +b * SB_SIZE; break; }
      concl = gd <= -0.3 || cd <= -0.3
        ? `Spawns <b>do drop</b> the more you walk in a day${cut ? `, from about <b>${cut} steps</b>` : ""}. Shorter sessions spread over the day/event should pay better.`
        : `No clear drop yet: gifts ${gd >= 0 ? "+" : ""}${Math.round(gd * 100)}%, combination chests ${cd >= 0 ? "+" : ""}${Math.round(cd * 100)}% late vs early. Keep walking.`;
    }
    return `<h4>Does it slow down? <span class="tct-dim">(per 100 steps)</span></h4>
      ${concl ? `<div style="margin:2px 0 4px">${concl}</div>` : ""}
      <div class="tct-dim">By steps walked today (first half of your steps vs second half):</div>
      <table>${vh}${verdicts(sb)}</table>
      <table style="margin-top:4px">${bh("steps today")}${blockRows(sb, (b) => `${b * SB_SIZE}–${(b + 1) * SB_SIZE - 1}`)}</table>
      <div class="tct-dim" style="margin-top:6px">By minutes into a session (a ${SESSION_GAP_MS / 60000}-min break starts a new one):</div>
      <table>${vh}${verdicts(tb)}</table>
      <table style="margin-top:4px">${bh("session")}${blockRows(tb, (b) => `${b * TB_MIN}–${(b + 1) * TB_MIN} min`)}</table>
      <div class="tct-dim">Different maps are mixed in here; compare on one map for the cleanest answer.</div>`;
  }

  function renderNearby() { return dailyHtml() + sweepHtml() + renderNearbyList(); }
  function renderNearbyList() {
    const list = nearbyList();
    const P = state.pos;
    const shownNpcs = state.npcs.filter((q) => showNpc(q.role));
    const npcRows = shownNpcs.map((n) => {
      const dd = distTo(n.x, n.y);
      return `<tr><td style="color:${inkOf(n.cls)}">${ICON[n.cls]} ${esc(n.name)}</td><td class="n">(${n.x}, ${n.y})</td>` +
        `<td class="n">${dd == null ? "" : dd + " " + arrowTo(n.x, n.y)}</td></tr>`;
    }).join("");
    if (!list.length && !npcRows) return `<div class="tct-dim">Nothing in view. Keep walking. Highlights show up on the map as soon as something spawns.</div>`;
    const chests = list.filter((i) => i.kind === "chest").length;
    return `<div class="tct-dim">${chests} chest${chests === 1 ? "" : "s"} · ${list.length - chests} other${shownNpcs.length ? ` · ${shownNpcs.length} NPC` : ""}</div>
      <table>${list.map((i) => `<tr><td style="color:${inkOf(i.cls)}">${ICON[i.cls] || "🎁"} ${esc(i.name)}${lockIcon(i)}</td><td class="n">(${i.x}, ${i.y})</td>` +
      `<td class="n">${i.dist == null ? "" : `<b>${i.dist}</b> ${i.arrow}`}</td></tr>`).join("")}${npcRows}</table>
      ${P ? `<div class="tct-dim">You: (${P.x}, ${P.y}). Arrows point from you; numbers are steps.</div>` : `<div class="tct-dim">Coordinates are map tiles. Look for the glowing rings.</div>`}`;
  }

  function renderLoot(d) {
    const all = store.ui.lootView === "all";
    const src = all ? Object.fromEntries(Object.entries(store.loot).map(([k, v]) => [k, v.n])) : d.loot;
    const rows = Object.entries(src).map(([k, n]) => {
      const meta = store.loot[k] || { name: k };
      const up = unitPrice(meta.id), unit = up ? up.p : null;
      return { id: meta.id, name: meta.name, n, unit, src: up && up.src, total: unit ? unit * n : 0 };
    }).sort((a, b) => b.total - a.total || b.n - a.n);
    const sum = rows.reduce((s, r) => s + r.total, 0);
    const itemRows = rows.filter((r) => r.id);
    const itemCount = itemRows.reduce((s, r) => s + r.n, 0);
    const priced = rows.some((r) => r.unit);
    const nMkt = rows.filter((r) => r.src === "market").length, nApi = rows.filter((r) => r.src === "api").length;
    const age = store.itemDbAt ? Math.round((Date.now() - store.itemDbAt) / 3600000) : null;
    // Whole-event loot items with no market price yet (or an old one): links to their Item Market page.
    const M = mktPrices();
    const todo = Object.values(store.loot).filter((t) => t.id && /^\d+$/.test(String(t.id)))
      .map((t) => ({ id: String(t.id), name: t.name, n: t.n, m: M[t.id] }))
      .filter((t) => !t.m || Date.now() - t.m.at > MKT_OLD_MS)
      .sort((a, b) => (a.m ? 1 : 0) - (b.m ? 1 : 0) || b.n - a.n);
    const todoHtml = todo.length
      ? `<h4>Still to look up on the Item Market <span class="tct-dim">(${todo.length})</span></h4>
        <div class="tct-dim">Open each one; the helper reads the item's value from the page and saves it.</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">${todo.map((t) => `<a class="tct-btn" style="text-decoration:none" target="_blank" rel="noopener" href="${mktUrl(t.id, t.name)}">${esc(t.name)}${t.m ? ' <span class="tct-dim">(old)</span>' : ""} ↗</a>`).join("")}</div>`
      : (Object.keys(M).length ? `<div class="tct-dim" style="margin-top:6px">All your loot items have an Item Market price from the last 2 days.</div>` : "");
    const img = (id) => (/^\d+$/.test(String(id)) ? `<img src="/images/items/${id}/small.png" alt="" loading="lazy" onerror="this.style.display='none'">` : "");
    return `
      <div><button class="tct-btn ${all ? "off" : ""}" data-act="lootToday">Today</button><button class="tct-btn ${all ? "" : "off"}" data-act="lootAll">Whole event</button>
      <button class="tct-btn" data-act="prices">Load prices</button></div>
      ${priced ? `<h4>Estimated value: ${fmtMoney(sum)}</h4>
        <div class="tct-dim">${itemCount} items${itemCount ? ` · avg ${fmtMoney(sum / itemCount)} each` : ""} · prices: ${nMkt} from the Item Market (🏷)${nApi ? `, ${nApi} from the API (${age === 0 ? "<1" : age} h ago)` : ""}. Bucks, coupons and ornaments aren't valued.</div>`
        : `<div class="tct-dim">No prices yet: open your loot items on the Item Market (links below), or add an API key in Settings and press Load prices.</div>`}
      ${todoHtml}
      ${rows.length ? `<table>${rows.map((r) => `<tr><td>${img(r.id)}</td><td>${esc(r.name)}</td><td class="n">×${r.n}</td>` +
        `<td class="n tct-dim">${r.unit ? (r.src === "market" ? "🏷 " : "") + fmtMoney(r.unit) : ""}</td><td class="n">${r.unit ? fmtMoney(r.total) : ""}</td></tr>`).join("")}</table>`
        : `<div class="tct-dim" style="margin-top:6px">No loot recorded ${all ? "yet" : "today"}.</div>`}`;
  }

  function renderSettings() {
    const s = store.settings;
    const chk = (name, on) => `<input type="checkbox" name="${name}" ${on ? "checked" : ""}>`;
    return `
      <h4>Found-items banner</h4>
      <div class="tct-opt"><label>${chk("banner", s.banner)} Show what's on the map above it (chests, keys, gifts, NPCs)</label></div>
      <div class="tct-opt">Where <select name="bannerPos"><option value="map" ${s.bannerPos !== "top" ? "selected" : ""}>above the map</option>` +
      `<option value="top" ${s.bannerPos === "top" ? "selected" : ""}>pinned to top of screen</option></select>
        max <input type="number" name="bannerMax" min="1" max="30" value="${Number(s.bannerMax) || 8}"></div>
      <h4>Map highlights</h4>
      <div class="tct-opt"><label>${chk("highlight", s.highlight)} Glowing rings</label></div>
      <div class="tct-opt"><label>${chk("labels", s.labels)} Name labels over items</label></div>
      <div class="tct-opt"><label>${chk("keyedOnly", s.keyedOnly)} Show gold/silver/bronze chests only when I hold the matching key (hidden everywhere otherwise)</label></div>
      <h4>Route</h4>
      <div class="tct-opt"><label>${chk("route", s.route)} Best route + mini-map in the banner (gifts, keys, combination chests, chests I have keys for)</label></div>
      <div class="tct-opt"><label>${chk("routeOverlay", s.routeOverlay)} Draw the route on the map when it can be lined up</label></div>
      <div class="tct-dim">Walls are learned as you walk: a step that doesn't move you marks that tile as blocked.</div>
      <button class="tct-btn off" data-act="forgetWalls">Forget walls learned on this map</button>
      <h4>Event</h4>
      <div class="tct-opt">My event start time (TCT) <input type="text" name="eventStart" value="${esc(s.eventStart)}" style="width:60px"> <span class="tct-dim">CT closes Dec 31 at this time</span></div>
      ${HL_TYPES.map((t) => `<div class="tct-opt"><label>${chk("hl:" + t.k, s.hl[t.k])} ${esc(t.label)}</label>` +
        `<input type="color" name="color:${t.k}" value="${esc(colorOf(t.k))}"></div>`).join("")}
      <button class="tct-btn off" data-act="resetColors">Reset colours</button>
      <div class="tct-opt"><label>${chk("vignette", s.clearVignette)} Remove the dark edge shading on the map</label></div>
      <h4>Panel</h4>
      <div class="tct-opt">Theme <select name="theme">${[["auto", "Follow Torn (dark/light mode)"], ["dark", "Dark"], ["light", "Light"]].map(([v, l]) => `<option value="${v}" ${(s.theme || "auto") === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="tct-dim">Drag the red header to move the panel; click it to fold. Header buttons: – minimize, □ maximize (Esc restores),
        ⇥ drawer on the right edge of the screen, ⌂ back to the corner. Use the rail on the right to jump between tabs and their parts.</div>
      <button class="tct-btn off" data-act="dock">Dock to bottom-right corner</button>
      <button class="tct-btn off" data-act="sideMode">Drawer on the right edge</button>
      <button class="tct-btn off" data-act="resetSize">Reset size</button>
      <div class="tct-dim">Drag any edge or corner to resize (double-click an edge to reset).</div>
      <h4>Beep</h4>
      <div class="tct-opt"><label>${chk("chirp", s.chirp)} Beep when something spawns (max once a minute)</label></div>
      <div class="tct-opt">for <select name="chirpFor"><option value="chests" ${s.chirpFor !== "any" ? "selected" : ""}>chests &amp; keys</option>` +
      `<option value="any" ${s.chirpFor === "any" ? "selected" : ""}>anything</option></select><button class="tct-btn off" data-act="testBeep">Test</button></div>
      <h4>Minigame helpers</h4>
      ${GAMES.filter((g) => g.assist).map((g) => `<div class="tct-opt"><label>${chk("game:" + g.key, assistOn(g.key))} <b>${esc(g.name)}</b>: ${esc(g.assist)}</label></div>`).join("")}
      <div class="tct-opt"><label>${chk("comboSolver", s.comboSolver)} <b>Combination chests</b>: solver above the map (opens when you stand on one, or via 🔢)</label></div>
      <div class="tct-opt"><label>${chk("comboPreset", s.comboPreset !== false)} &nbsp;…and turn the dials to the suggested code once (start and after each try). You can still turn them; it never presses UNLOCK.</label></div>
      <div class="tct-opt"><label>${chk("wreathGuard", s.wreathGuard)} <b>Christmas Wreath</b>: count ornaments (x / ${WREATH_TOTAL}) and block misclicks on the background until all ${WREATH_TOTAL} are found (Alt-click goes through)</label></div>
      <div class="tct-dim">Picture assists (Wreath, Snowball, Santa Claws) take effect immediately. The others start with the next game.</div>
      <h4>Torn API key (optional, for loot prices + gift names)</h4>
      <input type="password" name="apiKey" value="${esc(s.apiKey)}" placeholder="16 characters, Public access is enough" autocomplete="off">
      <div class="tct-dim">Only sent to api.torn.com, and only when you press Load prices. Stored in this browser only.</div>
      <h4>Extra words for Hangman / Word Fixer</h4>
      <textarea name="words" placeholder="one per line, e.g. snow globe">${esc(store.customWords)}</textarea>
      <h4>Data</h4>
      <button class="tct-btn" data-act="export">Export JSON</button>
      <button class="tct-btn off" data-act="exportDbg">Export debug log</button>
      <button class="tct-btn red" data-act="resetToday">Reset today</button>
      <button class="tct-btn red" data-act="resetAll">Reset all</button>
      <div class="tct-dim" style="margin-top:6px">v${esc(SHOWN_VERSION)}. Never moves, opens chests or presses UNLOCK for you.</div>`;
  }

  if (PREVIEW) {
    const go = () => { try { mountPreviewPage(); } catch (e) { console.warn("[CT Helper] preview", e); } };
    if (document.documentElement) go(); else document.addEventListener("readystatechange", go, { once: true });
  } else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", buildUI);
  else buildUI();
})();
