// Feature modules. Each one registers itself through ext.js when imported; the order here is the
// order their journal tabs and HUD pieces appear in. To add a module, write the file and import it here.
import './weather.js';
import './instances.js';   // instanced interiors: framework, HUD, records
import './delveMobs.js';   // the creatures of the delves
import './delves.js';      // Hollowmere Depths, Stormcrag Deep, the Hollow Sanctum
import './arena.js';       // the Proving Ground
import './gear.js';
import './codex.js';
import './achievements.js';
import './settings.js';
import './story.js';
import './life.js';        // living world: shared plumbing (buffs, time, pathfinding)
import './lifeModels.js';
import './wildlife.js';
import './townlife.js';    // daily schedules, villagers, wardens, travellers, village animals
import './companion.js';   // Runa Crowfoot
import './mount.js';       // the Ashvale stable and the mare
import './activities.js';  // fishing, cooking, sitting, sleeping
