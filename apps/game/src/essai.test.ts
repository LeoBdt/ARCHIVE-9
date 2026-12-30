import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

// Sending a version to /jeu-essai builds one image and replaces one container. This runs docker/essai.sh with
// stand-ins for the host's commands, and reads back everything it asked them.
const root = fileURLToPath(new URL("../../..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");
const [A, B] = ["a".repeat(40), "b".repeat(40)];

/** Files stand for the host: `branch` on GitHub, `remote` published, `local` pulled, `container` running. */
const DOCKER = `#!/bin/bash
echo "docker $*" >> calls
case "$*" in
  *"config --images") echo img:essai ;;
  *" pull -q") cp remote local ;;
  *" up "*) cp local container ;;
  *" down") rm -f container ;;
  *" ps "*) if [ -e container ]; then echo c1; fi ;;
  "image inspect"*) if [ "\${@: -1}" = img:essai ]; then cat local 2>/dev/null; else echo "\${@: -1}" | sed s/^id-//; fi ;;
  "inspect"*Running*) echo true ;;
  "inspect"*Image*) echo "id-$(cat container)" ;;
esac
exit 0
`;
const GIT = `#!/bin/bash
echo "git $*" >> calls
[ -e branch ] || exit 2
echo "$(cat branch) refs/heads/essai"
`;

let host: string;
const at = (name: string) => join(host, name);
const run = (command: string) => {
  rmSync(at("calls"), { force: true });
  execFileSync("bash", [at("docker/essai.sh"), command], { env: { PATH: `${at("bin")}:${process.env.PATH ?? ""}`, HOME: host, XDG_RUNTIME_DIR: host } });
  return readFileSync(at("calls"), "utf8").trim().split("\n");
};

beforeEach(() => {
  host = mkdtempSync(join(tmpdir(), "a9-essai-"));
  mkdirSync(at("bin"));
  mkdirSync(at("docker"));
  copyFileSync(join(root, "docker/essai.sh"), at("docker/essai.sh"));
  writeFileSync(at(".env"), `GAME_TRIAL_SECRET=${"t".repeat(32)}\n`);
  const commands = { docker: DOCKER, git: GIT, flock: "#!/bin/bash\n", timeout: '#!/bin/bash\nshift\nexec "$@"\n', awk: "#!/bin/bash\necho 900\n" };
  for (const [name, text] of Object.entries(commands)) {
    writeFileSync(at(`bin/${name}`), text);
    chmodSync(at(`bin/${name}`), 0o755);
  }
});

describe("a version sent to the trial", () => {
  it("replaces its own container and asks nothing of production", () => {
    const calls: string[] = [];
    writeFileSync(at("branch"), A);
    writeFileSync(at("remote"), A);
    calls.push(...run("update"));
    expect(readFileSync(at("container"), "utf8")).toBe(A);

    // Another push: the one before stays until GitHub has built this one.
    writeFileSync(at("branch"), B);
    calls.push(...run("update"));
    expect(readFileSync(at("container"), "utf8")).toBe(A);
    writeFileSync(at("remote"), B);
    calls.push(...run("update"));
    expect(readFileSync(at("container"), "utf8")).toBe(B);
    // Up to date: it only looks.
    expect(run("update").filter((call) => / (pull|up|down|rm) ?/.test(call))).toEqual([]);

    rmSync(at("branch"));
    calls.push(...run("update"));
    expect(existsSync(at("container"))).toBe(false);

    const mine = "docker compose --env-file .env -p archive-9-essai -f docker/essai.compose.yml ";
    const looks = /^docker (inspect|image inspect|network inspect) |^git ls-remote /;
    const changes = calls.filter((call) => !looks.test(call) && !call.startsWith(mine));
    // Outside its own project it only removes the trial's images: the one replaced, then the last.
    expect(changes).toEqual([`docker image rm id-${A}`, "docker image rm img:essai"]);
  });

  it("is the only service of its compose file, and production's doesn't know it", () => {
    expect(read("docker/essai.compose.yml").match(/^ {2}[\w-]+:$/gm)).toEqual(["  game-essai:", "  essai:"]);
    expect(read("docker-compose.yml")).not.toMatch(/^ {2}game-essai:/m);
  });

  it("is built by its own workflow, and never by production's", () => {
    const [ours, theirs] = [read(".github/workflows/essai.yml"), read(".github/workflows/ci.yml")];
    expect(theirs).toContain("on:\n  push:\n    branches: [main]\n  pull_request:\n");
    expect(ours).toContain("on:\n  push:\n    branches: [essai]\n\n");
    expect(ours.match(/file: .*/g)).toEqual(["file: docker/essai.Dockerfile"]);
    expect(ours.match(/ghcr\.io\/.*/g)).toEqual(["ghcr.io/${{ github.repository_owner }}/archive-9-game:essai"]);
    expect(ours).not.toMatch(/push: true|:latest/);
  });
});
