import { randomUUID } from "node:crypto";
import { screenLine, writeChangelog, writeScreenLines, type AiRuntime, type UsageRecord } from "@archive-9/ai";
import { checkItemType, commitPrefix, commitTouches, isHiddenCommit, nextSiteVersion, VERSION_FLOOR, versionBelow, versionName, type ReleaseCommit, type ReleaseKind } from "@archive-9/core";
import { latestReleases, recordAiUsage, saveRelease, type Database, type ReleaseItem } from "@archive-9/db";
import { during, type AtWork } from "./at-work.ts";
import type { Logger } from "./logger.ts";

const MAX_COMMITS = 20;

interface GitHubCommit {
  sha: string;
  commit: { message: string };
  files?: { filename: string }[];
}

async function github<T>(repo: string, path: string): Promise<T> {
  const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    headers: { accept: "application/vnd.github+json", "user-agent": "archive-9-bot" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`GitHub ${String(response.status)} on ${path}`);
  return (await response.json()) as T;
}

/** The commits between two versions, oldest first, each with the files it touched. */
async function commitsBetween(repo: string, from: string | null, to: string): Promise<ReleaseCommit[]> {
  const list = from
    ? (await github<{ commits: GitHubCommit[] }>(repo, `/compare/${from}...${to}`)).commits.slice(-MAX_COMMITS)
    : [await github<GitHubCommit>(repo, `/commits/${to}`)];
  const commits: ReleaseCommit[] = [];
  for (const c of list) {
    const full = c.files ? c : await github<GitHubCommit>(repo, `/commits/${c.sha}`);
    const [title = "", ...rest] = c.commit.message.split("\n");
    commits.push({ sha: c.sha, title: title.trim(), body: rest.join("\n").trim(), files: (full.files ?? []).map((f) => f.filename) });
  }
  return commits;
}

/**
 * Writes the changelog of the version that just started, once: what changed in the bot
 * and, when the site moved too, its new number. GitHub is only read here; the site reads
 * the result from the database. `onRelease` hears of it once, when the notes are written.
 */
