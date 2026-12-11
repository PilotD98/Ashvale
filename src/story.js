// The story module: a second main questline ("The King Under the Root"), eleven side quests, deeper
// conversations and ambient barks for everyone in the valley. This file only fixes the load order.
import './story-data.js';     // places, items, gear, enemies, quest tables
import './story-places.js';   // scenery for the new places and props
import './story-core.js';     // engine: flags, boons, interactables, story NPCs, spawn groups, objectives
import './story-main.js';     // the main questline: defend, chase, infiltration, the final fight, the epilogue
import './story-side.js';     // the side quests and their people
import { installTalk } from './story-lore.js';   // "talk a while" branches, rumours and barks
installTalk();
