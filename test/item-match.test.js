import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessItemMatch, conditionMeta } from '../src/item-match.js';

test('assessItemMatch returns match for aligned same-item tractor report', () => {
  const report = {
    inspection_status: 'POSSIBLE_DAMAGE_DETECTED',
    view_matching: { success: true, quality_score: 0.94, inlier_matches: 763, inlier_ratio: 0.98 },
    equipment_segmentation: {
      success: true,
      overlap_ratio: 0.98,
      mask_iou: 0.97,
      before: { yolo_class_guesses: ['truck'], foreground_fallback: false },
      after: { yolo_class_guesses: ['truck'], foreground_fallback: false },
    },
    metrics: { global_dino_similarity: 0.99 },
  };
  const res = assessItemMatch(report);
  assert.equal(res.level, 'match');
  assert.equal(res.label, 'Likely same item');
  assert.ok(res.score >= 90);
});

test('assessItemMatch flags mismatch when detected object classes disagree', () => {
  const report = {
    inspection_status: 'POSSIBLE_DAMAGE_DETECTED',
    view_matching: { success: true, quality_score: 0.72, inlier_matches: 40, inlier_ratio: 0.6 },
    equipment_segmentation: {
      success: true,
      overlap_ratio: 0.65,
      mask_iou: 0.55,
      before: { yolo_class_guesses: ['truck'], foreground_fallback: false },
      after: { yolo_class_guesses: ['car'], foreground_fallback: false },
    },
    metrics: { global_dino_similarity: 0.88 },
  };
  const res = assessItemMatch(report);
  assert.equal(res.level, 'mismatch');
  assert.equal(res.label, 'Possible wrong item');
});

test('assessItemMatch flags mismatch on low DINOv2 similarity', () => {
  const report = {
    inspection_status: 'POSSIBLE_DAMAGE_DETECTED',
    view_matching: { success: true, quality_score: 0.6, inlier_matches: 30, inlier_ratio: 0.5 },
    equipment_segmentation: {
      success: true,
      overlap_ratio: 0.6,
      mask_iou: 0.5,
      before: { yolo_class_guesses: ['truck'], foreground_fallback: false },
      after: { yolo_class_guesses: ['truck'], foreground_fallback: false },
    },
    metrics: { global_dino_similarity: 0.62 },
  };
  const res = assessItemMatch(report);
  assert.equal(res.level, 'mismatch');
});

test('assessItemMatch requests manual review when generic foreground fallback was used', () => {
  const report = {
    inspection_status: 'NO_SIGNIFICANT_CHANGE',
    view_matching: { success: true, quality_score: 0.82, inlier_matches: 90, inlier_ratio: 0.8 },
    equipment_segmentation: {
      success: true,
      overlap_ratio: 0.8,
      mask_iou: 0.75,
      before: { yolo_class_guesses: [], foreground_fallback: true },
      after: { yolo_class_guesses: [], foreground_fallback: false },
    },
    metrics: { global_dino_similarity: 0.92 },
  };
  const res = assessItemMatch(report);
  assert.equal(res.level, 'review');
  assert.equal(res.label, 'Verify manually');
});

test('assessItemMatch returns cannot verify match when alignment fails', () => {
  const res = assessItemMatch({
    inspection_status: 'NOT_COMPARABLE',
    view_matching: { success: false, quality_score: 0 },
    equipment_segmentation: { success: true, overlap_ratio: 0.1 },
  });
  assert.equal(res.level, 'mismatch');
  assert.equal(res.label, 'Cannot verify match');
  assert.equal(res.score, null);
});

test('conditionMeta maps all known inspection statuses', () => {
  assert.equal(conditionMeta('NO_SIGNIFICANT_CHANGE').tone, 'ok');
  assert.equal(conditionMeta('MINOR_WEAR_OR_DIRT').tone, 'info');
  assert.equal(conditionMeta('POSSIBLE_DAMAGE_DETECTED').tone, 'warn');
  assert.equal(conditionMeta('DAMAGE_DETECTED').tone, 'danger');
  assert.equal(conditionMeta('NOT_COMPARABLE').tone, 'muted');
});
