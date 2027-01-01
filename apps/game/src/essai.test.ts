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
  *" up "*) cp local container; [ ! -e broken ] || exit 1 ;;
  *" down") rm -f container ;;
  *" ps "*) if [ -e container ]; then echo c1; fi ;;
  "image inspect"*) if [ "\${@: -1}" = img:essai ]; then cat local 2>/dev/null; else echo "\${@: -1}" | sed s/^id-//; fi ;;
  "info"*) cat limits 2>/dev/null || echo "true true true" ;;
  "inspect"*Running*) [ -e crashed ] && echo false || echo true ;;
  "inspect"*RestartCount*) echo 3 ;;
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
    const looks = /^docker (inspect|image inspect|network inspect|info) |^git ls-remote /;
    const changes = calls.filter((call) => !looks.test(call) && !call.startsWith(mine));
    // Outside its own project it only removes the trial's images: the one replaced, then the last.
    expect(changes).toEqual([`docker image rm id-${A}`, "docker image rm img:essai"]);
  });

  it("leaves no image behind when it doesn't hold", () => {
    writeFileSync(at("branch"), A);
    writeFileSync(at("remote"), A);
    run("update");
    // The next one doesn't start: neither it nor the one it replaced stays.
    writeFileSync(at("branch"), B);
    writeFileSync(at("remote"), B);
    writeFileSync(at("broken"), "");
    expect(run("update").filter((call) => call.startsWith("docker image rm")).sort()).toEqual([`docker image rm id-${A}`, `docker image rm id-${B}`, "docker image rm img:essai"]);
    expect(existsSync(at("container"))).toBe(false);
    expect(run("update").filter((call) => / (pull|up) /.test(`${call} `))).toEqual([]);

    // One that starts, then keeps crashing.
    rmSync(at("broken"));
    run("on");
    writeFileSync(at("crashed"), "");
    const calls = run("update");
    expect(calls).toContain(`docker image rm id-${B}`);
    expect(calls.filter((call) => call.includes(" up "))).toEqual([]);
  });

  it("never starts with the real game's secret, nor says what it is", () => {
    writeFileSync(at("branch"), A);
    writeFileSync(at("remote"), A);
    const secret = "s".repeat(32);
    for (const [real, trial] of [[secret, secret], [`"${secret}"`, secret], [secret, `'${secret}' `], [`${secret}\r`, secret]]) {
      writeFileSync(at(".env"), `GAME_SECRET=${real}\nGAME_TRIAL_SECRET=${trial}\n`);
      expect(run("update").filter((call) => / (pull|up) /.test(`${call} `)), `${real} ${trial}`).toEqual([]);
    }
    expect(readFileSync(at("archive-9-essai.log"), "utf8")).toContain("same secret");
    expect(readFileSync(at("archive-9-essai.log"), "utf8")).not.toContain("ssss");
    writeFileSync(at(".env"), `GAME_SECRET=${secret}\nGAME_TRIAL_SECRET=${"t".repeat(32)}\n`);
    expect(run("update").some((call) => call.includes(" up "))).toBe(true);
  });

  it("only starts where Docker can hold it to its limits", () => {
    writeFileSync(at("branch"), A);
    writeFileSync(at("remote"), A);
    for (const limits of ["true true false", "true false true", ""]) {
      writeFileSync(at("limits"), limits);
      expect(run("update").filter((call) => call.includes(" up ")), limits).toEqual([]);
    }
    expect(readFileSync(at("archive-9-essai.log"), "utf8")).toContain("memory, processes and processor");
    const compose = read("docker/essai.compose.yml");
    for (const limit of ["mem_limit: 128m", "memswap_limit: 128m", "cpus: 0.5", "pids_limit: 64", "max-size: 1m", 'max-file: "2"']) expect(compose, limit).toContain(limit);
  });

  it("is the only service of its compose file, and production's doesn't know it", () => {
    expect(read("docker/essai.compose.yml").match(/^ {2}[\w-]+:$/gm)).toEqual(["  game-essai:", "  essai:"]);
    expect(read("docker-compose.yml")).not.toMatch(/^ {2}game-essai:/m);
  });

  it("leaves the real game a way out of its own, shared with no other service", () => {
    const compose = read("docker-compose.yml");
    const networks = [...compose.matchAll(/^ {4}networks: \[(.*)\]$/gm)].map((match) => (match[1] ?? "").split(", "));
    expect(networks.filter((list) => list.includes("game-out"))).toEqual([["game", "db", "game-out"]]);
    expect(compose).toMatch(/^ {2}game-out:\n(?! {4})/m);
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
