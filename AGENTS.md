# Working on Riff Arranger

See [CLAUDE.md](CLAUDE.md) for app terms, design rules and technical conventions.

1. Fetch the latest `origin/main` and create a new branch in its own Git worktree. Never work directly on `main`.
2. Run `bash tools/dev/verify.sh` ([issue #4](https://github.com/organsmoothie/riff-arranger/issues/4)) from the repository root. It must pass before you open a pull request.
3. Push the branch and open a pull request linking the issue. Address review feedback. The owner tests and merges the pull request.
4. Remove the worktree when the work is done.
