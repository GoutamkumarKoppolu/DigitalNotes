# InkVault

**[Open InkVault → inkvault-5bw.pages.dev](https://inkvault-5bw.pages.dev/)**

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

## How your work is organised

| | What it is | Example |
|---|---|---|
| **Workspace** | A notebook for one subject or project. It holds pages in the order you set. | "System Design", "Semester 3" |
| **Page** | One board in a workspace: an infinite **canvas** for drawings, shapes and images, plus a **Markdown notes** panel, **tags** and **links** to other pages. | "URL shortener", "Kafka basics" |
| **Image** | A picture you pasted or dropped. It is stored once, even if you use it on several pages. | |

Pick a workspace from the **Workspace** list in the sidebar; its pages are listed below it.

### What the app saves in a GitHub repo

If you save to GitHub, each workspace gets its own folder, and each page its own folder inside
it:

```
your-repo/
├─ .whiteboard/repo.json        ← marks the repo as an InkVault repo
├─ README.md                    ← added once, with an "Open in InkVault" link
└─ workspaces/
   └─ system-design/            ← one folder per workspace
      ├─ workspace.json         ← workspace name and page order
      ├─ README.md              ← page list with previews, readable on GitHub
      └─ pages/
         └─ url-shortener/      ← one folder per page
            ├─ page.json        ← the canvas, notes, tags and links
            ├─ preview.svg      ← a picture of the board
            └─ assets/          ← the page's images
```

- One repo can hold many workspaces.
- The app writes only these files. It won't use a repo that already contains other files,
  so it can't touch your other projects.
- You can read your boards on GitHub without the app: open a workspace folder to see its
  pages and previews.

## Your data

Your boards are saved in this browser (IndexedDB). Clearing your browser's site data deletes
them, so keep a copy:

- **Export** a workspace as a `.zip` from time to time, or
- **Save to GitHub** (optional). Click **Connect GitHub** at the top right, sign in, and pick
  a repo. The app can see only the repos you choose, and writes only inside its own folders
  there. Each save is one commit, so you get history and can open your work on another
  device. If a page changed on both devices, you choose which version to keep.

You never need GitHub to use the whiteboard.

### Open your boards on another device

1. Open the [site](https://inkvault-5bw.pages.dev/) and click **Open from GitHub** (on the
   welcome screen, or **Open** in the sidebar).
2. Connect GitHub. If you have one InkVault repo, its workspaces are listed straight away. If
   you have several, pick the repo first.
3. Click a workspace. Its pages are copied into this browser, so they open fast, work offline
   and can be edited. The workspace stays linked to the repo, so **Save to GitHub** saves your
   changes back there.

Only what you last saved to GitHub is in the repo. Changes you never saved stay in the browser
where you made them.

### Connect and disconnect

When you're signed out, the top bar shows **Connect GitHub**. When you're signed in, it shows
**Save to GitHub** and **Disconnect GitHub**. Disconnecting signs this browser out and revokes
the app's access token. Your boards stay in the browser and in your repos. To remove the app
from your GitHub account completely, uninstall it in GitHub's settings; the app links you
there.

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
