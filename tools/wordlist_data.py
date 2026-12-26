"""Curated Absolverdle word list — single source of truth for the workbook and Activity export.

Every entry is a single alphabetic word of 5 or 6 letters that comes from Absolver
(game files, wiki, official material or the community). Each entry carries a short description (used by hints), a source-grounded evidence note, and source keys defined in SOURCES.

Workflow:
    edit this file (or the generated workbook's Status column)
    -> python tools/build_workbook.py      (regenerates the Excel workbook)
    -> python tools/export_wordlists.py    (reads the workbook, writes wordlists/wordlists.json)
"""

from __future__ import annotations

ACCESS_DATE = "2026-12-26"

SOURCES = {
    "LOC": {
        "title": "Absolver game files - English localization (ThePlaines.locres)",
        "url": "Local extracted copy: research/locres_en_strings.txt",
        "type": "Game files",
        "notes": "2,996 localized strings extracted from ThePlaines.locres with tools/extract_locres.py; covers item descriptions, move names, prompts, dialogue and UI labels.",
    },
    "MOVES": {
        "title": "Absolver game files - move list (absolver-redux-3.1-moves.json)",
        "url": r"C:\Users\user\absolver-redux-damage-curve\absolver-redux-3.1-moves.json",
        "type": "Game files / modding data",
        "notes": "253 named attacks from the game's move data. Used to confirm move names that are absent from, or only partially represented in, the localization strings.",
    },
    "LORE": {
        "title": "Fextralife Absolver Wiki - Lore",
        "url": "https://absolver.wiki.fextralife.com/Lore",
        "type": "Wiki",
        "notes": "World history, factions, The Tear, The Uring, The Orate, Newforest, Guides, Absolvers.",
    },
    "BOSSES": {
        "title": "Fextralife Absolver Wiki - Bosses",
        "url": "https://absolver.wiki.fextralife.com/Bosses",
        "type": "Wiki",
        "notes": "Marked Ones and Major Bosses.",
    },
    "LOCS": {
        "title": "Fextralife Absolver Wiki - Locations",
        "url": "https://absolver.wiki.fextralife.com/Locations",
        "type": "Wiki",
        "notes": "Main regions and landmarks.",
    },
    "WEAPONS": {
        "title": "Fextralife Absolver Wiki - Weapons",
        "url": "https://absolver.wiki.fextralife.com/Weapons",
        "type": "Wiki",
        "notes": "Wargloves and swords.",
    },
    "ATTACKS": {
        "title": "Fextralife Absolver Wiki - Attacks",
        "url": "https://absolver.wiki.fextralife.com/Attacks",
        "type": "Wiki",
        "notes": "Combat mechanics, defensive actions, move properties.",
    },
    "NPCS": {
        "title": "Fextralife Absolver Wiki - NPCs",
        "url": "https://absolver.wiki.fextralife.com/NPCs",
        "type": "Wiki",
        "notes": "Notable NPCs and mentors.",
    },
    "OFFICIAL": {
        "title": "Absolver official website",
        "url": "https://absolvergame.com",
        "type": "Official",
        "notes": "Official game overview: Combat Deck, Combat Style, stances, PvP/PvE, Schools.",
    },
    "STEAM": {
        "title": "Absolver on Steam (Sloclap / Devolver Digital)",
        "url": "https://store.steampowered.com/app/473690/Absolver/",
        "type": "Official store page",
        "notes": "Official description: Prospect, Guides, Adal Empire, Absolvers, Downfall expansion (Adalian Mines, Faejin style), Schools, arenas, 3v3.",
    },
    "SLOCLAP": {
        "title": "Sloclap - Absolver game page",
        "url": "https://sloclap.com/sloclap-games/absolver",
        "type": "Official",
        "notes": "Developer page, tagline \"Make Your Move\".",
    },
    "COMMUNITY": {
        "title": "Community nickname (provided by project owner)",
        "url": "-",
        "type": "Community",
        "notes": "\"BOLV\" is short for \"bolver\", a community name for Absolver. Used for the app icon and for the community entry in the 6-letter list.",
    },
}

CATEGORIES = [
    "Boss / Marked One",
    "NPC / Character",
    "Faction / People",
    "Location / Region",
    "Combat Move",
    "Combat Style / Mechanic",
    "Mask / Cosmetic",
    "Weapon / Gear",
    "Lore / World",
    "Creature / Flora",
    "Culture / Emote",
    "Community / Culture",
]


def W(word, category, description, evidence, sources):
    return {
        "word": word.lower(),
        "category": category,
        "description": description,
        "evidence": evidence,
        "sources": list(sources),
    }


