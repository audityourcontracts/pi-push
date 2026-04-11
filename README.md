# pi-push

A [pi](https://shittycodingagent.ai) extension that adds a `/pipush` command — stages, commits, and pushes all local changes across every git repo under `~/.pi/agent/` that you own.

## Install

```bash
pi install git:github.com/audityourcontracts/pi-push
```

## Usage

```
/pipush                      # prompts for a commit message if needed
/pipush chore: sync tools    # uses the supplied message directly
```

The command:
1. Scans all git repos under `~/.pi/agent/` (installed packages, extensions, skills)
2. **Filters to only repos you own** (based on GitHub account in remote URL)
3. Identifies repos with uncommitted changes or unpushed commits
4. Prompts for a commit message if any repos need committing
5. Runs `git add -A && git commit && git push` for each dirty repo
6. Reports a summary of what succeeded and what failed

## Ownership Filtering

Only repos whose remote URL contains one of your GitHub accounts will be pushed. This prevents accidentally pushing changes to repos you've cloned but don't own.

Owned accounts are configured in `index.ts`:
```typescript
const OWNED_GITHUB_ACCOUNTS = ["audityourcontracts", "michael-pi-extensions"];
```

Repos without remotes (local-only) are always included. Repos with remotes that don't match any owned account are skipped with an info notification.

Repos with no remote configured are skipped with a warning.