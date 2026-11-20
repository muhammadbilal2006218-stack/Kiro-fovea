import { DEFAULT_CONFIG, type FusionConfig } from './config';

let current: FusionConfig = structuredClone(DEFAULT_CONFIG);
const listeners = new Set<() => void>();

export const getConfig = (): FusionConfig => current;

export function subscribeConfig(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Set a numeric value at a dotted path, e.g. "weights.reading". Used by the debug panel. */
export function setConfigValue(path: string, value: number): void {
  const next = structuredClone(current) as unknown as Record<string, unknown>;
  const keys = path.split('.');
  let node = next;
  for (let i = 0; i < keys.length - 1; i++) node = node[keys[i]] as Record<string, unknown>;
  node[keys[keys.length - 1]] = value;
  current = next as unknown as FusionConfig;
  listeners.forEach((fn) => fn());
}

export function getConfigValue(path: string): number {
  let node: unknown = current;
  for (const k of path.split('.')) node = (node as Record<string, unknown>)[k];
  return node as number;
}

export function resetConfig(): void {
  current = structuredClone(DEFAULT_CONFIG);
  listeners.forEach((fn) => fn());
}