# ---------------------------------------------------------------------------
# 5-LETTER WORDS
# ---------------------------------------------------------------------------
WORDS_5 = [
    W("adeal", "Lore / World", "Old laborers who wore a grease-wiped apron worked in this vanished place.", "\"Simple functional garnment for the workers of old Adeal, with an apron on the side to wipe off the grease.\" (item description)", ["LOC"]),
    W("altar", "Lore / World", "Some Etherans helped create Absolver Masks and these sacred structures; you activate one while exploring.", "\"some Etherans helped them to create Absolver Masks and Altars.\" / \"Activate the Altar\" (game prompt)", ["LOC"]),
    W("ankle", "Combat Move", "A low Stamp attack shares its name with the joint that a bound wrap holds tight.", "\"Ankle Stamp\" (move name); \"Holds the ankle tight.\" (item description)", ["LOC", "MOVES"]),
    W("anlek", "NPC / Character", "The Book of ____ is guarded by Absolvers, and its law shapes the city.", "\"I see you're now an Absolver... Guardian of the Book of Anlek.\" (dialogue); \"Anlek's law\"", ["LOC", "LORE"]),
    W("arena", "Location / Region", "Numbered PvP battle spaces (1, 2, 3...) named in the interface.", "\"Arena 1\", \"Arena 2\", \"Arena 3\" (UI labels); Steam describes arenas among the game's PvP features", ["LOC", "STEAM"]),
    W("arman", "Location / Region", "This province's easily gathered dark silk made light but strong cloth.", "\"A rarity in some parts of the world, the dark silk was easily found and collected in the Arman Province. Light but strong...\" (item description)", ["LOC"]),
    W("arnak", "Location / Region", "Port city and home of the Empire's fleet, drowned by a giant wave.", "\"Arnak, by the sea, was drowned by a wave like we had never seen.\" / \"The Imperial troops stationned in Arnak, home of the Empire's fleet...\"", ["LOC"]),
    W("armor", "Weapon / Gear", "Cargal and Calner versions exist, and the Knights of Uring preferred sturdy leather of this kind to heavier mail.", "\"Cargal Armor\"; \"Knights of Uring preferred this sturdy leather armor to heavier coats of mail\"", ["LOC"]),
    W("ashes", "Lore / World", "A goddess of this and Stone stands beside a god in one of the game's myths.", "\"...with the godesses of Ashes and Stone by his side.\" (item description)", ["LOC"]),
    W("ataki", "NPC / Character", "NPC whose entire self-introduction is simply a greeting and this name.", "\"Hello, I'm Ataki.\" (dialogue)", ["LOC"]),
    W("bands", "Weapon / Gear", "Copper ones protect an Absolver tunic's arms, and the Uring Guard wear that same tunic.", "\"...with copper bands strong enough to deflect a blade. The Uring Guard wear it to this day.\" (item description)", ["LOC"]),
    W("baron", "Faction / People", "Rank of the Fang Li nobility and of courtiers in Kahina's court.", "\"Fang Li Baron Boots\"; \"...a rare garnment reserved to the Barons of the Kahina's court.\"", ["LOC"]),
    W("beast", "Creature / Flora", "Horned ____ Mask shares its name with the great creatures said to roam the icy Motherland plains.", "\"Horned Beast Mask\"; \"Legends speak of large beasts with huge horns which used to roam in the icy plains of the Motherland...\"", ["LOC"]),
    W("blade", "Weapon / Gear", "Uring Guard tunics have copper bands strong enough to deflect this sharp weapon.", "\"...copper bands strong enough to deflect a blade. The Uring Guard wear it to this day.\"", ["LOC"]),
    W("blink", "Combat Move", "A Punch move shares its name with the light timing flash shown on your character.", "\"Blink Punch\" (move name); \"The timing is feedbacked by a light blink on your character.\"", ["LOC", "MOVES"]),
    W("block", "Combat Style / Mechanic", "Defensive action that completely stops an attack and stuns the attacker.", "\"Blocks completely the attack and stuns your opponent.\" / \"Blocks completely the incoming attack.\"", ["LOC", "ATTACKS"]),
    W("boots", "Weapon / Gear", "Cavalry, Ceremonial and Essence Prospector versions of this footwear exist.", "\"Cavalry Boots\", \"Ceremonial Boots\", \"Essence Prospector Boots\" (item names)", ["LOC"]),
    W("braid", "Mask / Cosmetic", "Hairstyle options include a Braided look and a Long one of these.", "\"Braided\"; \"Long Braid\" (character customization labels)", ["LOC"]),
    W("cairn", "Lore / World", "Stone pile with an open fold inside; the Guide built them around the city, and opening one can yield a weapon.", "\"I have built cairns around the city - piles of stone with an open fold inside them.\" / \"Weapons you find in cairns, folds, or through contests will break also...\" / \": Open Cairn\"", ["LOC"]),
    W("chagi", "Combat Move", "Dwit ____ is a kick with a Korean-style name in the move list.", "\"Dwit Chagi\" (move name)", ["LOC", "MOVES"]),
    W("chest", "Combat Move", "A Stab move targets this body part, which some Tearan fashion leaves bare.", "\"Chest Stab\" (move name); \"As often in Tearan fashion, the chest is left bare...\"", ["LOC", "MOVES"]),
    W("chief", "Faction / People", "Tearan war leaders hold this title, and a Forest Caller Belt is named with it.", "\"Even Tearan war chiefs wouldn't dare to steal Essence from the Adal mines now...\" / \"Forest Caller Chief Belt\"", ["LOC"]),
    W("cloak", "Weapon / Gear", "Distinctive garment given only to Absolvers, embroidered in Oratian, Ripan and other regional patterns.", "\"A cloak given only to Absolvers, with a distinct shape now recognized everywhere.\" (multiple regional item variants)", ["LOC"]),
    W("coins", "Lore / World", "Rift ones were improved into Rift Disks by Adalian channelists in the Imperial Library.", "\"Improved versions of the Rift Coins, Rift Disks were developed by the Adalian channelists in the research chambers of the Imperial Library.\"", ["LOC"]),
    W("cotta", "Mask / Cosmetic", "Terra ____ Mask shares its name with a baked-clay material.", "\"Terra Cotta Mask\" (item name)", ["LOC"]),
    W("crane", "Combat Move", "Drunk ____ is an unarmed move in the move list.", "\"Drunk Crane\" (move name)", ["LOC", "MOVES"]),
    W("cross", "Combat Move", "Punch and Fast Punch moves both use this word, as does a Punch move that is simply this word.", "\"Cross Punch\", \"Fast Cross\" (move names)", ["LOC", "MOVES"]),
    W("dance", "Culture / Emote", "Happy and Mia versions are emotes; a Forest gear set is named for performers of this.", "\"Happy Dance\", \"Mia Dance\" (emote names)", ["LOC"]),
    W("decks", "Combat Style / Mechanic", "Your Combat ones hold the attacks you equip, and you edit them during Meditation.", "\"Meditation allows you to spend attribute points, edit your Combat Decks, change your Combat Style...\" / \"Combat Decks\"", ["LOC", "OFFICIAL"]),
    W("devil", "Mask / Cosmetic", "This Mask's fangs come from Oratian northern mythology.", "\"Devil Mask\"; \"The Prospect who created this mask was undoubtedly Oratian: the fangs of this devil are typical of their northern mythology.\"", ["LOC"]),
    W("dodge", "Combat Style / Mechanic", "Defensive movement; side versions work well against thrust and vertical attacks.", "\"Side dodges work well on thrust and vertical attacks.\" (loading tip)", ["LOC", "ATTACKS"]),
    W("donze", "Location / Region", "Barren valley where a lone warrior once wore a mask, before her namesake became legend.", "\"A lone warrior used to wear this ages ago in the barren landscapes of the Donze valley, long before her namesake became legend.\"", ["LOC"]),
    W("drops", "Mask / Cosmetic", "Live ____ Mask is a cosmetic mask name listed in the localization strings.", "\"Live Drops Mask\" (item name)", ["LOC"]),
    W("drunk", "Combat Move", "Crane and Stomp moves are both prefixed with this word in the move list.", "\"Drunk Crane\", \"Drunk Stomp\" (move names)", ["LOC", "MOVES"]),
    W("dummy", "Weapon / Gear", "War-Gloves are prefixed with this word, suggesting a training partner.", "\"Dummy War-Gloves\" (item name)", ["LOC"]),
    W("elbow", "Combat Move", "Crouching, Plexus and Upper moves are among the attacks named after this joint.", "\"Crouching Elbow\", \"Plexus Elbow\", \"Upper Elbow\" (move names)", ["LOC", "MOVES"]),
    W("feint", "Combat Style / Mechanic", "You interrupt your own attack to trick an opponent, then strike right after to punish them.", "\"You can interrupt your attack to feint your opponent\" / \"Attack just after your feint to punish your opponent\"", ["LOC", "ATTACKS"]),
    W("finak", "Creature / Flora", "Rare bird whose cut feathers decorate warm wool boots fit for a rich Uringal.", "\"These boots are filled with warm wool, and decorated with cut feathers of the rare Finak bird. Must have belonged to a rich Uringal.\"", ["LOC"]),
    W("flute", "Combat Move", "Spinning ____ Swing is a weapon move.", "\"Spinning Flute Swing\" (move name)", ["LOC", "MOVES"]),
    W("front", "Combat Move", "Sweep is a move with this word, and stances facing the opponent share it.", "\"Front Sweep\" (move name); \"Front Stances\" (combat UI)", ["LOC", "MOVES"]),
    W("gleam", "Lore / World", "In the Downfall story, Arcell spreads this corrupting light, and it is hard to remove after returning from the Fold.", "\"Arcell is spreading Gleam\"; \"After coming back from the Fold, sometimes Gleam is hard to remove.\"", ["LOC", "STEAM"]),
    W("glass", "Lore / World", "Kalos craftsmen mixed Essence with this material, and a Foggy Mask shares its name.", "\"Adalian craftsmen had mastered the Kalos method, mixing Essence and Glass...\" / \"Foggy Glass Mask\"", ["LOC"]),
    W("gokai", "Combat Move", "Slash is a sword move with this two-syllable name.", "\"Gokai Slash\" (move name)", ["LOC", "MOVES"]),
    W("guard", "Faction / People", "Uring ones wear copper-banded tunics, while Shabu ones serve the Orate empress with hawks on their shoulders.", "\"Uring Guard\"; \"The Shabu Guards often have their hawks resting on their shoulders...\"", ["LOC"]),
    W("guide", "Faction / People", "After the Downfall these masked figures grew in influence, and six of them sang the incantation that brought the Empire down.", "\"After the Downfall, the Guides quickly grew in influence.\" / \"It is here that six Guides sang the incantation that brought the Empire down.\"", ["LOC", "LORE"]),
    W("horse", "Combat Move", "Kick move named after an animal.", "\"Horse Kick\" (move name)", ["LOC", "MOVES"]),
    W("iktar", "NPC / Character", "Etheran from the Fold who warns Absolvers that his sibling Arcell is spreading Gleam.", "\"From the Fold, an Etheran called Iktar contacts Absolvers: his sibling Arcell is spreading Gleam...\"", ["LOC"]),
    W("kahlt", "Combat Style / Mechanic", "Method combat style with the Absorb ability, improving Strength and Vitality.", "\"Combat style: Kahlt Method  Special ability: Absorb\"; \"The Kahlt Method emerged in the barren mountains of the Tear after the Downfall. Improves mainly Strength and Vitality.\"", ["LOC", "OFFICIAL"]),
    W("kalos", "Lore / World", "Method that mixed Essence and Glass; a Mask also bears this name.", "\"Adalian craftsmen had mastered the Kalos method, mixing Essence and Glass...\" / \"Kalos Mask\"", ["LOC"]),
    W("kizza", "Mask / Cosmetic", "Infamous Ripan assassin who vanished and may have become a high-ranking Absolver; her golden-beaded mask is a cosmetic.", "\"This mask belonged to Kizza, an infamous Ripan assassin who disappeared and is rumored to have become a high-ranking Absolver.\"", ["LOC"]),
    W("knife", "Combat Move", "Hand Strike is a basic attack whose name begins with this implement.", "\"Knife Hand Strike\" (move name)", ["LOC", "MOVES"]),
    W("knock", "Combat Move", "Temple and Rush Shoulder Light moves both end with this word.", "\"Temple Knock\", \"Rush Shoulder Knock Light\" (move names)", ["LOC", "MOVES"]),
    W("limbo", "Combat Move", "Thrust is a weapon move prefixed with this bend-under word.", "\"Limbo Thrust\" (move name)", ["LOC", "MOVES"]),
    W("linen", "Weapon / Gear", "Desert Duster and strong split-knee trousers are described as being made of this fabric.", "\"Desert Linen Duster\"; \"Strong linen trousers, split at the knees.\"", ["LOC"]),
    W("liver", "Combat Move", "Knee strike aimed at an organ, according to its move name.", "\"Liver Knee\" (move name)", ["LOC", "MOVES"]),
    W("logal", "Lore / World", "The 27th holder of this title unified the southern provinces to create the Adal Empire.", "\"Long before the 27th Logal unified the southern provinces to create the Adal Empire...\"", ["LOC"]),
    W("marek", "Lore / World", "Tearan legend of a gigantic hand hugging (or suffocating) the face; Hand of ____ is a mask.", "\"Probably inspired by the Tearan legend of Marek, a gigantic hand hugging the face of the bearer. Or is it suffocating it ?\"", ["LOC"]),
    W("mesca", "Boss / Marked One", "Jinn is the full name of this Marked One you must find and defeat.", "\"Find and defeat Jinn Mesca\" (objective)", ["LOC", "BOSSES"]),
    W("miner", "Faction / People", "Essence workers in the Adalian mines used Nekro to stay awake, and a pair of shoes is named for them.", "\"Before the Downfall, the Nekro drug was initially used by Essence miners to stay awake during their long shifts.\" / \"Essence Miner Shoes\"", ["LOC"]),
    W("mines", "Location / Region", "The Adalian ones were abandoned after the Downfall; Lost Prospects are drawn there by Essence.", "\"The mines of Adal were abandonned for decades after the Downfall of the Adal Empire\" / \"Lost Prospects often find their way to the mines, attracted by the Essence.\"", ["LOC", "LORE"]),
    W("nekro", "Lore / World", "Drug first used by Essence workers to stay awake, later peddled in the streets of Raslan.", "\"Before the Downfall, the Nekro drug was initially used by Essence miners to stay awake during their long shifts. It was soon peddled in the streets of Raslan...\"", ["LOC"]),
    W("noble", "Faction / People", "Fang Li Cape, Gloves and Pants are a gear family with this aristocratic adjective.", "\"Fang Li Noble Cape\", \"Fang Li Noble Gloves\", \"Fang Li Noble Pants\"", ["LOC"]),
    W("nomad", "Faction / People", "Dust capes are worn by these desert travelers; Karshi ones wore thick leather jackets.", "\"Dust capes used by nomads traversing the Ripan deserts.\" / \"Karshi Nomads often wore thick leather jackets...\"", ["LOC"]),
    W("oaken", "Weapon / Gear", "Shoulder Armor with a wooden-sounding adjective is a gear item.", "\"Oaken Shoulder Armor\" (item name)", ["LOC"]),
    W("orate", "Faction / People", "This empress's court is served by Shabu Guards, and divination pendulums were monitored by Readers of the same name.", "\"Shabu Guard of the Orate empress\"; \"The Orate divination pendulums were monitored by a chosen few.\"", ["LOC", "LORE"]),
    W("pants", "Weapon / Gear", "Fang Li Baron and Forest Caller versions of this legwear carry intricate patterns.", "\"Fang Li Baron Pants\"; \"Forest Callers mostly wear these pants during Gatherings...\"", ["LOC"]),
    W("parry", "Combat Style / Mechanic", "Timed defense; Shove and Pommel Bash are among the moves named after it.", "\"Parry Shove\", \"Parry Pommel Bash\" (move names); combat tips describe parrying attacks", ["LOC", "ATTACKS"]),
    W("pikes", "Weapon / Gear", "Hard Tearan steel with these points on all sides makes a pair of War Gloves.", "\"Hard Tearan steel. Pikes on all sides. You don't want to get hit by these War Gloves.\"", ["LOC"]),
    W("point", "Combat Move", "Needle is the first word of this thrusting move.", "\"Needle Point\" (move name)", ["LOC", "MOVES"]),
    W("pouch", "Weapon / Gear", "Essence Prospector Belt and Tear Trapper belts hold leather ones of these.", "\"Essence Prospector Pouch Belt\"; \"Leather pouches containing potent powders and strange ointments. A real Tearan shaman never goes without.\"", ["LOC"]),
    W("power", "Combat Style / Mechanic", "Tension Shards let you use these abilities, listed under a menu named for them.", "\"Tension shards allow you to use powers\" / \"Powers\" (menu label)", ["LOC", "OFFICIAL"]),
    W("punch", "Combat Move", "Blink, Cross and Rabbit moves all end with this word.", "\"Blink Punch\", \"Cross Punch\", \"Rabbit Punch\" (move names)", ["LOC", "MOVES"]),
    W("ripan", "Faction / People", "Clan people of Ripa whose fabrics, tribes and warriors appear throughout gear descriptions.", "\"Crossing pieces of fabric, referencing two crossed hands on the chest, the traditional salute between Ripan clanspeople.\"; \"Ripan tribes\"; \"Ripan Warrior\"", ["LOC"]),
    W("river", "Weapon / Gear", "Gladius is a sword whose name starts with this flowing-water word.", "\"River Gladius\" (sword listed on the Fextralife Weapons page and in localization strings)", ["LOC", "WEAPONS"]),
    W("scarf", "Weapon / Gear", "Guide Witness and aristocratic Oratian court versions of this neckwear are gear items.", "\"Guide Witness Scarf\"; \"A scarf worn at the Oratian Imperial court, by aristocrats wanting to catch the eye of the Empress.\"", ["LOC"]),
    W("scout", "Faction / People", "Elite ones have a Belt, Gloves and Plates used in Ripan ceremony gear.", "\"Elite Scout Belt\", \"Elite Scout Gloves\", \"Elite Scout Plates\"", ["LOC"]),
    W("seven", "Combat Move", "Star Thrust is a move whose name starts with this number.", "\"Seven Star Thrust\" (move name)", ["LOC", "MOVES"]),
    W("shabu", "Faction / People", "These Guards serve the Orate empress and often carry hawks on their shoulders.", "\"The Shabu Guards often have their hawks resting on their shoulders, ready to fly off at the first whisper.\"", ["LOC"]),
    W("shapu", "Combat Move", "Furiko is a sword move with this first word.", "\"Shapu Furiko\" (move name)", ["LOC", "MOVES"]),
    W("shard", "Combat Style / Mechanic", "Flow and Tension ones are used to channel powers.", "\"Flow Shards\"; \"Tension shards allow you to use powers\"", ["LOC"]),
    W("shirt", "Weapon / Gear", "Adalian Carpenter and Forest Caller versions of this top are gear items.", "\"Adalian Carpenter Shirt\"; \"A long-sleeved shirt made of flexible fabric...\"", ["LOC"]),
    W("shoes", "Weapon / Gear", "Essence Miner and Fang Li Noble versions of this footwear exist.", "\"Essence Miner Shoes\", \"Fang Li Noble Shoes\" (item names)", ["LOC"]),
    W("shove", "Combat Move", "Parry is the first word of this move name.", "\"Parry Shove\" (move name)", ["LOC", "MOVES"]),
    W("silan", "Boss / Marked One", "Marked One whose Armband and Belt are named gear; you must find and defeat her.", "\"Find and defeat Silan\"; \"Silan Armband\"; \"Silan Belt\"", ["LOC", "BOSSES"]),
    W("slash", "Combat Move", "Arc, Circular and Balanced Rush moves all end with this word.", "\"Arc Slash\", \"Circular Slash\", \"Balanced Rush Slash\" (move names)", ["LOC", "MOVES"]),
    W("smash", "Combat Move", "Drunken is the first word of this move.", "\"Drunken Smash\" (move name)", ["LOC", "MOVES"]),
    W("spike", "Combat Move", "Double Kick and Ducking are two moves that use this word, and Turtle Wargloves begin with it too.", "\"Double Spike Kick\", \"Ducking Spike\", \"Spike Turtle Wargloves\"", ["LOC", "MOVES"]),
    W("spoon", "Combat Move", "Slash is a sword move prefixed with this utensil.", "\"Spoon Slash\" (move name)", ["LOC", "MOVES"]),
    W("stamp", "Combat Move", "Ankle is the first word of this low move.", "\"Ankle Stamp\" (move name)", ["LOC", "MOVES"]),
    W("stomp", "Combat Move", "Drunk is the first word of this move.", "\"Drunk Stomp\" (move name)", ["LOC", "MOVES"]),
    W("style", "Combat Style / Mechanic", "Rakkio teaches the Stagger one; four core combat ones include Kahlt, Forsaken, Windfall and Faejin.", "\"Behind it you will find Rakkio, a master of the Stagger style.\" / \"You can change combat styles if you find a mentor\"", ["LOC", "OFFICIAL"]),
    W("sweep", "Combat Move", "Front is the first word of this move.", "\"Front Sweep\" (move name)", ["LOC", "MOVES"]),
    W("swell", "Combat Move", "Ground is the first word of this Slash move.", "\"Ground Swell Slash\" (move name)", ["LOC", "MOVES"]),
    W("swing", "Combat Move", "Light Slash and Spinning Flute moves both end with this word.", "\"Light Swing Slash\", \"Spinning Flute Swing\" (move names)", ["LOC", "MOVES"]),
    W("swirl", "Combat Move", "Slash is a move prefixed with this swirling word.", "\"Swirl Slash\" (move name)", ["LOC", "MOVES"]),
    W("sword", "Weapon / Gear", "Weapon class listed beside Wargloves on the wiki; Cargal, Kilnor and Risryn versions exist.", "\"Curved Sword\", \"Cargal Curved Sword\", \"Kilnor Curved Sword\", \"Risryn Sword\"", ["LOC", "WEAPONS"]),
    W("talem", "NPC / Character", "NPC who promises to help you progress but warns he cannot save you if you lose yourself to the Fold.", "\"I am Talem. I will try to help you as you progress, but if you lose yourself to the Fold, I won't be able to save you...\" / \"Mask of Talem\"", ["LOC", "NPCS"]),
    W("tears", "Mask / Cosmetic", "A mask description says these flow down a golden forehead and deflect cutting attacks.", "\"Tears flowing down on a golden forehead. Cutting attacks seem somehow deflected by it.\"", ["LOC"]),
    W("teeth", "Mask / Cosmetic", "Metal ____ Mask is worn by ferocious Tearan novices.", "\"Metal Teeth Mask\"; \"Tearan novices who want to show their ferocity often bear metal teeth.\"", ["LOC"]),
    W("terra", "Mask / Cosmetic", "Cotta Mask is preceded by this earth-related word.", "\"Terra Cotta Mask\" (item name)", ["LOC"]),
    W("thigh", "Combat Move", "A Slash move bears this body part's name; patterned pants reveal the left one belonged to a lowly merchant.", "\"Thigh Slash\" (move name); \"The simple patterns on the left thigh show that these pants used to belong to a merchant of low importance...\"", ["LOC", "MOVES"]),
    W("tower", "Location / Region", "Adal's famous one houses the Hanging Gardens where Risryn waits; Absolvers also return to Towerpoint.", "\"...defeat Risryn in the Hanging Gardens of the Tower of Adal.\" / \"Tower of Adal\"", ["LOC", "LORE"]),
    W("tunic", "Weapon / Gear", "Keepers' gold-embroidered ones, Uring Guard versions and the basic Absolver one are gear items.", "\"A Keeper's Tunic, embroided with gold.\" / \"A refined version of the basic Absolver tunic...\"", ["LOC"]),
    W("twist", "Combat Move", "Illusion Kick and Reverse Slash are moves that use this word.", "\"Illusion Twist Kick\", \"Reverse Twist Slash\" (move names)", ["LOC", "MOVES"]),
    W("upper", "Combat Move", "Backfist and Elbow moves are prefixed with this word.", "\"Upper Backfist\", \"Upper Elbow\" (move names)", ["LOC", "MOVES"]),
    W("uring", "Location / Region", "City of Knights and Guards; Ripali steel is one of the hardest alloys north of it.", "\"Knights of Uring\" / \"Plates of Ripali steel, one of the hardest alloys North of Uring.\"", ["LOC", "LORE"]),
    W("wheel", "Combat Move", "Kick move whose name is a round, rotating object.", "\"Wheel Kick\" (move list; present in the game's move data)", ["MOVES"]),
    W("whirl", "Combat Move", "Slash and a Double Punch are moves with this spinning word in their names.", "\"Whirl Slash\", \"Whirlwind Double Punch\" (move names)", ["LOC", "MOVES"]),
    W("woosh", "Combat Move", "Slash is a move preceded by this sound effect.", "\"Woosh Slash\" (move name)", ["LOC", "MOVES"]),
    W("wrist", "Combat Move", "Jab and Back Turn moves use this body-part word.", "\"Wrist Jab\", \"Back Turn Wrist\" (move names)", ["LOC", "MOVES"]),
]


