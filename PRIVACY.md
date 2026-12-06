# Privacy policy

Last updated: December 6, 2026

magpie is a browser extension that organizes your X bookmarks. It is built so that your data stays in your browser. The one exception is the optional AI tagging described below, which you have to turn on yourself.

## What magpie stores

magpie stores the following in your browser's local storage (IndexedDB):

- Your X bookmarks: the post text, author name, handle and avatar address, media and link addresses, post statistics and dates.
- The names of your X bookmark folders and which bookmarks are in them.
- The tags you create in magpie.
- The time and status of your last sync.
- If you turn on AI tagging: your API key, the provider and model you chose, and which tags were applied by AI.

## What magpie does not do

- It does not send your bookmarks, tags or any other data to the developer.
- It does not send them to any third party, unless you turn on AI tagging.
- It has no account system, no analytics, no advertising and no tracking.
- It never sees your X password and does not read your direct messages.
- It does not store your session cookies or send them anywhere other than x.com.
- It does not read any website other than x.com.

## How magpie talks to X

To read and remove bookmarks, magpie makes requests to x.com from your browser, using the session you are already logged in with. These are the same kind of requests the X website makes. Images and videos shown in magpie are loaded directly from X's servers.

## Optional AI tagging

AI tagging is off unless you turn it on by adding your own API key for Anthropic or OpenAI. When you run it, magpie sends the following from your browser straight to the provider you chose:

- For each post being tagged: the author's handle, the post text, the text of a quoted post, and the domains of its links.
- The names of your tags, with short excerpts of a few posts you tagged yourself, as examples of what each tag means.

Images and videos are not sent. Nothing passes through the developer, and the provider handles what it receives under its own terms and privacy policy. Your API key is stored in your browser's local storage, without encryption, and is sent only to that provider. Anyone with access to your computer could read it, so use a key made only for magpie that you can revoke. Removing the key in magpie turns the feature off.

## Deleting your data

Removing the extension deletes everything magpie has stored. Your bookmarks on X are not affected, except for bookmarks you chose to remove from inside magpie.

## Changes

If this policy changes, the new version will be published in this file with a new date.

## Contact

Questions about this policy can be raised as an issue at https://github.com/alvseven/magpie/issues.
