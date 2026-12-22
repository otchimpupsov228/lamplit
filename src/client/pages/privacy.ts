import '../styles/privacy.css';
import { GUEST_DAYS } from '../../shared/keep';
import type { Page } from '../router';
import { h } from '../ui/h';
import { shell } from '../ui/shell';

// Every sentence here has to stay true. If the app starts storing something new,
// this page changes in the same commit.

const ISSUES = 'https://github.com/otchimpupsov228/lamplit/issues';

const list = (...items: string[]) => h('ul', null, items.map((text) => h('li', null, text)));
const part = (title: string, ...content: (Node | string)[]) => h('section', null, h('h2', null, title), content.map((c) => (typeof c === 'string' ? h('p', null, c) : c)));

export async function privacyPage(): Promise<Page> {
  const node = shell(
    h(
      'article.paper.privacy',
      null,
      h('h1', null, 'Privacy'),
      h('p.privacy-lead', null, 'Lamplit stores what it needs to give you your test and your result. There are no ads, no trackers, and nothing is sold or sent to an AI.'),
      part(
        'Without an account',
        list(
          'Which test you took, when, your answers or essays, and your score.',
          'The nickname you typed, if you used a teacher’s link. A first name or a nickname is enough.',
          'A focus report, only if you ticked the box.',
        ),
        `All of it is deleted ${GUEST_DAYS} days after you started the test.`,
      ),
      part(
        'With an account',
        list('The same as above, plus the name you chose and whether you’re a student or a teacher.', 'For teachers, the assignments you make.', 'Your email address. Only our sign-in service, Clerk, has it. Lamplit’s own database doesn’t.'),
        'This stays until you delete your account. Accounts are for people aged 16 or older. If you’re younger, you can take every test without one.',
      ),
      part(
        'The focus report',
        'It stores when you left the test screen and when you came back. It never stores what you opened. There is no camera, no microphone, and there are no screenshots.',
        'It’s a hint, not proof of cheating. When you practice alone it’s your choice, and only you see it. A teacher’s test needs it, so you have to agree before you start.',
      ),
      part(
        'Who can see it',
        list(
          'You.',
          'Your teacher, but only tests you take through their link: your name there, your times, your answers or essays, your score and the focus report.',
          'The person who runs Lamplit could open the database, and would only do that to fix a problem.',
        ),
      ),
      part(
        'Companies that help run it',
        list(
          'Cloudflare runs the website and the database. Like every web host, it sees your internet address. Lamplit doesn’t store it.',
          'Clerk handles accounts: your email address, the codes it sends you, and when and on which device you signed in. If you don’t have an account and never open the sign-in page, your browser never contacts Clerk.',
        ),
      ),
      part(
        'On your device',
        'Your browser remembers the keys to your guest tests, your highlights, answers that aren’t saved online yet, and light or dark mode. Clerk adds cookies to keep you signed in. None of it follows you to other websites.',
      ),
      part(
        'Deleting it',
        h('p', null, 'With an account: open ', h('a', { href: '/account' }, 'your account'), ' and choose “Delete my account and data”.'),
        'Without one: open the result and choose “Delete this test” at the bottom. You need the browser you took the test in.',
        'If a teacher could see the test, they lose it too. Cloudflare keeps database backups for up to 30 days, so deleted data leaves those a little later.',
      ),
      part(
        'Questions',
        h('p', null, 'Ask on ', h('a', { href: ISSUES, rel: 'noreferrer' }, 'the project’s GitHub page'), '. Everyone can read it, so please don’t write anything personal there.'),
      ),
      h('p.privacy-date', null, 'Last changed on 22 December 2026.'),
    ),
  );
  return { title: 'Privacy', node };
}
