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
import './music.js';      // the adaptive score
import './ambience.js';   // wind, weather, water, fire, creatures of the hour
import './foley.js';      // footsteps by surface, enemy voices, small effects, volume settings
import './story.js';
// interface and feel (3.1): each is independent of the others except through opts.js / keys.js / ext.js
import './hudx.js';        // boss bar, enemy bars, hit marker, damage arcs, loot feed, lock-on, feel options
import './map.js';         // minimap, full map with zoom / pins / fog of war, door markers
import './saves.js';       // three save slots and the confirm box
import './hints.js';       // onboarding cards, contextual tips, Help
import './photo.js';       // photo mode
import './controls.js';    // key rebinding rows
import './gamepad.js';     // gamepad
import './perf.js';        // adaptive resolution, lost-context message
import './life.js';        // living world: shared plumbing (buffs, time, pathfinding)
import './lifeModels.js';
import './wildlife.js';
import './townlife.js';    // daily schedules, villagers, wardens, travellers, village animals
import './companion.js';   // Runa Crowfoot
import './mount.js';       // the Ashvale stable and the mare
import './activities.js';  // fishing, cooking, sitting, sleeping