export async function recordRelease(deps: { db: Database; ai: AiRuntime; log: Logger; repo: string; sha: string; atWork?: AtWork; onRelease?: (release: { label: string; items: string[] }) => Promise<void> }): Promise<void> {
  const { db, ai, log, repo, sha } = deps;
  if (!/^[0-9a-f]{40}$/i.test(sha)) return;
  const [core] = await latestReleases(db, "core", 1);
  if (core?.sha === sha) return;
  const [site] = await latestReleases(db, "site", 1);
  const [screenRelease] = await latestReleases(db, "screen", 1);
  const commits = (await commitsBetween(repo, core?.sha ?? null, sha)).filter((c) => !isHiddenCommit(c.title));

  const coreCommits = commits.filter((c) => commitTouches(c.files).has("core"));
  const siteCommits = commits.filter((c) => commitTouches(c.files).has("site"));
  const directCommits = commits.filter((c) => commitTouches(c.files).has("screen"));
  // A side under its floor is renumbered now, even with nothing new.
  const siteRaised = !!site && versionBelow(site.label, VERSION_FLOOR.site);
  const directRaised = !!screenRelease && versionBelow(screenRelease.label, VERSION_FLOOR.screen);
  const withSite = siteCommits.length > 0 || !site || siteRaised;
  // Le direct has its own numbers since it left the site's notes.
  const withDirect = directCommits.length > 0 || !screenRelease || directRaised;
  const floor = (label: string, min: string) => (versionBelow(label, min) ? min : label);
  const siteLabel = floor(nextSiteVersion(site?.label ?? null, siteCommits.map((c) => c.title)), VERSION_FLOOR.site);
  const directLabel = floor(nextSiteVersion(screenRelease?.label ?? null, directCommits.map((c) => c.title)), VERSION_FLOOR.screen);
  const coreLabel = versionName(sha) ?? sha.slice(0, 7);
  const none = { value: null, usage: [] as UsageRecord[] };
  // Lines written so far, so a commit shared by two sides is told once.
  const written: { side: ReleaseKind; sha: string; text: string }[] = [];
  const changelog = async (kind: ReleaseKind, label: string, own: ReleaseCommit[]) => {
    if (!own.length) return none;
    // A commit that touched both sides comes with only this side's files, so each changelog keeps its own part.
    const commitsForSide = own.map((c) => ({ ...c, files: c.files.filter((f) => commitTouches([f]).has(kind)), elsewhere: commitTouches(c.files).size > 1 }));
    const shared = new Set(commitsForSide.filter((c) => c.elsewhere).map((c) => c.sha.slice(0, 7)));
    const outcome = await writeChangelog(ai, { kind, label, commits: commitsForSide, already: written.filter((l) => shared.has(l.sha)) });
    for (const i of outcome.value?.items ?? []) written.push({ side: kind, sha: i.sha, text: i.text });
    return outcome;
  };
  // One side after the other, the site first; le direct's lines meanwhile, as le direct waits for this version to wake up.
  const sides = (async () => {
    const siteLog = withSite ? await changelog("site", siteLabel, siteCommits) : none;
    const directLog = withDirect ? await changelog("screen", directLabel, directCommits) : none;
    const coreLog = await changelog("core", coreLabel, coreCommits);
    return { siteLog, directLog, coreLog };
  })();
  const [screen, { siteLog, coreLog, directLog }] = await during(deps.atWork, { unit: 8, kind: "changelog" }, () => Promise.all([commits.length ? writeScreenLines(ai, commits) : Promise.resolve(none), sides]));
  const usage = (outcome: { usage: UsageRecord[] }, detail: string) =>
    recordAiUsage(db, outcome.usage.map((u) => ({ ...u, runId: randomUUID(), detail })));
  await usage(screen, `screen lines ${sha.slice(0, 7)}`);
  await usage(siteLog, `changelog site ${siteLabel}`);
  await usage(coreLog, `changelog core ${coreLabel}`);
  await usage(directLog, `changelog screen ${directLabel}`);

  const save = async (kind: ReleaseKind, label: string, own: ReleaseCommit[], log: typeof coreLog, screenLines?: (items: ReleaseItem[]) => string[]) => {
    const items: ReleaseItem[] = log.value?.items.length ? log.value.items : own.map((c) => ({ text: c.title, sha: c.sha.slice(0, 7), type: checkItemType(commitPrefix(c.title), "new") }));
    await saveRelease(db, {
      kind,
      label,
      sha,
      previousSha: kind === "core" ? (core?.sha ?? null) : kind === "site" ? (site?.sha ?? null) : (screenRelease?.sha ?? null),
      comment: log.value?.comment ?? (own.length ? null : "Rien de neuf de ce côté."),
      items,
      commits: own.map((c) => ({ sha: c.sha, title: c.title })),
      screenLines: screenLines?.(items),
    });
    return items;
  };

  // The site goes first: when the model gives no lines, the core's fall back on both changelogs.
  const siteItems = withSite ? await save("site", siteLabel, siteCommits, siteLog) : [];
  const directItems = withDirect ? await save("screen", directLabel, directCommits, directLog) : [];
  const coreItems = await save("core", coreLabel, coreCommits, coreLog, (items) =>
    screen.value?.length ? screen.value : [...(coreCommits.length ? items : []), ...(siteCommits.length ? siteItems : []), ...(directCommits.length ? directItems : [])].map((i) => screenLine(i.text)).filter(Boolean).slice(0, 3),
  );
  log.info({ core: coreCommits.length, site: siteCommits.length, screen: directCommits.length }, "release recorded");
  const items = [...(coreCommits.length ? coreItems : []), ...(siteCommits.length ? siteItems : []), ...(directCommits.length ? directItems : [])].map((i) => i.text);
  await deps.onRelease?.({ label: coreLabel, items });
}
