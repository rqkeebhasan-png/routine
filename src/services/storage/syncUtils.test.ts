import { describe, expect, it } from 'vitest';
import type { RecallNote, StudySessionRecord } from '../../types';
import { makeAppwriteRowId, mergeRecallNotes, mergeSessions, mergeTopicProgress } from './syncUtils';

describe('makeAppwriteRowId', () => {
  it('generates valid deterministic IDs <= 36 chars', () => {
    const a = makeAppwriteRowId('user123', 'sess_abc');
    const b = makeAppwriteRowId('user123', 'sess_abc');
    const c = makeAppwriteRowId('user123', 'sess_abd');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(a.length).toBeLessThanOrEqual(36);
    expect(/^[a-z0-9]+$/.test(a)).toBe(true);
  });
});

describe('mergeSessions', () => {
  it('preserves max focusedSeconds and completion across devices', () => {
    const base: StudySessionRecord = {
      id: 'sess_1',
      dateKey: '2027-01-01',
      blockId: 'morning',
      subject: 'CHE',
      plannedMinutes: 150,
      focusedSeconds: 1800,
      missedSeconds: 60,
      cyclesCompleted: 0,
      checkedInAt: '2027-01-01T01:00:00.000Z',
      lastUpdatedAt: '2027-01-01T01:30:00.000Z',
      completed: false,
      status: 'active',
      syncStatus: 'local',
    };
    const remote: StudySessionRecord = {
      ...base,
      focusedSeconds: 3200,
      cyclesCompleted: 1,
      lastUpdatedAt: '2027-01-01T01:25:00.000Z',
    };
    const merged = mergeSessions([base], [remote]);
    expect(merged).toHaveLength(1);
    expect(merged[0].focusedSeconds).toBe(3200);
    expect(merged[0].cyclesCompleted).toBe(1);
  });
});

describe('mergeRecallNotes & mergeTopicProgress', () => {
  it('uses Last-Write-Wins on updatedAt', () => {
    const older: RecallNote = {
      id: 'n1',
      subject: 'MAT',
      kind: 'formula',
      prompt: 'Q1',
      answer: 'old',
      dateKey: '2027-01-01',
      mastered: false,
      createdAt: '2027-01-01T01:00:00.000Z',
      updatedAt: '2027-01-01T01:00:00.000Z',
      syncStatus: 'synced',
    };
    const newer: RecallNote = {
      ...older,
      answer: 'new',
      mastered: true,
      updatedAt: '2027-01-01T02:00:00.000Z',
    };
    expect(mergeRecallNotes([newer], [older])[0].answer).toBe('new');
    expect(mergeRecallNotes([older], [newer])[0].mastered).toBe(true);

    const topics = mergeTopicProgress(
      { 'mat-diff': { completed: true, updatedAt: '2027-01-01T03:00:00.000Z' } },
      { 'mat-diff': { completed: false, updatedAt: '2027-01-01T01:00:00.000Z' } }
    );
    expect(topics['mat-diff'].completed).toBe(true);
  });
});
