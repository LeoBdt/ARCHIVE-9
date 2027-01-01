import { describe, expect, it } from "vitest";
import { ARRIVAL } from "@archive-9/game-protocol/rules";
import * as plan from "../game/world/ruins-plan.js";
import { Courses } from "../../courses.ts";

const { END, LEDGES } = plan as unknown as { END: number; LEDGES: [x: number, z: number, y: number][] };

const at = (i: number) => {
  const [x, z, y] = LEDGES[i] ?? [0, 0, 0];
  return { x, y, z, heading: 0, motion: "still" as const };
};
const START = { t: "course", id: "ruines", at: "start", falls: 0 } as const;
const STOP = { t: "course", id: "ruines", at: "end", falls: 2 } as const;
const who = (name: string, pose: ReturnType<typeof at>) => ({ memberId: name, name, pose });

describe("the last one to finish a course", () => {
  it("is known to all, with the server's own time, until someone starts again", () => {
    const courses = new Courses();
    expect(courses.known()).toEqual([]);
    expect(courses.hear(who("Lou", at(1)), START, 1_000)).toEqual({ t: "course", id: "ruines", by: null });
    const by = { name: "Lou", falls: 2, seconds: 83.4 };
    expect(courses.hear(who("Lou", at(END)), STOP, 84_400)).toEqual({ t: "course", id: "ruines", by });
    expect(courses.known()).toEqual([{ t: "course", id: "ruines", by }]);
    courses.hear(who("Nico", at(1)), START, 90_000);
    expect(courses.known()).toEqual([{ t: "course", id: "ruines", by: null }]);
  });

  it("must have started, and stand where they say", () => {
    const courses = new Courses();
    expect(courses.hear(who("Lou", at(END)), STOP, 0)).toBeNull();
    expect(courses.hear(who("Lou", { ...ARRIVAL, heading: 0, motion: "still" }), START, 0)).toBeNull();
    courses.hear(who("Lou", at(1)), START, 0);
    expect(courses.hear(who("Lou", at(13)), STOP, 9_000)).toBeNull();
    expect(courses.hear(who("Nico", at(END)), STOP, 9_000)).toBeNull();
    // The first stones, the second, and anywhere by the altar.
    for (const i of [0, 1]) expect(courses.hear(who("Lou", at(i)), START, 0)).not.toBeNull();
  });
});