# ---------------------------------------------------------------------------
# 6-LETTER WORDS
# ---------------------------------------------------------------------------
WORDS_6 = [
    W("absorb", "Combat Style / Mechanic", "Kahlt Method's special ability: timed before a hit, it lets you take the blow without being stunned or pushed back.", "\"Executed before a hit, allows you to absorb the enemy attack, without being stunned or pushed back. Damages from the hit are only...\" / \"Combat style: Kahlt Method  Special ability: Absorb\"", ["LOC", "OFFICIAL"]),
    W("arcell", "Boss / Marked One", "Rogue Etheran whose Gleam corrupts Absolvers and Tearans; he retreats to the Cave Temples and is Iktar's sibling.", "\"Arcell has managed to corrupt a Tearan Absolver.\" / \"Arcell has retreated to the Cave Temples.\" / \"Arcell Vortex\"", ["LOC"]),
    W("beetle", "Mask / Cosmetic", "This Mask has an iridescent shine and is shaped like an alien insect.", "\"Strange alloys give an iridescent shine to this mask, shaped in the form of an alien beetle.\" / \"Beetle Mask\"", ["LOC"]),
    W("bolver", "Community / Culture", "Community nickname for Absolver; the icon's BOLV tiles stand for it.", "Provided by the project owner: \"BOLV ... is short for bolver, a community name for absolver\" (2026-12-26).", ["COMMUNITY"]),
    W("bounce", "Combat Move", "Knee strike in the move list whose name suggests a springy rebound.", "\"Bounce Knee\" (move name)", ["LOC", "MOVES"]),
    W("bridge", "Location / Region", "Guidance is the full name of this key landmark; early Envoys built such pathways.", "\"Guidance Bridge\"; \"The first generations of Envoys started building bridges and pathways...\"", ["LOC", "LOCS"]),
    W("bullet", "Mask / Cosmetic", "Kin Mask is a crossover-style cosmetic mask whose first word is ammunition.", "\"Bullet Kin Mask\" (item name)", ["LOC"]),
    W("calbot", "Combat Move", "Uniquely named palm-like attack in the move data, famous among Absolver players as a humbling slap.", "\"Calbot\" (move name in both localization strings and the move list)", ["LOC", "MOVES"]),
    W("calner", "NPC / Character", "Legendary Tearan warchief who invaded Karshi; Tearans called him hero, others tyrant, and his armor and helmet inspired gear.", "\"Calner was a legendary Tearan warchief who once invaded Karshi. Tearans called him Hero, others called him Tyrant.\"", ["LOC"]),
    W("caller", "Faction / People", "Forest ones chat with birds and wear reed pipes on their belts; many gear pieces carry their name.", "\"Callers of the Forest place their reed pipe on their belt when they are not busy chatting with birds.\" / \"Forest Caller Belt\"", ["LOC"]),
    W("cargal", "Boss / Marked One", "Major boss fought alongside his sister Kilnor in the old bird house; his Curved Sword and Armor bear his name.", "\"But first, you must beat Kuretz in the Coliseum, Kilnor and her brother Cargal in the old bird house\" / \"Cargal Curved Sword\"; \"Cargal Armor\"", ["LOC", "BOSSES"]),
    W("cartel", "Mask / Cosmetic", "Mask worn by ruffians who peddled Nekro in Raslan's streets before the Downfall.", "\"...It was soon peddled in the streets of Raslan by gangs of ruffians wearing the Cartel mask.\" / \"Cartel Mask\"", ["LOC"]),
    W("collar", "Combat Move", "Chop is a move prefixed with this clothing part; Healers' capes have richly decorated ones.", "\"Collar Chop\" (move name); \"A cape of heavy fabric, it's collar is richly decorated...\"", ["LOC", "MOVES"]),
    W("combat", "Combat Style / Mechanic", "Decks, Style and Trials are core systems that share this word.", "\"Combat Decks\"; \"Combat Style\"; \"Combat Trials\" (UI and website terms)", ["LOC", "OFFICIAL"]),
    W("crouch", "Combat Move", "Elbow and Keen moves both contain this lowering word (one as -ing).", "\"Crouching Elbow\"; \"Keen Crouch\" (move names)", ["LOC", "MOVES"]),
    W("curled", "Combat Move", "Up Uppercut is a move whose name starts with this word.", "\"Curled Up Uppercut\" (move name)", ["LOC", "MOVES"]),
    W("curved", "Weapon / Gear", "Sword is a weapon type; Cargal and Kilnor each wield one with this adjective.", "\"Curved Sword\", \"Cargal Curved Sword\", \"Kilnor Curved Sword\"", ["LOC", "WEAPONS"]),
    W("dancer", "Weapon / Gear", "Forest ones have Armbands, a Belt and a Jacket in their gear set.", "\"Forest Dancer Armbands\", \"Forest Dancer Belt\", \"Forest Dancer Jacket\"", ["LOC"]),
    W("desert", "Location / Region", "Ripan ones are crossed by nomads, and Cotton or Linen Duster gear is named for them.", "\"Dust capes used by nomads traversing the Ripan deserts.\" / \"Desert Cotton Duster\"; \"Desert Linen Duster\"", ["LOC"]),
    W("disarm", "Combat Style / Mechanic", "A short Tension burst from Shards stuns and pulls the opponent's weapon away, doing this to them.", "\"A short burst of Tension released from the Shards stuns briefly and disarms your opponent, pulling their weapon towards you.\"", ["LOC"]),
    W("doctor", "Mask / Cosmetic", "Bird is the first word of this Mask's name.", "\"Bird Doctor Mask\" (item name)", ["LOC"]),
    W("donkey", "Combat Move", "Slap is a move preceded by this animal.", "\"Donkey Slap\" (move name)", ["LOC", "MOVES"]),
    W("druids", "Faction / People", "Forest ones took inspiration from animals, even a frog, and could call animals by holding out their hands and whistling.", "\"Druids in the forest enjoyed taking inspiration from animals. In this case, a frog.\" / \"Forest druids could call out animals to land...\"", ["LOC"]),
    W("duster", "Weapon / Gear", "Cotton and Linen versions of this long coat are desert gear items.", "\"Desert Cotton Duster\", \"Desert Linen Duster\"", ["LOC"]),
    W("elohim", "Mask / Cosmetic", "Mask bearing this name is listed among the game's cosmetic items.", "\"Elohim Mask\" (item name)", ["LOC"]),
    W("empire", "Faction / People", "The Adal one was founded by the 27th Logal unifying southern provinces; its fall is called the Downfall.", "\"Long before the 27th Logal unified the southern provinces to create the Adal Empire\" / \"the Downfall of the Adal Empire\"", ["LOC", "LORE"]),
    W("envoys", "Faction / People", "First generations of these built bridges and pathways; later Oratian ones were sent to Raslan.", "\"The first generations of Envoys started building bridges and pathways...\" / \"When the first Oratian envoys were sent to Raslan after the Downfall...\"", ["LOC"]),
    W("faejin", "Combat Style / Mechanic", "Combat style added in the Downfall expansion, with back and front stances.", "\"Faejin Style\"; \"Faejin - Back Stances\" (combat UI); Steam describes the Faejin combat style in Downfall", ["LOC", "STEAM"]),
    W("falcon", "Combat Move", "Punch is a move with this bird's name; Pimodan ones have feathers used in a precious shawl and eggs hidden by plants.", "\"Falcon Punch\" (move name); \"The feathers of the beautiful Pimodan falcon make up this precious shawl...\"", ["LOC", "MOVES"]),
    W("fangli", "Location / Region", "Shrine of this name was not enough for the last Empress, so she sent envoys to Raslan to build statues.", "\"The last Empress decided that the Fangli Shrine was not enough, and sent her envoys to Raslan, to build statues of remembrance.\"", ["LOC"]),
    W("farmer", "Faction / People", "Oratian versions of this profession's Belt, Cover and Elbow are gear items.", "\"Oratian Farmer Belt\", \"Oratian Farmer Cover\", \"Oratian Farmer Elbow\"", ["LOC"]),
    W("folded", "Mask / Cosmetic", "Eyes Mask is preceded by this word in its item name.", "\"Folded Eyes Mask\" (item name)", ["LOC"]),
    W("forest", "Location / Region", "Six Marked Ones roam the City and this place; Newforest and its Callers, Dancers, Healers and Shamans share the word.", "\"And the six Marked Ones roaming the City and the Forest.\" / \"Newforest\"", ["LOC", "LORE"]),
    W("furiko", "Combat Move", "Shapu is the first word of this sword move.", "\"Shapu Furiko\" (move name)", ["LOC", "MOVES"]),
    W("gloves", "Weapon / Gear", "Adalian Carpenter, Bow Hunter and Fang Li Noble versions of this handwear exist, and HammerKnuks Wargloves also use the word.", "\"Adalian Carpenter Gloves\", \"Bow Hunter Gloves\", \"Fang Li Noble Gloves\"", ["LOC"]),
    W("golden", "Lore / World", "The One towered above the pantheon in myth; a Mask and many embroidered gear items also use this word.", "\"towering above the pantheon was the Golden One\" / \"Golden One Mask\"", ["LOC", "LORE"]),
    W("gramal", "Creature / Flora", "Mountain goats of this name provide hide for a sturdy leather belt that still smells strongly of animal.", "\"Sturdy leather belt, made from the hide of the Gramal mountain goats. Still has a strong animal odour...\"", ["LOC"]),
    W("guards", "Faction / People", "Shabu ones carry hawks, Uring ones wear copper-banded tunics, and both groups lend their name to masks.", "\"The Shabu Guards often have their hawks resting on their shoulders...\" / \"Both Guards and Knights wore face protections when going into battle.\"", ["LOC"]),
    W("guides", "Faction / People", "Masked mentors who gained influence after the Downfall; a Witness Scarf is among their gear.", "\"After the Downfall, the Guides quickly grew in influence.\" / \"Guide Witness Scarf\"", ["LOC", "LORE"]),
    W("hammer", "Combat Move", "Kick is a move prefixed with this tool, which also begins the name of a pair of Wargloves.", "\"Hammer Kick\" (move name); \"HammerKnuks Wargloves\"", ["LOC", "MOVES"]),
    W("harbor", "Location / Region", "Central is the full name of this main location.", "\"Central Harbor\" (location name)", ["LOC", "LOCS"]),
    W("healer", "Faction / People", "Forest ones were thought to wield mystical powers for healing and cursing; their belts and mantles are gear.", "\"Forest Healers were thought to wield mystical powers, capable of both healing and cursing...\" / \"Forest Healer Belt\"", ["LOC"]),
    W("hunter", "Faction / People", "Bow versions of this profession's Gloves exist, and Newforest ones hide by night to catch prey.", "\"Bow Hunter Gloves\"; \"Reflects the habits of Newforest hunters, hiding by night to catch their prey.\"", ["LOC"]),
    W("impact", "Combat Style / Mechanic", "Sharp is a move whose name ends with this word; enemies' stamina is more affected by actions during a short window after it.", "\"Sharp Impact\" (move name); \"Enemies' stamina almost stops refilling, and is more impacted by any actions during 4s.\"", ["LOC", "MOVES"]),
    W("inward", "Combat Move", "Slash is a move prefixed with this direction.", "\"Inward Slash\" (move name)", ["LOC", "MOVES"]),
    W("jacket", "Weapon / Gear", "Adalian Carpenter and Forest Dancer versions of this outer garment exist.", "\"Adalian Carpenter Jacket\", \"Forest Dancer Jacket\"", ["LOC"]),
    W("kahina", "NPC / Character", "Rare baron clothing and golden plates are reserved for members of this figure's court.", "\"Delicately embroidered, it is a rare garnment reserved to the Barons of the Kahina's court.\" / \"Golden plates worn in the Kahina's court...\"", ["LOC"]),
    W("kalder", "Faction / People", "Soldiers of this name wear colored cloth as a sign to recognize their own.", "\"Colored piece of cloth, worn by Kalder soldiers. A sign to recognize your own.\"", ["LOC"]),
    W("karshi", "Location / Region", "Fiercely independent land invaded by Calner; its blacksmiths forge lion-faced gear and its nomads wear thick leather.", "\"Fiercely independant, the Karshiri remained autonomous even after the Adal Wars...\" / \"From the blazing forges of Karshi blacksmiths...\"", ["LOC"]),
    W("keffir", "Mask / Cosmetic", "Ceremonial is the first word of this headwear item's name.", "\"Ceremonial Keffir\" (item name)", ["LOC"]),
    W("keeper", "Faction / People", "Most Orate Leaders were once these; masks, chains, mantles and tunics are named for them.", "\"Most Orate Leaders were Keepers once, and often keep a chain with them.\" / \"Orate Keeper Mask\"", ["LOC"]),
    W("kilnor", "Boss / Marked One", "Major boss fought alongside her brother Cargal in the old bird house; her Curved Sword shares her name.", "\"Kilnor and her brother Cargal in the old bird house\" / \"Kilnor Curved Sword\"", ["LOC", "BOSSES"]),
    W("knight", "Faction / People", "Uring ones wore sturdy leather armor and face protections that inspired a mask.", "\"Knights of Uring preferred this sturdy leather armor to heavier coats of mail\" / \"Both Guards and Knights wore face protections when going into battle.\"", ["LOC"]),
    W("kuretz", "Boss / Marked One", "Major boss fought in the Coliseum; he thinks himself a king and took an Absolver's rare-metal mask.", "\"But first, you must beat Kuretz in the Coliseum...\" / \"...ruling over broken Prospects, Kuretz thinks of himself as a king.\" / \"Kuretz Mask\"", ["LOC", "BOSSES"]),
    W("mantle", "Weapon / Gear", "Forest Dweller, Orate Keeper and Orate Leader versions of this cloak-like garment exist.", "\"Forest Dweller Mantle\", \"Orate Keeper Mantle\", \"Orate Leader Mantle\"", ["LOC"]),
    W("marked", "Lore / World", "The Ones are six bosses roaming the City and Forest whom you must defeat.", "\"And the six Marked Ones roaming the City and the Forest.\" / \"Defeat the Marked Ones\"", ["LOC", "BOSSES"]),
    W("method", "Combat Style / Mechanic", "Kahlt one emerged in the barren Tear mountains after the Downfall; the Kalos one mixed Essence and Glass.", "\"The Kahlt Method emerged in the barren mountains of the Tear after the Downfall.\" / \"the Kalos method, mixing Essence and Glass\"", ["LOC"]),
    W("mirror", "Mask / Cosmetic", "Mask that multiplies reflections to infinity so nothing from the outside world is reflected.", "\"Mirror Mask\"; \"It is easy to lose oneself when staring at these reflections multiplying to infinity.\"", ["LOC"]),
    W("molten", "Mask / Cosmetic", "Essence Mask is a cosmetic mask name prefixed with this fiery word.", "\"Molten Essence Mask\" (item name)", ["LOC"]),
    W("needle", "Combat Move", "Point is a move whose name starts with this sharp object.", "\"Needle Point\" (move name)", ["LOC", "MOVES"]),
    W("nomads", "Faction / People", "Karshi ones wore thick leather jackets; dust capes protect these desert travelers from sand.", "\"Karshi Nomads often wore thick leather jackets...\" / \"Dust capes used by nomads traversing the Ripan deserts.\"", ["LOC"]),
    W("palace", "Location / Region", "Tulip-shaped shoes were designed for long walks through its corridors.", "\"...designed for long walks in the corridors of the Palace.\" (item description)", ["LOC"]),
    W("placid", "Mask / Cosmetic", "This Mask's single-word first name means calm or peaceful.", "\"Placid Mask\" (item name)", ["LOC"]),
    W("plains", "Location / Region", "Adal has these, and huge horned beasts once roamed the icy ones of the Motherland.", "\"Plains of Adal\"; \"Legends speak of large beasts with huge horns which used to roam in the icy plains of the Motherland...\"", ["LOC", "LOCS"]),
    W("plates", "Weapon / Gear", "Ripali steel ones, Elite Scout ones and Golden Shoulder ones are protective gear pieces.", "\"Plates of Ripali steel...\"; \"Elite Scout Plates\"; \"Golden Shoulder Plates\"", ["LOC"]),
    W("plexus", "Combat Move", "Elbow and a boss version of that move share this name; one mask description marks the chest at this spot.", "\"Plexus Elbow\", \"Plexus Elbow Boss\" (move names); \"Chest is marked at the plexus...\"", ["LOC", "MOVES"]),
    W("pommel", "Combat Move", "Parry Bash and Bash are moves that begin with this sword part.", "\"Parry Pommel Bash\", \"Pommel Bash\" (move names)", ["LOC", "MOVES"]),
    W("powers", "Combat Style / Mechanic", "Tension Shards let you use these abilities, such as a ground-shaking tremor.", "\"Tension shards allow you to use powers\" / \"Channeling the Tension within the shard, this power creates a powerful tremor shaking the ground...\"", ["LOC", "ATTACKS"]),
    W("priest", "Faction / People", "Oratian ones wore mantles and were chosen among those who arrived early and left late.", "\"The Priests were chosen amongst those who arrived early, and left late.\" / \"Oratian Priest Mantle\"", ["LOC"]),
    W("rabbit", "Combat Move", "Punch is a move preceded by this animal.", "\"Rabbit Punch\" (move name)", ["LOC", "MOVES"]),
    W("rakkio", "NPC / Character", "Master of the Stagger style who is always happy to teach his ways and jokes that life is more fun with him around.", "\"Behind it you will find Rakkio, a master of the Stagger style. He is always happy to teach his ways.\" / \"You missed me, right ?\"", ["LOC", "NPCS"]),
    W("raslan", "Location / Region", "Fortified city destroyed by sulfur fumes after an earthquake; the Empire may have survived its fall.", "\"Most Raslan citizens were killed by the sulfur fumes which were released by the earthquake\" / \"The Empire may have survived the fall of Raslan\"", ["LOC", "LORE"]),
    W("reader", "Faction / People", "Orate divination pendulums were monitored by a chosen few, and heavy robes once belonged to a great one.", "\"The Orate divination pendulums were monitored by a chosen few. These heavy robes once belonged to a great Reader.\"", ["LOC"]),
    W("reikon", "Faction / People", "Eastern tribe whose Essence-infused Mask 'won't inspire trust'.", "\"Essence-infused mask created by the Eastern tribe of Reikon. Certainly won't inspire trust...\"", ["LOC"]),
    W("ripali", "Lore / World", "Plates made of this steel are among the hardest alloys north of Uring.", "\"Plates of Ripali steel, one of the hardest alloys North of Uring.\"", ["LOC"]),
    W("ripans", "Faction / People", "Young members of Ripa's people hunt sand lions; their scouts and clanspeople have distinct gear and salutes.", "\"Many young Ripans have lost their lives hunting...\" / \"the traditional salute between Ripan clanspeople\"", ["LOC"]),
    W("rising", "Combat Move", "Kick and Reverse Slash are moves that use this upward word.", "\"Rising Kick\", \"Reverse Rising Slash\" (move names)", ["LOC", "MOVES"]),
    W("risryn", "Boss / Marked One", "Final boss faced in the Hanging Gardens of the Tower of Adal; her sword and mask are named for her.", "\"To become an Absolver, you will have to prove your worth, and defeat Risryn in the Hanging Gardens of the Tower of Adal.\" / \"Risryn Sword\"", ["LOC", "BOSSES"]),
    W("salute", "Culture / Emote", "Bend and Martial versions exist; the Ripan clanspeople's traditional one crosses hands on the chest.", "\"Bend Salute\", \"Martial Salute\" (emote names); \"...the traditional salute between Ripan clanspeople.\"", ["LOC"]),
    W("school", "Combat Style / Mechanic", "Join one to use decks made by experienced players, learn attacks and styles, and take on Challenges.", "\"Join a School to use decks created by experienced players, learn new attacks and combat styles, and participate in School Challenges to earn rewards.\"", ["LOC", "STEAM"]),
    W("scouts", "Faction / People", "Elite Ripan ones oversee ceremonies and trade combat plates for ceremonial gear at Gatherings.", "\"In special occasions like Gatherings, Elite Ripan Scouts overseeing the ceremonies trade their combat plates for a more...\"", ["LOC"]),
    W("shaman", "Faction / People", "Tearan and Forest versions exist; a real Tearan one never goes without leather pouches of potent powders and ointments.", "\"Leather pouches containing potent powders and strange ointments. A real Tearan shaman never goes without.\" / \"Forest Shaman Mask\"", ["LOC"]),
    W("shards", "Combat Style / Mechanic", "Tension and Flow ones power abilities and can be channelled in resonance.", "\"Tension shards allow you to use powers\"; \"Flow Shards\"; \"Enter in resonance with your Tension Shards...\"", ["LOC"]),
    W("sheath", "Weapon / Gear", "Weapon is the first word of this item used for stowing a blade.", "\"Weapon Sheath\" (item name)", ["LOC"]),
    W("shrine", "Location / Region", "Fangli one wasn't enough for the last Empress, so she sent envoys to Raslan to build statues.", "\"The last Empress decided that the Fangli Shrine was not enough, and sent her envoys to Raslan, to build statues of remembrance.\"", ["LOC"]),
    W("sickle", "Combat Move", "Slash is a move prefixed with this curved farming blade.", "\"Sickle Slash\" (move name)", ["LOC", "MOVES"]),
    W("simeon", "NPC / Character", "Early leader prone to mystical fits; Absolver masks and ivory-and-gold robes reference his teachings and scars.", "\"Their leader was called Simeon, and although he was prone to mystical fits...\" / \"Simeon Mask\"; \"...phrases of Simeon's teachings.\"", ["LOC", "LORE"]),
    W("spiral", "Combat Move", "Back Punch, Palm and Slash are three moves prefixed with this word.", "\"Spiral Back Punch\", \"Spiral Palm\", \"Spiral Slash\" (move names)", ["LOC", "MOVES"]),
    W("spirit", "Lore / World", "Hand ____ Wargloves use this word; burnt wood with a strange glow is said to hold the one of the dead.", "\"Hand Spirit Wargloves\"; \"Some say the light is the spirit of the dead, others say it is just Essence shining.\"", ["LOC"]),
    W("stance", "Combat Style / Mechanic", "Combat decks are built around front, back and side ones; Faejin has its own set.", "\"Back Stances\"; \"Front Stances\"; \"Faejin - Back Stances\" (combat UI)", ["LOC", "OFFICIAL"]),
    W("statue", "Lore / World", "Guides defaced many Old Gods ones, Oratian envoys built ones in Raslan, and some absorbed Gleam.", "\"The Guides defaced many statues of the Old Gods\" / \"Somehow the old Adalian statues have absorded some of the Gleam spread by Arcell.\"", ["LOC"]),
    W("strike", "Combat Move", "Knee, Knife Hand and Backfall moves all end with this word.", "\"Knee Strike\", \"Knife Hand Strike\", \"Backfall Strike\" (move names)", ["LOC", "MOVES"]),
    W("stroke", "Combat Move", "Leg is the first word of this move.", "\"Leg Stroke\" (move name)", ["LOC", "MOVES"]),
    W("styles", "Combat Style / Mechanic", "Knowing different ones is the key to adaptability; mentors teach them and Schools teach new attacks and these.", "\"Knowing different styles is the key to adaptability.\" / \"You can change combat styles if you find a mentor\" / \"...learn new attacks and combat styles...\"", ["LOC", "OFFICIAL"]),
    W("tackle", "Combat Move", "High is the first word of this move.", "\"High Tackle\" (move name)", ["LOC", "MOVES"]),
    W("tearan", "Faction / People", "People of the Tear: warchiefs, trappers, shamans and novices with metal-teeth masks.", "\"Even Tearan war chiefs wouldn't dare...\"; \"Tearan novices who want to show their ferocity often bear metal teeth.\"", ["LOC", "LORE"]),
    W("temple", "Location / Region", "Arcell retreats to the Cave ones of this kind, which also appear in a move name called Knock.", "\"Arcell has retreated to the Cave Temples.\" / \"Temple Knock\" (move name)", ["LOC"]),
    W("tendon", "Combat Move", "Slash is the second word of this move.", "\"Tendon Slash\" (move name)", ["LOC", "MOVES"]),
    W("thorns", "Mask / Cosmetic", "This Mask shares its name with plants whose grip tight-weave trousers resist.", "\"Thorns Mask\"; \"Basic trousers, with a tight weave to resist the grip of thorns.\"", ["LOC"]),
    W("thrust", "Combat Move", "Limbo, Seven Star and Side moves all end with this word.", "\"Limbo Thrust\", \"Seven Star Thrust\", \"Side Thrust\" (move names)", ["LOC", "MOVES"]),
    W("trials", "Combat Style / Mechanic", "Combat ones pit you against other players; you must take part before leaving Adal.", "\"Until then, you will stay in Adal, and participate in Combat Trials.\"", ["LOC", "OFFICIAL"]),
    W("tribes", "Faction / People", "Ripan ones have color-coded rituals; Motherland ones wear belts decorated with large teeth.", "\"Armbands of light fabric, used as a sign of recognition in the color coded rituals of Ripan tribes.\" / \"...similar to those used by Motherland tribes.\"", ["LOC"]),
    W("turtle", "Weapon / Gear", "Spike versions of these Wargloves are a weapon pair.", "\"Spike Turtle Wargloves\" (item name)", ["LOC"]),
    W("tyrant", "Lore / World", "Calner was a hero to Tearans but this to others; the Tear Belt and Boots gear line is named for the word.", "\"Tearans called him Hero, others called him Tyrant.\" / \"Tear Tyrant Belt\"; \"Tear Tyrant Boots\"", ["LOC"]),
    W("uraken", "Combat Move", "Single-name punching move listed in both localization strings and the move data.", "\"Uraken\" (move name)", ["LOC", "MOVES"]),
    W("upside", "Mask / Cosmetic", "Down Mask is a cosmetic mask name whose first word means inverted.", "\"Upside Down Mask\" (item name)", ["LOC"]),
    W("veshti", "NPC / Character", "Guide Scholar bearing this name is mentioned on a gear item.", "\"Guide Scholar Veshti\" (item name/description)", ["LOC"]),
    W("vortex", "Combat Move", "Arcell is the first word of this move.", "\"Arcell Vortex\" (move name)", ["LOC", "MOVES"]),
    W("wallop", "Combat Move", "Blow is a move ending with this word for a heavy hit.", "\"Wallop Blow\" (move name)", ["LOC", "MOVES"]),
    W("winged", "Combat Move", "Back Kick is a move prefixed with this adjective.", "\"Winged Back Kick\" (move name)", ["LOC", "MOVES"]),
    W("wobble", "Combat Move", "Low Kick is a move prefixed with this unsteady word.", "\"Wobble Low Kick\" (move name)", ["LOC", "MOVES"]),
]


