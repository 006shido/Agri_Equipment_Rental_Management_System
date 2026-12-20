import cv2
import numpy as np


def _load_image(image_or_path):
    if isinstance(image_or_path, np.ndarray):
        return image_or_path
    img = cv2.imread(str(image_or_path))
    if img is None:
        raise FileNotFoundError(f"Could not load image: {image_or_path}")
    return img


def _is_valid_homography(H, src_shape, dst_shape):
    """Sanity-check a homography to reject degenerate or wildly skewed warps."""
    if H is None or not np.all(np.isfinite(H)):
        return False

    # Check determinant of linear 2x2 part (rejects flips & collapses)
    det = np.linalg.det(H[:2, :2])
    if det <= 0.15 or det >= 6.5:
        return False

    sh, sw = src_shape[:2]
    dh, dw = dst_shape[:2]
    corners = np.float32([[0, 0], [sw, 0], [sw, sh], [0, sh]]).reshape(-1, 1, 2)
    warped = cv2.perspectiveTransform(corners, H).reshape(-1, 2)

    if not np.all(np.isfinite(warped)):
        return False

    # Ensure projected quad is convex
    if not cv2.isContourConvex(warped.astype(np.float32)):
        return False

    # Area ratio should remain reasonable relative to the destination frame
    warped_area = abs(cv2.contourArea(warped.astype(np.float32)))
    dst_area = float(dh * dw)
    if warped_area < dst_area * 0.20 or warped_area > dst_area * 4.5:
        return False

    # Prevent extreme projective tilt (third row too large)
    if abs(H[2, 0]) > 2.5e-3 or abs(H[2, 1]) > 2.5e-3:
        return False

    return True


def _compute_reproj_error(pts_src, pts_dst, H, inlier_mask):
    inliers = inlier_mask.ravel().astype(bool)
    if inliers.sum() == 0:
        return 999.0
    proj = cv2.perspectiveTransform(pts_src[inliers], H)
    errs = np.linalg.norm(proj - pts_dst[inliers], axis=2).ravel()
    return float(np.median(errs))


def _match_descriptors(des_after, des_before, ratio=0.72):
    index_params = dict(algorithm=1, trees=6)
    search_params = dict(checks=120)
    flann = cv2.FlannBasedMatcher(index_params, search_params)

    # Bidirectional Lowe ratio test for high-precision correspondences
    matches_ab = flann.knnMatch(des_after, des_before, k=2)
    good_ab = {}
    for pair in matches_ab:
        if len(pair) == 2:
            m, n = pair
            if m.distance < ratio * n.distance:
                good_ab[m.queryIdx] = m

    if len(good_ab) < 12:
        return []

    matches_ba = flann.knnMatch(des_before, des_after, k=2)
    mutual = []
    for pair in matches_ba:
        if len(pair) == 2:
            m, n = pair
            if m.distance < (ratio + 0.08) * n.distance:
                ab = good_ab.get(m.trainIdx)
                if ab is not None and ab.trainIdx == m.queryIdx:
                    mutual.append(ab)

    # Fall back to one-way ratio test if mutual check was overly strict
    return mutual if len(mutual) >= 16 else list(good_ab.values())


def _estimate_transform(pts_after, pts_before, after_shape, before_shape):
    """Estimate robust homography with MAGSAC, falling back to affine if needed."""
    method = getattr(cv2, "USAC_MAGSAC", cv2.RANSAC)
    H, mask = cv2.findHomography(
        pts_after,
        pts_before,
        method,
        ransacReprojThreshold=4.0,
        maxIters=4000,
        confidence=0.995,
    )

    if H is not None and mask is not None:
        inliers = int(mask.ravel().sum())
        if inliers >= 12 and _is_valid_homography(H, after_shape, before_shape):
            err = _compute_reproj_error(pts_after, pts_before, H, mask)
            return H, mask, inliers, err, "homography_magsac"

    # Fallback: similarity/affine transform (stable for 3D equipment with parallax)
    A, amask = cv2.estimateAffine2D(
        pts_after,
        pts_before,
        method=cv2.RANSAC,
        ransacReprojThreshold=4.5,
        maxIters=3000,
        confidence=0.995,
    )
    if A is not None and amask is not None:
        H_aff = np.vstack([A, [0.0, 0.0, 1.0]])
        inliers = int(amask.ravel().sum())
        if inliers >= 10 and _is_valid_homography(H_aff, after_shape, before_shape):
            err = _compute_reproj_error(pts_after, pts_before, H_aff, amask)
            return H_aff, amask, inliers, err, "affine_ransac"

    return None, None, 0, 999.0, "failed"


