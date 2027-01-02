// What the game's server is made of, as one hash: an update that leaves it as it was doesn't restart the game (docs/self-hosting.md).
//   node scripts/fingerprint.ts [--list] [root of the repo]     (--list: each part with its own hash, to see what changed)
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { isBuiltin } from "node:module";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { parse, parseAllDocuments } from "yaml";

const ENTRY = "apps/game/src/main.ts";
/** What the bot sets up in the database for the game: its user's rights and the view it reads. */
const ROLE = "packages/db/src/game-role.ts";
const MIGRATIONS = "packages/db/migrations";

interface Manifest {
  name: string;
  type?: string;
  exports?: Record<string, unknown>;
}
interface Lock {
  importers: Record<string, { dependencies?: Record<string, { version: string }> }>;
  packages: Record<string, { resolution: unknown }>;
  snapshots: Record<string, { dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }>;
}
interface Compose {
  services: { game: { networks: string[] } };
  networks: Record<string, unknown>;
}

/** The modules a file loads once Node has dropped its types. What can't be read here stops the build rather than being missed. */
function importsOf(file: string, source: string): string[] {
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: true } });
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) found.push((node.moduleSpecifier as ts.StringLiteral).text);
    if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) {
      const [name] = node.arguments;
      if (!name || !ts.isStringLiteralLike(name)) throw new Error(`${file}: an import whose name is worked out can't be followed`);
      found.push(name.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, outputText, ts.ScriptTarget.ESNext));
  return found;
}

/** Each part of the server by name, with its content. */
export function serverParts(root: string): Map<string, string> {
  const read = (path: string) => readFileSync(join(root, path), "utf8");
  const parts = new Map<string, string>();
  const packages = new Map<string, { dir: string; manifest: Manifest }>();
  for (const folder of ["apps", "packages"]) {
    for (const name of readdirSync(join(root, folder))) {
      const dir = `${folder}/${name}`;
      if (!existsSync(join(root, dir, "package.json"))) continue;
      const manifest = JSON.parse(read(`${dir}/package.json`)) as Manifest;
      packages.set(manifest.name, { dir, manifest });
    }
  }
  const lock = parseAllDocuments(read("pnpm-lock.yaml"))
    .map((document) => document.toJS() as Lock)
    .find((document) => "apps/game" in document.importers);
  if (!lock) throw new Error("pnpm-lock.yaml: the game isn't in it");

  /** A package from npm with all it needs, each at the version and with the checksum of the lockfile. */
  const addDependency = (name: string, version: string) => {
    const key = version in lock.snapshots ? version : `${name}@${version}`;
    if (parts.has(`npm ${key}`)) return;
    const snapshot = lock.snapshots[key];
    const held = lock.packages[key.replace(/\(.*$/, "")];
    if (!snapshot || !held) throw new Error(`pnpm-lock.yaml: ${key} isn't in it`);
    parts.set(`npm ${key}`, JSON.stringify(held.resolution));
    for (const [other, its] of Object.entries({ ...snapshot.dependencies, ...snapshot.optionalDependencies })) addDependency(other, its);
  };

  const addFile = (path: string) => {
    if (parts.has(path)) return;
    const source = read(path);
    parts.set(path, source);
    const dir = path.split("/").slice(0, 2).join("/");
    parts.set(`type of ${dir}`, (JSON.parse(read(`${dir}/package.json`)) as Manifest).type ?? "");
    for (const wanted of importsOf(path, source)) {
      if (isBuiltin(wanted)) continue;
      if (wanted.startsWith(".")) {
        addFile(posix.join(posix.dirname(path), wanted));
        continue;
      }
      const name = wanted.split("/", wanted.startsWith("@") ? 2 : 1).join("/");
      const ours = packages.get(name);
      if (ours) {
        const target = ours.manifest.exports?.[`.${wanted.slice(name.length)}`];
        if (typeof target !== "string") throw new Error(`${path}: ${wanted} isn't exported as one file`);
        addFile(posix.join(ours.dir, target));
        continue;
      }
      const version = lock.importers[dir]?.dependencies?.[name]?.version;
      if (!version) throw new Error(`${path}: ${name} isn't a dependency of ${dir}`);
      addDependency(name, version);
    }
  };
  addFile(ENTRY);

  // The tables it asks for: a migration that changes one of them counts, one that only points at it doesn't.
  parts.set(ROLE, read(ROLE));
  const asked = [...parts].filter(([name]) => name.startsWith("packages/db/")).map(([, source]) => source).join("\n");
  const statements = readdirSync(join(root, MIGRATIONS))
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .flatMap((name) => read(`${MIGRATIONS}/${name}`).split("--> statement-breakpoint").map((sql, i) => ({ name: `${MIGRATIONS}/${name} #${String(i + 1)}`, sql: sql.trim() })));
  const tables = statements.flatMap(({ sql }) => /^CREATE TABLE (?:IF NOT EXISTS )?"(\w+)"/im.exec(sql)?.[1] ?? []).filter((table) => new RegExp(`\\b${table}\\b`).test(asked));
  const touches = new RegExp(`\\b(?:${tables.join("|")})`);
  for (const { name, sql } of statements) {
    if (tables.length && touches.test(sql.replace(/\bREFERENCES\s+(?:"?\w+"?\.)?"?\w+"?/gi, ""))) parts.set(name, sql);
  }

  // How it is built and run. The settings of its service are compared on the host, which alone knows its .env.
  for (const path of ["docker/game.Dockerfile", "pnpm-workspace.yaml"]) parts.set(path, read(path));
  const compose = parse(read("docker-compose.yml")) as Compose;
  for (const name of compose.services.game.networks) parts.set(`network ${name}`, JSON.stringify(compose.networks[name] ?? null));
  return parts;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

export function fingerprint(root: string): string {
  const lines = [...serverParts(root)].map(([name, content]) => `${name} ${sha256(content)}`);
  return sha256(lines.sort().join("\n"));
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const root = args.find((arg) => !arg.startsWith("--")) ?? fileURLToPath(new URL("../../..", import.meta.url));
  if (args.includes("--list")) for (const [name, content] of [...serverParts(root)].sort(([a], [b]) => (a < b ? -1 : 1))) console.log(sha256(content).slice(0, 12), name);
  else console.log(fingerprint(root));
}
