import { button, toast } from './components';

export const linkFor = (token: string) => `${location.origin}/a/${token}`;

export function copyButton(token: string, kind: 'primary' | 'secondary'): HTMLElement {
  return button('Copy link', {
    kind,
    icon: 'link',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(linkFor(token));
        toast('Link copied');
      } catch {
        // Some browsers don't allow it. The link is still there to copy by hand.
        toast('Couldn’t copy. Open the assignment and select the link instead.');
      }
    },
  });
}
