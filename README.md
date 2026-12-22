# Lamplit

Timed English reading and writing practice that explains every mistake.

You take a 60-minute reading test in a calm, distraction-free screen. Afterwards
you see your score, which kind of question costs you the most points, and, for
each answer, why it was right or wrong, with the paragraph that proves it lit up.

Lamplit is not affiliated with any exam provider.

> **Status: Milestone 1 of 6.** Reading tests work from start to finish on your
> own computer. Still to come: accounts, writing tasks, teacher links, the focus
> report, and the online version.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5180. The first start also creates a small local
database. No keys or accounts are needed.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the unit and API tests |
| `npm run build` | Checks the types and builds the app |
| `npm run preview` | Runs the built version on http://localhost:5181 |

The design system is at `/design`.

## How it works

```
Browser (TypeScript, no framework)  ──►  Cloudflare Worker (/api)  ──►  D1 database
src/client                               src/worker                     migrations
                     both use src/shared (types, marking, timer rule)
```

- **The server is in charge of the time.** It stores when a test started and
  refuses answers after 60 minutes plus 15 seconds of grace for slow internet.
  Changing the clock on your device changes nothing.
- **Answers stay on the server until the test is over.** The test sent to the
  browser has no answers or explanations in it, and a test checks that.
- **Answers save every 20 seconds.** If the connection drops, a copy waits on
  your device and is sent later.
- **Attempts are private.** Each one has a random 32-byte key that stays in your
  browser. The database only stores a hash of it.
- **Text can never run as code.** All text is added with `textContent`, and a
  strict Content Security Policy blocks inline scripts and other websites.
- **No trackers.** Even the fonts come from our own site.

The tests themselves are in `data/mocks.json`. Because this repository is public,
the answers can be looked up there. That's fine for practice, but it means a
score is not proof of anything.

## AI use

Lamplit was built with [Claude Code](https://claude.com/claude-code): it wrote the
code from my requirements, and I chose the features and design and approve each
milestone. The test content (passages, questions and explanations) was also
written by AI. The names, studies and figures in it are invented.

All of the code was written during the Cosmo Hacks build window (19 December 2026
to 18 January 2027).

## Licence

[MIT](LICENSE). The fonts, Geist and Newsreader, are under the SIL Open Font License.