def _prep_gray(image_bgr):
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    return clahe.apply(gray)


def _dilate_mask(mask, ksize=25):
    if mask is None:
        return None
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (ksize, ksize))
    return cv2.dilate(mask, kernel, iterations=1)


def _compute_alignment_diagnostics(before, aligned_after, common_mask=None):
    overlay = cv2.addWeighted(before, 0.5, aligned_after, 0.5, 0)

    before_gray = cv2.GaussianBlur(cv2.cvtColor(before, cv2.COLOR_BGR2GRAY), (3, 3), 0)
    after_gray = cv2.GaussianBlur(cv2.cvtColor(aligned_after, cv2.COLOR_BGR2GRAY), (3, 3), 0)
    before_edges = cv2.Canny(before_gray, 70, 150)
    after_edges = cv2.Canny(after_gray, 70, 150)

    edge_view = np.zeros_like(before)
    edge_view[:, :, 2] = before_edges  # Red = before
    edge_view[:, :, 1] = after_edges   # Green = aligned after (Yellow = overlap)

    # Edge agreement inside common mask (within 2px tolerance)
    dil = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    b_dil = cv2.dilate(before_edges, dil)
    a_dil = cv2.dilate(after_edges, dil)

    if common_mask is not None and cv2.countNonZero(common_mask) > 0:
        b_e = cv2.bitwise_and(before_edges, common_mask)
        a_e = cv2.bitwise_and(after_edges, common_mask)
        b_d = cv2.bitwise_and(b_dil, common_mask)
        a_d = cv2.bitwise_and(a_dil, common_mask)
    else:
        b_e, a_e, b_d, a_d = before_edges, after_edges, b_dil, a_dil

    b_count = max(1, cv2.countNonZero(b_e))
    a_count = max(1, cv2.countNonZero(a_e))
    p_recall = cv2.countNonZero(cv2.bitwise_and(b_e, a_d)) / b_count
    p_prec = cv2.countNonZero(cv2.bitwise_and(a_e, b_d)) / a_count
    edge_f1 = (2 * p_recall * p_prec / (p_recall + p_prec)) if (p_recall + p_prec) > 0 else 0.0

    return overlay, edge_view, round(float(edge_f1), 4)


def _refine_with_ecc(before_gray, aligned_after, homography, mask=None):
    """Apply subtle affine ECC refinement when images are already nearly aligned."""
    try:
        after_gray = cv2.cvtColor(aligned_after, cv2.COLOR_BGR2GRAY)
        warp_matrix = np.eye(2, 3, dtype=np.float32)
        criteria = (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 60, 1e-4)
        input_mask = mask.astype(np.uint8) if mask is not None else None
        cc, warp_matrix = cv2.findTransformECC(
            before_gray,
            after_gray,
            warp_matrix,
            cv2.MOTION_AFFINE,
            criteria,
            input_mask,
            5,
        )
        # Only accept very small, well-behaved refinements
        tx, ty = float(warp_matrix[0, 2]), float(warp_matrix[1, 2])
        det = float(np.linalg.det(warp_matrix[:, :2]))
        if cc > 0.65 and abs(tx) < 18 and abs(ty) < 18 and 0.94 < det < 1.06:
            H_ref = np.vstack([warp_matrix, [0.0, 0.0, 1.0]])
            H_total = H_ref @ homography
            return H_total, float(cc), True
    except cv2.error:
        pass
    return homography, None, False


