import { describe, expect, it } from 'vitest';
import { cameraIssueFor, cleanCandidateId, configFor, DEFAULT_CHECKS, makeSessionId } from './checks';
import { resolveConfig } from './config';

describe('cleanCandidateId', () => {
  it('trims and collapses whitespace', () => {
    expect(cleanCandidateId('  Ada   Lovelace ')).toBe('Ada Lovelace');
  });

  it('returns null for nothing', () => {
    expect(cleanCandidateId('')).toBeNull();
    expect(cleanCandidateId('   \t\n ')).toBeNull();
  });

  it('removes control characters and keeps it on one line', () => {
    expect(cleanCandidateId('A\u0000B\nC\u007fD')).toBe('A B C D');
  });

  it('caps the length at 60 characters', () => {
    const id = cleanCandidateId('x'.repeat(200));
    expect(id).toHaveLength(60);
  });

  it('keeps ordinary punctuation and accents', () => {
    expect(cleanCandidateId('Zoë O\u2019Brien, #42')).toBe('Zoë O\u2019Brien, #42');
  });
});

describe('makeSessionId', () => {
  it('has the same form as the report case ID', () => {
    expect(makeSessionId(new Date(Date.UTC(2025, 0, 2)), () => new Uint8Array([0xab, 0x01, 0xff]))).toBe('FOV-20250102-AB01FF');
  });

  it('differs between calls with real randomness', () => {
    const ids = new Set(Array.from({ length: 20 }, () => makeSessionId()));
    expect(ids.size).toBeGreaterThan(15);
  });
});

describe('configFor', () => {
  it('turns the Setup choices into config overrides', () => {
    expect(configFor({ ...DEFAULT_CHECKS, notesMode: true, snapshots: true })).toEqual({ notesMode: true, snapshots: { enabled: true } });
  });

  it('gives a config that switches the phone check off only in notes mode', () => {
    expect(resolveConfig(configFor(DEFAULT_CHECKS)).notesMode).toBe(false);
    const notes = resolveConfig(configFor({ ...DEFAULT_CHECKS, notesMode: true }));
    expect(notes.notesMode).toBe(true);
    expect(notes.notesScale).toBe(0);
  });

  it('has the checks on and every optional extra off by default', () => {
    expect(DEFAULT_CHECKS).toEqual({ enabled: true, notesMode: false, objectCheck: false, snapshots: false, candidateId: '' });
  });
});

describe('cameraIssueFor', () => {
  it('maps a denied permission and a missing camera', () => {
    expect(cameraIssueFor({ code: 'denied' })).toBe('permission_denied');
    expect(cameraIssueFor({ code: 'no-device' })).toBe('camera_disconnected');
    expect(cameraIssueFor({ code: 'constraints' })).toBe('camera_disconnected');
    expect(cameraIssueFor({ code: 'unreadable' })).toBe('camera_disconnected');
    expect(cameraIssueFor({ code: 'aborted' })).toBe('camera_disconnected');
    expect(cameraIssueFor({ code: 'no-frames' })).toBe('camera_disconnected');
    expect(cameraIssueFor({ code: 'ended' })).toBe('camera_disconnected');
  });

  it('does not log a choice the user made', () => {
    expect(cameraIssueFor({ code: 'cancelled' })).toBeNull();
    expect(cameraIssueFor({ code: 'unsupported' })).toBeNull();
    expect(cameraIssueFor({ code: 'unknown' })).toBeNull();
  });

  it('treats any other failure as a model that did not load', () => {
    expect(cameraIssueFor(new Error('wasm failed'))).toBe('model_load_failed');
    expect(cameraIssueFor(null)).toBe('model_load_failed');
    expect(cameraIssueFor('boom')).toBe('model_load_failed');
  });
});
