/* ---------- the camera being tried: the views set by hand, place by place ----------
   One line a zone, the first that holds your feet. What it may say:
     id        its name · in(p, now): are these feet in it (now: it is the view already: hold a little wider, so that it does not come and go)
     yaw       from which side it looks: a number (0 from the south, π/2 from the east), a function of the feet, "free" (your hand's), or a list: the nearest
     turn      how far the hand turns it (0.6 rad if not said; "free" has no end), or [least, most]: no further on the side where a wall would hide you
     pitch, dist (its distance at the zoom you start with), fov
     air       [x0, y0, z0, x1, y1, z1], or a function of the focus: the camera never leaves that box. It is what keeps it out of walls: no search, no surprise
     eye(F, c) moves the camera's place itself (a rail, a corner), when a side and a distance are not enough
     stone     a room seen after it or before it is on the other side of the ground: the one place for a cut
     orbit     the keys held turn with it: for a stair that winds
   Places add theirs with view(): nothing here knows a place that is not built. */
export const VIEWS = [];
export const view = (...l) => void VIEWS.push(...l);
