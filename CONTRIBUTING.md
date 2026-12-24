# Contributing to magpie

Thanks for helping. Bug reports, fixes and small improvements are all welcome.

## Reporting a problem

Open an issue and include:

- What you did and what happened instead.
- Your browser and its version.
- For sync problems, the message shown under "Sync from X" in the sidebar.

Sync breaks when X changes its website, so "sync stopped working" reports are useful even without any other detail. Please do not paste your bookmarks, cookies or anything from your X session into an issue.

## Making a change

```sh
bun install
bun run dev
```

`bun run dev` opens a browser with the extension loaded and reloads it as you edit. Before opening a pull request, run:

```sh
bun run lint
bun run typecheck
bun test
```

A few things to keep in mind:

- Keep pull requests small and focused on one thing.
- For anything larger than a fix, open an issue first so we can agree on the approach.
- magpie stores everything locally. Changes that send user data anywhere will not be merged. `tests/outbound.test.ts` builds the extension and fails when the generated manifest changes, or when a file under `src/` or `public/` names a new host or imports a new package.
- New parser or filter behaviour should come with a test in `tests/`.
- Commits are scanned for secrets by a pre-commit hook, which needs gitleaks. See "Secret scanning" in the [README](README.md).

## Where things live

See "How it works" in the [README](README.md).
