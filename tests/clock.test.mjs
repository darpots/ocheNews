import test from 'node:test';
import assert from 'node:assert/strict';
import { JOBS, lastDue } from '../scripts/clock.mjs';

const job = f => JOBS.find(j => j.file === f);
const iso = ms => new Date(ms).toISOString();

test('hourly job: due at :07 UK time', () => {
  assert.equal(iso(lastDue(job('refresh-data.yml'), Date.parse('2026-12-02T10:20:00Z'))), '2026-12-02T10:07:00.000Z');
  assert.equal(iso(lastDue(job('refresh-data.yml'), Date.parse('2026-12-02T10:05:00Z'))), '2026-12-02T09:07:00.000Z');
});

test('daily job follows UK time through summer time', () => {
  assert.equal(iso(lastDue(job('refresh-players.yml'), Date.parse('2026-12-02T05:00:00Z'))), '2026-12-02T04:40:00.000Z');
  assert.equal(iso(lastDue(job('refresh-players.yml'), Date.parse('2026-07-02T05:00:00Z'))), '2026-07-02T03:40:00.000Z');
});

test('weekly job: Mondays only', () => {
  // Wednesday 2 December 2026 → Monday 30 November, 03:15 UK
  assert.equal(iso(lastDue(job('refresh-photos.yml'), Date.parse('2026-12-02T12:00:00Z'))), '2026-11-30T03:15:00.000Z');
});

test('live site check: morning and evening, each its own slot', () => {
  const [am, pm] = JOBS.filter(j => j.file === 'site-check.yml');
  assert.equal(iso(lastDue(am, Date.parse('2026-12-02T12:00:00Z'))), '2026-12-02T07:15:00.000Z');
  assert.equal(iso(lastDue(pm, Date.parse('2026-12-02T20:00:00Z'))), '2026-12-02T19:45:00.000Z');
});
