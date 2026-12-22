import content from '../../data/mocks.json';
import { loadMocks } from '../shared/content';
import { createApp } from './app';

// The Worker's entry point. The test content, answers included, stays here on
// the server; the browser only ever gets the parts app.ts decides to send.
export default createApp(loadMocks(content));
