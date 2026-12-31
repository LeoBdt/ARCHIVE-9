// The camera of tight places (a trial: tight.js, loaded by trial/trials/camera.ts). Off, every one of these is null and the camera is the usual one.
//   short: every turn goes the shortest way round (rule 10's own and the walls') · on: tight.js looks for the view, the walls no longer turn it
//   follow(dt): turns the camera in a room, instead of rule 10 (roomFollow) · wish(r, wish): the distance asked in a room · rise: what is added to your pitch there
//   busy(): a door's glide has the camera · hand(): you turned it yourself, the walls' rules are back · rail(): a passage with two views, its ends
//   floor(a, ray, lim): stopped by the steps too · beside(a, ray): what you stand against, and that the ray does not go into
export const TIGHT = { on: false, short: false, follow: null, wish: null, rise: 0, busy: null, hand: null, rail: null, floor: null, beside: null };
