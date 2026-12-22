# Lamplit

Timed English reading and writing practice that explains every mistake.

You take a 60-minute reading test in a calm, distraction-free screen. Afterwards
you see your score, which kind of question costs you the most points, and, for
each answer, why it was right or wrong, with the paragraph that proves it lit up.
Writing tests have a chart to describe and an essay to write. They are saved, not
graded.

Teachers can send a class one link. Students open it with an account or just a
nickname, and the teacher sees who has finished, every score and essay, and which
questions most of the class missed.

Lamplit is not affiliated with any exam provider.

> **Status: Milestone 4 of 6.** Reading, writing, accounts, progress, teacher links
> and the focus report are built. Still to come: a privacy page, deleting your
> account, and the online version.

## Run it

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:5180. The first start also creates a small local
database. No keys or accounts are needed.

### Turn on accounts (optional)

1. Create a free application at [clerk.com](https://clerk.com) with **email
   verification code** as the only way to sign in.
2. Copy `.env.example` to `.dev.vars` (Git ignores it).
3. From Clerk's "API keys" page, paste in the publishable key and the JWKS public
   key. Neither is a secret, but they belong to your own Clerk application.
4. Restart `npm run dev`.

Accounts are for people aged 16 or older. Everyone else can take every test as a
guest, and nothing about them is sent to Clerk.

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
- **Attempts and essays are private.** A guest's attempt has a random 32-byte key
  that stays in the browser; the database only stores a hash of it. An attempt that
  belongs to an account opens only for that account.
- **Teacher links can't be guessed.** Each has 256 random bits, and one internet
  address can only try 300 links a minute (a whole school may share one address).
  Wrong, closed and deleted links all get the same answer, so nobody can find out
  which ones existed.
- **Teachers see names, never email addresses.** The link page lists exactly what
  the teacher can see before the student starts. If the teacher deletes the
  assignment, the students keep their work.
- **The focus report asks first.** A teacher's test only starts after the student
  agrees to it; alone, it's optional and off. It stores when the student left the
  test screen and came back, never what they opened. There is no camera, microphone
  or screenshot. Hiding the page and losing the window focus at the same time count
  as one absence, and anything under a second is ignored.
- **No passwords.** [Clerk](https://clerk.com) emails a sign-in code. The Worker
  checks the signature on Clerk's token for every request that needs an account.
  The database stores a Clerk ID, a name and a role, but no email address.
- **Text can never run as code.** All text is added with `textContent`, and a
  strict Content Security Policy blocks inline scripts and other websites, except
  the ones Clerk needs for signing in.
- **No trackers.** Even the fonts come from our own site.

Limits: 50 assignments per teacher, 200 students per link, one try per student on
each link. A guest's one try is only remembered by their browser, so a guest could
start again in another one.

The focus report is a hint, not proof of cheating. A phone call or the browser's own
search counts as leaving, a second phone on the desk is never noticed, and someone
technical could block the recording in their own browser.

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
