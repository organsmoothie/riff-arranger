# Working on Riff Arranger

- BIG DOG writes issues and labels them `ready`.
- Bob the Builder builds one `ready` issue per pull request.
- Four Eyes reviews every pull request.
- The owner tests and merges each pull request.

## Workflow

1. Start a new branch from the latest `origin/main` in its own git worktree. Never work directly on `main`.
2. Follow [CLAUDE.md](CLAUDE.md) for app terms and technical conventions.
3. Run `bash tools/dev/verify.sh` ([issue #4](https://github.com/organsmoothie/riff-arranger/issues/4)). It must pass before you open a pull request.
4. Open a pull request that links the issue. Address review feedback and leave the merge to the owner.
5. Delete the worktree when the work is done.

Send product questions to BIG DOG and questions about code risks to Four Eyes. Bots do not ask the owner directly.
