import content from '../../data/mocks.json';
import { loadMocks } from '../shared/content';
import { createApp } from './app';
import type { Env } from './context';
import { deleteOldGuestWork } from './delete';

// The Worker's entry point. The test content, answers included, stays here on
// the server; the browser only ever gets the parts app.ts decides to send.
const app = createApp(loadMocks(content));

export default {
  fetch: app.fetch,
  scheduled: (_event, env) => deleteOldGuestWork(env.DB, Date.now()),
} satisfies ExportedHandler<Env>;
