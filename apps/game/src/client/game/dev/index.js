// The tests and tools, by name: main.js runs each at its place in the building order. Loaded in development only.
import { init as i0 } from "./fill-dossiers.js";
import { init as i1 } from "./feedback-checks.js";
import { init as i2 } from "./zone-check.js";
import { init as i3 } from "./pick-check.js";
import { init as i4 } from "./progress-reset.js";
import { init as i5 } from "./wear-emote-check.js";
import { init as i6 } from "./readability-check.js";
import { init as i7 } from "./shop-money.js";
import { init as i8 } from "./camera-test.js";
import { init as i9 } from "./room-test.js";
import { init as i10 } from "./arrival-check.js";
import { init as i11 } from "./station-view-check.js";
import { init as i12 } from "./camera-lift-test.js";
import { init as i13 } from "./door-test.js";
import { init as i14 } from "./emote-test.js";
import { init as i15 } from "./key-test.js";
import { init as i16 } from "./see-player-test.js";
import { init as i17 } from "./station-list.js";
import { init as i18 } from "./map-check.js";
import { init as i19 } from "./pet-flight-test.js";
import { init as i20 } from "./station-dump.js";
import { init as i21 } from "./threshold-test.js";
import { init as i22 } from "./shop-camera-test.js";
import { init as i23 } from "./shop-check.js";
import { init as i24 } from "./shop-hooks.js";
import { init as i25 } from "./bird-flight-test.js";
import { init as i26 } from "./access-test.js";
import { init as i27 } from "./coplanar-check.js";
import { init as i28 } from "./decor-check.js";
import { init as i29 } from "./terrain-check.js";
import { init as i30 } from "./graveyard-check.js";
import { init as i31 } from "./ground-check.js";
import "./scope.js";
import "./tools.js";

// ?beau=1 (or complet, leger, avant): the look under trial, loaded only when asked for, and before the world is built: a wait in the middle of it would shift its draws
const beau = new URLSearchParams(location.search).get("beau"), trial = beau === null ? null : await import("./look-panel.js");

// ?egouts=2: the new sewers under trial (world/sewers.js), the same way; they are built last, before the look
const deep = new URLSearchParams(location.search).get("egouts") === "2" ? await import("../world/sewers.js") : null;

export const dev = {
  sewers: deep?.init,
  look: trial ? () => trial.start(beau) : undefined,
  "fill-dossiers": i0,
  "feedback-checks": i1,
  "zone-check": i2,
  "pick-check": i3,
  "progress-reset": i4,
  "wear-emote-check": i5,
  "readability-check": i6,
  "shop-money": i7,
  "camera-test": i8,
  "room-test": i9,
  "arrival-check": i10,
  "station-view-check": i11,
  "camera-lift-test": i12,
  "door-test": i13,
  "emote-test": i14,
  "key-test": i15,
  "see-player-test": i16,
  "station-list": i17,
  "map-check": i18,
  "pet-flight-test": i19,
  "station-dump": i20,
  "threshold-test": i21,
  "shop-camera-test": i22,
  "shop-check": i23,
  "shop-hooks": i24,
  "bird-flight-test": i25,
  "access-test": i26,
  "coplanar-check": i27,
  "decor-check": i28,
  "terrain-check": i29,
  "graveyard-check": i30,
  "ground-check": i31,
};
