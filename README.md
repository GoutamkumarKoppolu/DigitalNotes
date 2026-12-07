# InkVault

A free, open-source, privacy-first whiteboard for notes, diagrams and system designs. It runs
entirely in your browser. There is no account to create, and no server keeps your work.

## What you can do

- **Workspaces and pages.** Group your boards by subject or project, tag pages, and filter by tag.
- **Draw.** An infinite canvas with hand-drawn style shapes, plus about 120 ready-made shapes:
  flowchart symbols, and system-design parts such as load balancers, databases, queues, caches,
  CDNs and services. Insert any of them by name with `Ctrl+K`.
- **Templates.** Start from a flowchart, a system design, a sequence diagram, a mind map and more.
- **Mermaid and auto-layout.** Paste Mermaid text to get a diagram; tidy a messy diagram top-down
  or left-to-right.
- **Images.** Paste or drop screenshots and photos. Location and camera data are removed, and you
  can black out parts of an image before you share it. Text in images is read on your device so
  you can search it.
- **Notes.** Each page has a Markdown notes panel with checklists and code highlighting.
- **Search.** Search every page's titles, notes, canvas text and image text with `Ctrl+Shift+F`.
- **Links and presenting.** Link pages to each other and see backlinks. Present frames as slides
  with a laser pointer.
- **Export and import.** PNG, SVG, PDF, `.excalidraw` and a whole-workspace `.zip`.
- **Works offline** after your first visit. Install it as an app from your browser's menu.

Press `?` in the app for all keyboard shortcuts.

## Your data

Your boards are saved in this browser (IndexedDB). Clearing your browser's site data deletes
them, so keep a copy:

- **Export** a workspace as a `.zip` from time to time, or
- **Save to GitHub** (optional). Connect your GitHub account and pick a repo. The app can see
  only the repos you choose, and writes only inside its own folders there. Each save is one
  commit, so you get history and can open your work on another device. If a page changed on
  both devices, you choose which version to keep.

You never need GitHub to use the whiteboard.

## Privacy

- No database and no user accounts.
- The only server code exchanges a GitHub login code for a token. It stores nothing and logs
  nothing.
- No analytics, no tracking, no cookies except the GitHub login cookie.
- The app talks only to its own site and, if you connect it, to `api.github.com`.

The full statement is on the **Privacy** page in the app (More → Privacy).

## Browser support

Current Chrome, Edge, Firefox and Safari on desktop, and tablets. Phones work for viewing, but
small screens make drawing hard.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security issues: please report them privately through
GitHub's "Report a vulnerability" button on this repo, not in a public issue.

## Licence

MIT (see [LICENSE](LICENSE)). Drawing is powered by [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT).
