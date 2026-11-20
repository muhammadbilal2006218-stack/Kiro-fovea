import { describe, expect, it } from 'vitest';
import { initGov, nextGov, GOV } from './fpsGovernor';
import { initLock, pickFace, LOCK_EXPIRY_MS, type FaceBox } from './faceSelect';

describe('fpsGovernor', () => {
  it('stays at 30 FPS when frames are fast', () => {
    let s = initGov();
    for (let i = 0; i < 100; i++) s = nextGov(s, 15);
    expect(s.targetFps).toBe(30);
  });

  it('degrades to 15 FPS when the 30-frame mean exceeds 33 ms', () => {
    let s = initGov();
    for (let i = 0; i < GOV.window; i++) s = nextGov(s, 45);
    expect(s.targetFps).toBe(15);
  });

  it('does not degrade before 30 frames are seen', () => {
    let s = initGov();
    for (let i = 0; i < GOV.window - 1; i++) s = nextGov(s, 80);
    expect(s.targetFps).toBe(30);
  });

  it('recovers to 30 FPS after 90 consecutive fast frames', () => {
    let s = initGov();
    for (let i = 0; i < GOV.window; i++) s = nextGov(s, 45);
    expect(s.targetFps).toBe(15);
    for (let i = 0; i < GOV.recoverFrames - 1; i++) s = nextGov(s, 10);
    expect(s.targetFps).toBe(15);
    s = nextGov(s, 10);
    expect(s.targetFps).toBe(30);
  });

  it('resets the recovery streak on a slow frame', () => {
    let s = initGov();
    for (let i = 0; i < GOV.window; i++) s = nextGov(s, 45);
    for (let i = 0; i < 80; i++) s = nextGov(s, 10);
    s = nextGov(s, 40);
    for (let i = 0; i < 80; i++) s = nextGov(s, 10);
    expect(s.targetFps).toBe(15);
  });
});

describe('faceSelect', () => {
  const small: FaceBox = { x: 0.1, y: 0.1, w: 0.1, h: 0.1 };
  const big: FaceBox = { x: 0.5, y: 0.3, w: 0.3, h: 0.3 };

  it('picks the largest face by default', () => {
    expect(pickFace([small, big], initLock(), 0).index).toBe(1);
  });

  it('returns -1 when there are no faces', () => {
    expect(pickFace([], initLock(), 0).index).toBe(-1);
  });

  it('locks to a clicked face and keeps it even if smaller', () => {
    const click: [number, number] = [0.15, 0.15];
    const first = pickFace([small, big], initLock(), 0, click);
    expect(first.index).toBe(0);
    const next = pickFace([small, big], first.lock, 100);
    expect(next.index).toBe(0);
  });

  it('holds the lock while the face is missing, then expires to the largest', () => {
    const locked = pickFace([small, big], initLock(), 0, [0.15, 0.15]).lock;
    const held = pickFace([big], locked, 1000);
    expect(held.index).toBe(-1);
    const expired = pickFace([big], locked, LOCK_EXPIRY_MS + 1);
    expect(expired.index).toBe(0);
    expect(expired.lock.center).toBeNull();
  });
});