# ---------------------------------------------------------------------------
# EXCLUDED TERMS (not included in the playable list, kept for transparency)
# ---------------------------------------------------------------------------
# Manual rows: (term, length, reason category, notes)
MANUAL_EXCLUDED = [
    ("Absolver", 8, "Iconic term, wrong length", "The game's title (8 letters). Appears throughout the game, wiki and official pages."),
    ("Prospect", 8, "Iconic term, wrong length", "Player characters beginning the game are called Prospects (8 letters)."),
    ("Forsaken", 8, "Iconic term, wrong length", "One of the core combat styles (8 letters); not the same as its 6-letter mechanic 'Parry'."),
    ("Windfall", 8, "Iconic term, wrong length", "One of the core combat styles (8 letters)."),
    ("Stagger", 7, "Iconic term, wrong length", "Rakkio's combat style (7 letters)."),
    ("Downfall", 8, "Iconic term, wrong length", "The cataclysmic event and expansion name (8 letters)."),
    ("Adal", 4, "Iconic term, wrong length", "Empire, Plains of Adal, Tower of Adal, Adalian Mines (4 letters)."),
    ("Ripa", 4, "Iconic term, wrong length", "Home region of the Ripan people (4 letters)."),
    ("Fold", 4, "Iconic term, wrong length", "The Fold / Folded Tower / Etherans (4 letters); 'folded' is in the 6-letter list."),
    ("Mask", 4, "Iconic term, wrong length", "Masks are central to Absolver lore and customization (4 letters)."),
    ("Essence", 7, "Iconic term, wrong length", "Central resource and magic substance (7 letters)."),
    ("Tension", 7, "Iconic term, wrong length", "Tension Shards power abilities (7 letters)."),
    ("Sloclap", 7, "Company name, wrong length", "Developer of Absolver (7 letters), not in-game vocabulary."),
    ("Devolver", 8, "Company name, wrong length", "Publisher Devolver Digital (8 letters), not in-game vocabulary."),
    ("BOLV", 4, "Icon/community term, wrong length", "Letters on the Absolverdle icon; short for 'bolver', which is included in the 6-letter list."),
    ("Bolver", 6, "Community term", "Variant spelling of the community nickname; the user-specified spelling 'bolver' is the included entry."),
    ("Combat Deck", 11, "Multi-word term", "Core system; the single word 'decks' (5) and 'combat' (6) are included separately."),
    ("Tower of Adal", 13, "Multi-word term", "Landmark; 'tower' (5) is included separately."),
    ("Hanging Gardens", 14, "Multi-word term", "Risryn's arena inside the Tower of Adal."),
    ("Adalian Mines", 13, "Multi-word term", "Downfall location; 'mines' (5) is included separately."),
    ("Central Harbor", 14, "Multi-word term", "Main location; 'harbor' (6) is included separately."),
    ("Guidance Bridge", 15, "Multi-word term", "Landmark; 'bridge' (6) is included separately."),
    ("Mask of Talem", 13, "Multi-word term", "'Talem' (5) is included separately."),
    ("Marked Ones", 11, "Multi-word term", "'Marked' (6) is included separately."),
    ("Jinn Mesca", 10, "Multi-word term", "'Mesca' (5) is included separately."),
    ("Fang Li", 7, "Multi-word term", "'Fangli' (6) is the joined form used in 'Fangli Shrine'."),
    ("Newforest", 9, "Name, wrong length", "A forest region (9 letters); 'forest' (6) is included."),
    ("Towerpoint", 10, "Name, wrong length", "Absolver hub (10 letters); 'tower' (5) is included."),
    ("Prospector", 10, "Name, wrong length", "Appears in gear names like Essence Prospector Boots (10 letters); 'miner' (5) covers the role."),
    ("Adalian", 7, "Name, wrong length", "Demonym of Adal (7 letters)."),
    ("Oratian", 7, "Name, wrong length", "Demonym of the Orate (7 letters); 'orate' (5) is included."),
    ("Karshiri", 8, "Name, wrong length", "People of Karshi (8 letters); 'karshi' (5) is included."),
    ("Kuretz's", 8, "Possessive form", "Possessives are excluded; 'kuretz' (6) is included."),
    ("Boken", 5, "Ambiguous / low confidence", "Appears only as the bare label 'Boken' in the localization strings; no reliable meaning found."),
    ("Rifts", 5, "Ambiguous / internal", "Appears only as bare label 'Rifts' (plus in 'Rift Coins'/'Rift Disks'); treated as internal/ambiguous and excluded."),
    ("Taiju", 5, "Internal / unreleased-looking", "Only appears in 'Taiju back dash' and 'Taiju front dash', which look like internal or unreleased move entries."),
    ("Wrecks", 6, "Ambiguous / low confidence", "Appears only as the bare label 'Wrecks' in the localization strings."),
    ("Basin", 5, "Ambiguous / low confidence", "Appears only in generic location phrasing ('Basins'), not clearly an Absolver-specific name."),
    ("asdas", 5, "Placeholder / debug text", "Keyboard-mash placeholder string in the localization file."),
    ("asdasd", 6, "Placeholder / debug text", "Keyboard-mash placeholder string in the localization file."),
    ("lorem", 5, "Placeholder / debug text", "Lorem ipsum placeholder text."),
    ("ipsum", 5, "Placeholder / debug text", "Lorem ipsum placeholder text."),
    ("zonea", 5, "Placeholder / debug text", "Internal test/placeholder label."),
    ("enviro", 6, "Placeholder / debug text", "Internal/environment test string."),
    ("endday", 6, "Placeholder / debug text", "Internal day-end test/debug string."),
    ("nextxp", 6, "Placeholder / debug text", "Internal XP debug string."),
    ("vsync", 5, "System / settings", "Graphics setting, not Absolver vocabulary."),
    ("debug", 5, "System / settings", "Developer setting, not Absolver vocabulary."),
    ("audio", 5, "System / settings", "Settings menu word."),
    ("reset", 5, "System / settings", "Menu/debug action word."),
]


