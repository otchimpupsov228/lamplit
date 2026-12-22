import content from '../data/mocks.json';
import { loadMocks } from '../src/shared/content';
import type { Mock } from '../src/shared/types';

/** A fresh copy each time, so a test can break it on purpose. */
export const rawContent = () => structuredClone(content) as unknown as { mocks: Mock[] };

export const mocks = loadMocks(rawContent());
