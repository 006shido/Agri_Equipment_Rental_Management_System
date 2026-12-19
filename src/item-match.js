/**
 * Assess whether the AFTER (return) photo appears to show the same item
 * as the BEFORE (checkout) photo, using AgriVision AI's alignment,
 * segmentation overlap, and DINOv2 global similarity metrics.
 *
 * Visual comparison is probabilistic (not serial-number/OCR verification),
 * so staff must confirm any borderline or flagged case manually.
 */
export function assessItemMatch(report) {
  if (!report || typeof report !== 'object') {
    return {
      level: 'unknown',
      label: 'Awaiting comparison',
      headline: 'Upload BEFORE and AFTER photos to verify the returned item.',
      reasons: [],
      score: null,
    };
  }

  const vm = report.view_matching || {};
  const seg = report.equipment_segmentation || {};
  const metrics = report.metrics || {};
  const status = report.inspection_status || 'NOT_COMPARABLE';

  const aligned = Boolean(vm.success);
  const segOk = Boolean(seg.success);
  const quality = Number.isFinite(vm.quality_score) ? vm.quality_score : 0;
  const inliers = Number.isFinite(vm.inlier_matches) ? vm.inlier_matches : 0;
  const inlierRatio = Number.isFinite(vm.inlier_ratio) ? vm.inlier_ratio : 0;
  const overlap = Number.isFinite(seg.overlap_ratio) ? seg.overlap_ratio : 0;
  const iou = Number.isFinite(seg.mask_iou) ? seg.mask_iou : 0;
  const dinoSim = Number.isFinite(metrics.global_dino_similarity)
    ? metrics.global_dino_similarity
    : null;

  const beforeClasses = Array.isArray(seg.before?.yolo_class_guesses)
    ? seg.before.yolo_class_guesses.filter(Boolean)
    : [];
  const afterClasses = Array.isArray(seg.after?.yolo_class_guesses)
    ? seg.after.yolo_class_guesses.filter(Boolean)
    : [];
  const hasBothClasses = beforeClasses.length > 0 && afterClasses.length > 0;
  const classOverlap = !hasBothClasses || beforeClasses.some((c) => afterClasses.includes(c));
  const fallbackMask = Boolean(seg.before?.foreground_fallback || seg.after?.foreground_fallback);

  const reasons = [];

  if (!aligned || !segOk || status === 'NOT_COMPARABLE') {
    if (!segOk) reasons.push('Could not isolate the equipment consistently in both photos.');
    if (!aligned) reasons.push('Could not reliably align key features between BEFORE and AFTER views.');
    if (segOk && aligned && overlap < 0.25) {
      reasons.push(`Mask overlap is very low (${Math.round(overlap * 100)}%).`);
    }
    if (!classOverlap) {
      reasons.push(`Detected item type differs (${beforeClasses.join(', ')} vs ${afterClasses.join(', ')}).`);
    }
    return {
      level: 'mismatch',
      label: 'Cannot verify match',
      headline: 'The photos may show a different item, a heavily altered object, or an incompatible camera angle.',
      reasons,
      score: null,
    };
  }

  // Build composite confidence score (0..1)
  const components = [
    { value: quality, weight: 0.35 },
    { value: overlap, weight: 0.25 },
    { value: iou, weight: 0.1 },
  ];
  if (dinoSim !== null) {
    // Map cosine sim [0.55..1.0] -> [0..1]
    components.push({ value: Math.max(0, Math.min(1, (dinoSim - 0.55) / 0.45)), weight: 0.3 });
  }
  const totalWeight = components.reduce((s, c) => s + c.weight, 0);
  const score = Math.round((components.reduce((s, c) => s + c.value * c.weight, 0) / totalWeight) * 100);

  if (!classOverlap) {
    reasons.push(`Detected class changed from ${beforeClasses.join(', ')} to ${afterClasses.join(', ')}.`);
  }
  if (dinoSim !== null) {
    reasons.push(`DINOv2 visual similarity: ${(dinoSim * 100).toFixed(1)}%`);
  }
  reasons.push(`Feature alignment: ${inliers} inliers (${Math.round(inlierRatio * 100)}% ratio, ${Math.round(quality * 100)}% quality)`);
  reasons.push(`Equipment mask overlap: ${Math.round(overlap * 100)}% (IoU ${Math.round(iou * 100)}%)`);
  if (fallbackMask) {
    reasons.push('Generic foreground mask used (small tool/custom implement) — double-check the Equipment Mask view.');
  }

  const strongDino = dinoSim === null ? quality >= 0.65 : dinoSim >= 0.85;
  const veryLowDino = dinoSim !== null && dinoSim < 0.72;

  if (!classOverlap || veryLowDino || (quality < 0.35 && overlap < 0.45)) {
    return {
      level: 'mismatch',
      label: 'Possible wrong item',
      headline: 'Visual match is weak. Check serial number, branding, and physical details before accepting return.',
      reasons,
      score,
    };
  }

  if (strongDino && quality >= 0.55 && overlap >= 0.55 && !fallbackMask) {
    return {
      level: 'match',
      label: 'Likely same item',
      headline: 'Geometry, segmentation, and semantic appearance strongly align with the checkout photo.',
      reasons,
      score,
    };
  }

  return {
    level: 'review',
    label: 'Verify manually',
    headline: 'Partial visual match — camera angle, lighting, mud, or foreground fallback warrants a quick manual check.',
    reasons,
    score,
  };
}

export function conditionMeta(status) {
  switch (status) {
    case 'NO_SIGNIFICANT_CHANGE':
      return {
        tone: 'ok',
        badge: 'NO NEW DAMAGE',
        title: 'No significant change detected',
        subtitle: 'The returned equipment looks consistent with the checkout reference photo.',
      };
    case 'MINOR_WEAR_OR_DIRT':
      return {
        tone: 'info',
        badge: 'MINOR WEAR / DIRT',
        title: 'Only minor wear or dirt flagged',
        subtitle: 'No structural or sharp surface anomaly flagged. Inspect briefly before settling deposit.',
      };
    case 'POSSIBLE_DAMAGE_DETECTED':
      return {
        tone: 'warn',
        badge: 'REVIEW NEEDED',
        title: 'Visual changes require review',
        subtitle: 'Surface appearance changes or crack candidates were detected. Confirm each region manually.',
      };
    case 'DAMAGE_DETECTED':
      return {
        tone: 'danger',
        badge: 'DAMAGE DETECTED',
        title: 'Potential new damage flagged',
        subtitle: 'Inspect highlighted regions closely before accepting the return or refunding the deposit.',
      };
    default:
      return {
        tone: 'muted',
        badge: 'NOT COMPARABLE',
        title: 'Unable to compare these photos',
        subtitle: 'Retake the return photo from a similar distance and angle with clear lighting.',
      };
  }
}
