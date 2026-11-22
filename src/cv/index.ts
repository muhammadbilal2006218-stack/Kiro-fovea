// Public entry point of the CV engine. The frontend imports from here only.
// createEngine() (real camera) arrives in milestone 2. createMockEngine() works now.
export * from './types';
export { createMockEngine } from './mock';
export type { MockEngine, MockOptions } from './mock';
