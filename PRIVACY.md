# Privacy policy

Last updated: December 30, 2026

magpie is a browser extension that organizes your X bookmarks. It is built so that your data stays in your browser. There are two exceptions, both described below: error reports, which carry none of your bookmarks and can be turned off, and optional AI tagging, which you have to turn on yourself.

## What magpie stores

magpie stores the following in your browser's local storage (IndexedDB):

- Your X bookmarks: the post text, author name, handle and avatar address, media and link addresses, post statistics and dates.
- The names of your X bookmark folders and which bookmarks are in them.
- The tags you create in magpie.
- The time and status of your last sync.
- A random identifier used in error reports, and a list of the errors already reported in the last day.
- If you turn on AI tagging: your API key, the provider and model you chose, and which tags were applied by AI.

## What magpie does not do

- It does not send your bookmarks, tags or anything else you saved or wrote to the developer.
- It does not send them to any third party, unless you turn on AI tagging.
- It has no account system, no analytics, no advertising and no tracking of what you do.
- It never sees your X password and does not read your direct messages.
- It does not store your session cookies or send them anywhere other than x.com.
- It does not read any website other than x.com.

## How magpie talks to X

To read and remove bookmarks, magpie makes requests to x.com from your browser, using the session you are already logged in with. These are the same kind of requests the X website makes. Images and videos shown in magpie are loaded directly from X's servers.

## Error reports

When something in magpie breaks, for example when X changes its site and a sync fails, magpie sends a short report so the problem can be found and fixed. A report contains:

- The kind of error and its message. Before it leaves your browser, magpie removes anything in quotes, web addresses, handles, email addresses, long numbers and anything that looks like a key.
- Where in magpie's code the error happened.
- The magpie version, and the name and major version of your browser.
- A random identifier that magpie creates for your installation. It is used only to count how many installations hit the same error, and it is not linked to your X account.

A report never contains your bookmarks, tags, folders, API key, X handle or cookies. Reports go to PostHog, an error tracking service used by the developer. Like any server, it sees the IP address a report comes from.

The same error is reported at most once a day, and no more than twenty reports are sent in a day. To turn reports off, open the command palette and choose “Turn off error reports”.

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
