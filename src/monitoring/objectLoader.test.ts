import { beforeEach, describe, expect, it, vi } from 'vitest';
import loaderSource from './objectLoader.ts?raw';

// A fake MediaPipe module, so the loader runs without a browser, a model or WASM.
const mocks = vi.hoisted(() => ({ createFromOptions: vi.fn(), forVisionTasks: vi.fn() }));
vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: mocks.forVisionTasks },
  ObjectDetector: { createFromOptions: mocks.createFromOptions },
}));

import { loadObjectDetector, OBJECT_MODEL_PATH } from './objectLoader';

const detector = { detectForVideo: vi.fn(), close: vi.fn() };

beforeEach(() => {
  mocks.createFromOptions.mockReset();
  mocks.forVisionTasks.mockReset();
  mocks.forVisionTasks.mockResolvedValue({ wasm: 'fileset' });
  mocks.createFromOptions.mockResolvedValue(detector);
});

type Options = { baseOptions: { modelAssetPath: string; delegate: string }; runningMode: string; categoryAllowlist: string[] };
const options = (): Options => mocks.createFromOptions.mock.calls[0][1] as Options;

describe('loadObjectDetector: the delegate', () => {
  it('uses the CPU delegate, and creates the detector once', async () => {
    await loadObjectDetector();
    expect(mocks.createFromOptions).toHaveBeenCalledTimes(1);
    expect(options().baseOptions.delegate).toBe('CPU');
  });

  it('never asks for the GPU delegate, even when the CPU one fails', async () => {
    mocks.createFromOptions.mockRejectedValue(new Error('cpu delegate failed'));
    await expect(loadObjectDetector()).rejects.toThrow('cpu delegate failed');
    expect(mocks.createFromOptions).toHaveBeenCalledTimes(1);
    for (const call of mocks.createFromOptions.mock.calls) {
      expect((call[1] as Options).baseOptions.delegate).not.toBe('GPU');
    }
  });

  it('has no GPU fallback in the source (the GPU delegate paused the page for about 2.4 s on its first call)', () => {
    expect(loaderSource).not.toMatch(/['"]GPU['"]/);
    expect(loaderSource).toContain("create('CPU')");
  });
});

describe('loadObjectDetector: what it loads and how', () => {
  it('returns the detector it created', async () => {
    await expect(loadObjectDetector()).resolves.toBe(detector);
  });

  it('reads the model and the WASM files from this site, never from another host', async () => {
    await loadObjectDetector();
    expect(options().baseOptions.modelAssetPath).toBe(OBJECT_MODEL_PATH);
    expect(OBJECT_MODEL_PATH).toMatch(/^\/.*models\/efficientdet_lite0\.tflite$/);
    expect(mocks.forVisionTasks).toHaveBeenCalledWith(expect.stringMatching(/^\/.*models\/wasm$/));
    expect(JSON.stringify(mocks.createFromOptions.mock.calls[0][1])).not.toMatch(/https?:/);
    expect(loaderSource).not.toMatch(/https?:\/\//);
  });

  it('runs on video frames and looks only for the cell phone class', async () => {
    await loadObjectDetector();
    expect(options().runningMode).toBe('VIDEO');
    expect(options().categoryAllowlist).toEqual(['cell phone']);
  });

  it('passes a failure to load the fileset on to the caller, which reports it', async () => {
    mocks.forVisionTasks.mockRejectedValue(new Error('wasm not found'));
    await expect(loadObjectDetector()).rejects.toThrow('wasm not found');
    expect(mocks.createFromOptions).not.toHaveBeenCalled();
  });
});
