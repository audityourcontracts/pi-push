# pi-push

A [pi](https://shittycodingagent.ai) extension that adds a `/pipush` command — stages, commits, and pushes all local changes across every git repo under `~/.pi/agent/`.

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
2. Identifies repos with uncommitted changes or unpushed commits
3. Prompts for a commit message if any repos need committing
4. Runs `git add -A && git commit && git push` for each dirty repo
5. Reports a summary of what succeeded and what failed

Repos with no remote configured are skipped with a warning.
