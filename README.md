<p align="center">
  <img src="assets/icon.svg" width="72" alt="magpie logo" />
</p>

<h1 align="center">magpie</h1>

<p align="center"><strong>You saved it. Now find it.</strong><br />Search, categorize and clean up your X bookmarks. Free and open source.</p>

<p align="center"><a href="https://getmagpie.io">getmagpie.io</a> · <a href="https://chromewebstore.google.com/detail/magpie/cmpjnlgenjgmbodjohafgnppddpbhcja">Chrome Web Store</a></p>

![The magpie dashboard: a sidebar with tags, folders and people, a list of bookmarks, and a preview of the selected post](docs/screenshot.png)

Bookmarking on X takes one tap, so the pile grows and nothing in it is ever seen again. magpie is a Chrome extension that pulls every bookmark into a fast dashboard where you can find a post in seconds, sort the pile with a few keystrokes and clear out what is dead. It reads your bookmarks from your own logged-in session and keeps them in your browser; nothing is sent to a server.

## Features

- **Sync** every bookmark and your X folders with one click.
- **Find** posts by text, link or `@handle`, and filter by media type or post date.
- **Tag** bookmarks one at a time or in bulk. Tags are yours and live alongside X folders.
- **Triage** the untagged inbox one post at a time with the keyboard.
- **Jump** anywhere with the command palette (`Cmd+K` or `Ctrl+K`).
- **Browse by person** to see everything you saved from one account.
- **Copy** a post, or a whole selection, as clean text to paste into a note or an AI assistant.
- **AI tagging** (optional): add your own Anthropic or OpenAI key and magpie sorts the untagged inbox into the tags you created, or suggests tags while you triage. AI tags are marked so you can review, keep or undo them.
- **Rediscover** older bookmarks you have probably forgotten.
- **Clean up** posts that were deleted or belong to suspended accounts, and remove bookmarks on X from inside magpie.

## Install

Install it from the [Chrome Web Store](https://chromewebstore.google.com/detail/magpie/cmpjnlgenjgmbodjohafgnppddpbhcja), click the magpie icon to open the dashboard, then **Sync from X** while logged in to X.

To build it yourself instead, you need [Bun](https://bun.sh):

```sh
git clone https://github.com/alvseven/magpie.git
cd magpie
bun install
bun run build
```

Then open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and select the `.output/chrome-mv3` folder. It is a hidden folder; on macOS press `Cmd+Shift+.` in the file picker to show it.

It works in Chrome and Chromium browsers such as Arc, Brave and Edge.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Cmd+K` / `Ctrl+K` | Search everything, jump to a tag, folder or person |
| `/` | Filter the current list |
| `↑` `↓` | Move through the list |
| `T` | Tag the open bookmark or the selection |
| `C` | Copy the open bookmark or the selection as text |
| `Shift`-click, `Cmd`-click | Select a range, add single rows |
| `Esc` | Close the preview or clear the selection |

In triage: `1`–`9` apply your most used tags, `N` adds a new one, `A` accepts the AI suggestion, `←` `→` move, `Backspace` marks a bookmark for removal.

## Privacy

- Bookmarks, tags and settings are stored in your browser's IndexedDB.
- magpie talks to X, using the session you are already logged in with.
- When something breaks, magpie sends an error report: the error, where in the code it happened, the magpie version and the browser. It never carries a bookmark, a tag or a key, and the command palette turns it off.
- AI tagging is off by default. If you add a key, the text of the posts being tagged, your tag names and a few example posts per tag go from your browser straight to the provider you chose. The key stays in your browser.
- There is no account and no analytics, and your bookmarks never reach a server of ours.

The full policy is in [PRIVACY.md](PRIVACY.md).

## How it works

magpie has no access to an official bookmarks API. A content script on `x.com` reads the responses X's own web client receives, and during a sync repeats the bookmark request page by page from a background tab.

| Path | Role |
| --- | --- |
| `src/entrypoints/interceptor.content.ts` | Runs in the page on x.com; reads bookmark responses and performs sync and removal |
| `src/entrypoints/bridge.content.ts` | Relays messages between the page and the extension |
| `src/entrypoints/background.ts` | Stores bookmarks, drives the sync tab |
| `src/entrypoints/dashboard` | The dashboard UI |
| `src/lib` | Response parser, database, filter logic and the optional AI tagging client |

Because it relies on X's internal web API, a change on X's side can break syncing until magpie is updated.

## Development

```sh
bun run dev        # WXT dev server with hot reload
bun test           # unit tests
bun run typecheck
bun run build      # production build in .output/chrome-mv3
```

Built with [WXT](https://wxt.dev), React, Tailwind CSS and Dexie.

### Secret scanning

magpie is public, so a key that gets committed is exposed the moment it is pushed. A pre-commit hook scans what you staged with [gitleaks](https://github.com/gitleaks/gitleaks) and refuses the commit if it finds a secret. CI runs the same scan on every pull request.

1. Install gitleaks: `brew install gitleaks` on macOS, or see its [install guide](https://github.com/gitleaks/gitleaks#installing).
2. Run `bun install`. It points git at the hooks in `.githooks`. If you install with `--ignore-scripts`, or git already uses another hooks folder, do it by hand: `git config --local core.hooksPath .githooks`.

The hook refuses the commit when it cannot find gitleaks. If that happens in a graphical git client, gitleaks is probably not on that client's `PATH`.

If something is flagged that is not a secret, add `gitleaks:allow` as a comment on that line. For a finding in a commit that is already in the history, add its fingerprint (printed by the scan) to a `.gitleaksignore` file.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)

magpie is an independent project and is not affiliated with X Corp.