def build_excluded(capitalized_tokens):
    """Return manual exclusions plus every capitalized 5/6-letter locres token
    that is not in the curated list, tagged as a general English / UI word."""
    curated = {e["word"] for e in WORDS_5 + WORDS_6}
    manual_terms = {row[0].lower() for row in MANUAL_EXCLUDED}
    rows = [dict(term=t, length=l, reason=r, notes=n) for t, l, r, n in MANUAL_EXCLUDED]
    for item in capitalized_tokens:
        w = item["word"].lower()
        if w in curated or w in manual_terms:
            continue
        sample = (item.get("samples") or [""])[0].strip().replace("\n", " ")
        if len(sample) > 150:
            sample = sample[:147].rstrip() + "..."
        rows.append({
            "term": w,
            "length": item["len"],
            "reason": "General English / UI / dialogue word",
            "notes": f"Not Absolver-specific; seen capitalized in locres ({item.get('cap_count', 0)}/{item.get('total', 0)} forms). Sample: {sample}",
        })
    rows.sort(key=lambda r: (r["length"], r["term"].lower()))
    return rows


def validate():
    errors = []
    words = []
    for expected_len, entries in ((5, WORDS_5), (6, WORDS_6)):
        if len(entries) != len({e["word"] for e in entries}):
            errors.append(f"duplicate words in {expected_len}-letter list")
        for e in entries:
            w = e["word"]
            words.append(w)
            if len(w) != expected_len:
                errors.append(f"{w}: length {len(w)} != {expected_len}")
            if not w.isalpha() or not w.islower() or not w.isascii():
                errors.append(f"{w}: must be lowercase ASCII letters only")
            if e["category"] not in CATEGORIES:
                errors.append(f"{w}: unknown category {e['category']!r}")
            if not e["description"].strip() or not e["evidence"].strip():
                errors.append(f"{w}: empty description or evidence")
            for s in e["sources"]:
                if s not in SOURCES:
                    errors.append(f"{w}: unknown source {s!r}")
            if not e["sources"]:
                errors.append(f"{w}: no sources")
            # The description is shown as a hint, so it must not contain the answer.
            if w in e["description"].lower().split() or f" {w} " in f" {e['description'].lower()} ":
                errors.append(f"{w}: description contains the answer word: {e['description']!r}")
    if len(words) != len(set(words)):
        errors.append("duplicate words across 5- and 6-letter lists")
    return errors


if __name__ == "__main__":
    problems = validate()
    if problems:
        print("VALIDATION ERRORS:")
        for p in problems:
            print(" -", p)
        raise SystemExit(1)
    print(f"5-letter words: {len(WORDS_5)}")
    print(f"6-letter words: {len(WORDS_6)}")
    from collections import Counter
    for label, entries in (("5", WORDS_5), ("6", WORDS_6)):
        print(label, dict(Counter(e["category"] for e in entries)))