def match_views_detailed(
    before_or_path,
    after_or_path,
    before_mask=None,
    after_mask=None,
    output_path=None,
    enable_ecc=True,
):
    """
    Mask-guided SIFT + bidirectional FLANN + USAC_MAGSAC alignment with
    sanity checks and optional residual ECC refinement.
    """
    before = _load_image(before_or_path)
    after = _load_image(after_or_path)

    before_gray = _prep_gray(before)
    after_gray = _prep_gray(after)

    sift = cv2.SIFT_create(nfeatures=4500, contrastThreshold=0.025, edgeThreshold=12)

    attempts = []
    if before_mask is not None and after_mask is not None:
        attempts.append((True, _dilate_mask(before_mask, 21), _dilate_mask(after_mask, 21)))
    attempts.append((False, None, None))

    best = None

    for used_mask, b_mask, a_mask in attempts:
        kp1, des1 = sift.detectAndCompute(before_gray, b_mask)
        kp2, des2 = sift.detectAndCompute(after_gray, a_mask)

        if des1 is None or des2 is None or len(kp1) < 12 or len(kp2) < 12:
            continue

        good = _match_descriptors(des2, des1, ratio=0.72)
        if len(good) < 12:
            continue

        pts_after = np.float32([kp2[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
        pts_before = np.float32([kp1[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)

        H, mask, inliers, reproj_err, ttype = _estimate_transform(
            pts_after, pts_before, after.shape, before.shape
        )

        if H is None:
            continue

        inlier_ratio = inliers / max(1, len(good))
        candidate = {
            "success": True,
            "homography": H,
            "inliers": inliers,
            "total_good_matches": len(good),
            "inlier_ratio": round(float(inlier_ratio), 4),
            "reproj_error_px": round(float(reproj_err), 3),
            "transform_type": ttype,
            "used_mask_guidance": used_mask,
        }

        # Prefer mask-guided alignment whenever it is solid (>= 25 inliers and low error)
        if used_mask and inliers >= 25 and reproj_err <= 3.5:
            best = candidate
            break

        if best is None or (candidate["inliers"] * candidate["inlier_ratio"] > best["inliers"] * best["inlier_ratio"]):
            best = candidate

    if best is None:
        return {
            "success": False,
            "homography": None,
            "inliers": 0,
            "total_good_matches": 0,
            "inlier_ratio": 0.0,
            "reproj_error_px": None,
            "transform_type": "failed",
            "used_mask_guidance": False,
            "ecc_refined": False,
            "ecc_correlation": None,
            "edge_f1": 0.0,
            "quality_score": 0.0,
            "aligned_after": None,
        }

    H = best["homography"]
    h, w = before.shape[:2]
    aligned_after = cv2.warpPerspective(
        after, H, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0)
    )

    ecc_refined = False
    ecc_corr = None
    if enable_ecc:
        # Compute ECC on mask-only luminance (with Gaussian smoothing for parallax robustness)
        raw_b_gray = cv2.GaussianBlur(cv2.cvtColor(before, cv2.COLOR_BGR2GRAY), (3, 3), 0)
        H_new, ecc_corr, ecc_refined = _refine_with_ecc(raw_b_gray, aligned_after, H, before_mask)
        if ecc_refined:
            # Verify the refined warp stays valid and improves edge agreement
            refined_after = cv2.warpPerspective(
                after, H_new, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0)
            )
            _, _, f1_before = _compute_alignment_diagnostics(before, aligned_after, before_mask)
            _, _, f1_after = _compute_alignment_diagnostics(before, refined_after, before_mask)
            if f1_after >= f1_before - 0.005:
                H = H_new
                aligned_after = refined_after
            else:
                ecc_refined = False

    # Compute overall alignment quality score (0..1)
    _, _, edge_f1 = _compute_alignment_diagnostics(before, aligned_after, before_mask)
    inlier_score = min(1.0, best["inliers"] / 150.0)
    reproj_score = max(0.0, min(1.0, 1.0 - (best["reproj_error_px"] / 5.0)))
    quality = 0.35 * inlier_score + 0.30 * reproj_score + 0.35 * edge_f1

    if output_path:
        cv2.imwrite(str(output_path), aligned_after)

    best.update(
        {
            "homography": H,
            "ecc_refined": ecc_refined,
            "ecc_correlation": round(float(ecc_corr), 4) if ecc_corr is not None else None,
            "edge_f1": edge_f1,
            "quality_score": round(float(quality), 4),
            "aligned_after": aligned_after,
        }
    )
    return best


def match_views(before_path, after_path, output_path=None):
    """Backward-compatible wrapper returning (success, homography, inliers, aligned_after)."""
    res = match_views_detailed(before_path, after_path, output_path=output_path)
    return res["success"], res["homography"], res["inliers"], res["aligned_after"]
