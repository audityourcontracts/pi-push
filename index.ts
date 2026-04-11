/**
 * pi-push — /pipush command
 *
 * Stages, commits, and pushes all local changes across every git repo
 * found under ~/.pi/agent/ (installed packages, extensions, skills) that
 * you own (filtered by GitHub account in remote URL).
 *
 * Usage:
 *   /pipush                    — prompts for a commit message if needed
 *   /pipush chore: sync tools  — uses the supplied message directly
 */

import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** GitHub usernames/orgs that you own — repos with these in their remote URL will be pushed */
const OWNED_GITHUB_ACCOUNTS = ["audityourcontracts", "michael-pi-extensions"];

/** Recursively find git repo roots. Stops descent at .git dirs and node_modules. */
function findGitRepos(root: string, maxDepth = 8): string[] {
  const repos: string[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > maxDepth || !existsSync(dir)) return;
    if (existsSync(join(dir, ".git"))) {
      repos.push(dir);
      return; // don't recurse into sub-repos
    }
    try {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules")
          walk(join(dir, entry.name), depth + 1);
      }
    } catch { /* ignore permission errors */ }
  };
  walk(root, 0);
  return repos;
}

export default function (pi: ExtensionAPI) {
  pi.registerCommand("pipush", {
    description: "Stage, commit, and push all local changes in ~/.pi/agent git repos you own",
    handler: async (args, ctx) => {
      const agentDir = join(homedir(), ".pi", "agent");
      ctx.ui.setStatus("pipush", "Scanning…");

      const repos = findGitRepos(agentDir);

      if (repos.length === 0) {
        ctx.ui.setStatus("pipush", undefined);
        ctx.ui.notify("No git repos found under ~/.pi/agent/", "warning");
        return;
      }

      type RepoInfo = {
        path: string;
        label: string;
        hasRemote: boolean;
        hasUncommitted: boolean;
        hasUnpushed: boolean;
      };

      const dirty: RepoInfo[] = [];
      const skipped: string[] = [];

      for (const path of repos) {
        const label = path.replace(agentDir + "/", "");

        const remote = await pi.exec("git", ["-C", path, "remote"]);
        const hasRemote = remote.stdout.trim().length > 0;

        // Check if this repo belongs to you (by checking remote URL against owned accounts)
        if (hasRemote) {
          const remoteUrl = await pi.exec("git", ["-C", path, "remote", "get-url", "origin"]);
          const url = remoteUrl.stdout.trim().toLowerCase();
          // Check if URL contains any owned account name
          const isOwned = OWNED_GITHUB_ACCOUNTS.some(account =>
            url.includes(`/${account.toLowerCase()}/`) ||
            url.includes(`:${account.toLowerCase()}/`) ||
            url.includes(`/${account.toLowerCase()}.`)
          );
          if (!isOwned) {
            skipped.push(label);
            continue; // Skip repos you don't own
          }
        }

        const status = await pi.exec("git", ["-C", path, "status", "--short"]);
        const hasUncommitted = status.stdout.trim().length > 0;

        let hasUnpushed = false;
        if (hasRemote) {
          const rev = await pi.exec("git", ["-C", path, "rev-list", "--count", "@{u}..HEAD"]);
          if (!rev.stderr.trim())
            hasUnpushed = parseInt(rev.stdout.trim() || "0", 10) > 0;
        }

        if (hasUncommitted || hasUnpushed)
          dirty.push({ path, label, hasRemote, hasUncommitted, hasUnpushed });
      }

      ctx.ui.setStatus("pipush", undefined);

      if (skipped.length > 0) {
        ctx.ui.notify(`Skipped ${skipped.length} non-owned repo(s): ${skipped.join(", ")}`, "info");
      }

      if (dirty.length === 0) {
        ctx.ui.notify("All repos clean and up to date ✓", "success");
        return;
      }

      // Prompt for commit message if any repos have uncommitted changes
      const needCommit = dirty.filter(r => r.hasUncommitted);
      let message = args.trim();

      if (needCommit.length > 0 && !message) {
        message = (await ctx.ui.input(
          "Commit message",
          `${needCommit.length} repo(s) have uncommitted changes`,
        )) ?? "";

        if (!message.trim()) {
          ctx.ui.notify("Aborted — no commit message provided", "warning");
          return;
        }
      }

      // Stage → commit → push each dirty repo
      let ok = 0, fail = 0;
      const errors: string[] = [];

      for (const repo of dirty) {
        ctx.ui.setStatus("pipush", `Pushing ${repo.label}…`);

        if (!repo.hasRemote) {
          errors.push(`${repo.label}: no remote configured`);
          fail++;
          continue;
        }

        if (repo.hasUncommitted) {
          const add = await pi.exec("git", ["-C", repo.path, "add", "-A"]);
          if (add.code !== 0) {
            errors.push(`${repo.label}: git add failed — ${add.stderr.trim()}`);
            fail++;
            continue;
          }

          const commit = await pi.exec("git", [
            "-C", repo.path,
            "-c", "commit.gpgsign=false",
            "commit", "-m", message,
          ]);
          if (commit.code !== 0) {
            errors.push(`${repo.label}: commit failed — ${commit.stderr.trim()}`);
            fail++;
            continue;
          }
        }

        const push = await pi.exec("git", ["-C", repo.path, "push"]);
        if (push.code !== 0) {
          errors.push(`${repo.label}: push failed — ${push.stderr.trim()}`);
          fail++;
          continue;
        }

        ok++;
      }

      ctx.ui.setStatus("pipush", undefined);

      if (fail === 0) {
        ctx.ui.notify(`✓ Pushed ${ok} repo(s)`, "success");
      } else {
        ctx.ui.notify(
          [`✓ ${ok} pushed  ✗ ${fail} failed`, ...errors].join("\n"),
          "error",
        );
      }
    },
  });
}