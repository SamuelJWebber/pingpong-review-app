"""Tests for observability features (synthetic masks)."""

import numpy as np

from ppperf.observe import centroid, diff_mask, centroid_speed, FrameFeatures


def test_diff_mask_threshold():
    a = np.zeros((4, 4), dtype=np.float32)
    b = a.copy(); b[0, 0] = 30; b[1, 1] = 10
    m = diff_mask(a, b, thr=25)
    assert m[0, 0] and not m[1, 1]


def test_centroid_location():
    m = np.zeros((100, 200), bool)
    m[10:30, 150:190] = True  # right side, upper area
    c = centroid(m)
    assert c is not None
    assert c[0] > 0.7  # right side
    assert c[1] < 0.3  # upper


def test_centroid_none_when_sparse():
    m = np.zeros((100, 200), bool)
    m[0, 0] = True
    assert centroid(m) is None


def test_centroid_none_when_empty():
    assert centroid(np.zeros((10, 10), bool)) is None


def test_centroid_speed_skips_gaps():
    feats = [
        FrameFeatures(0.1, 100, 0.2, 0.5),
        FrameFeatures(0.2, 0, None, None),  # idle gap
        FrameFeatures(0.3, 100, 0.8, 0.5),
    ]
    assert centroid_speed(feats) == []  # gap breaks the chain
    feats2 = [FrameFeatures(0.1, 100, 0.2, 0.5), FrameFeatures(0.2, 100, 0.5, 0.5)]
    assert centroid_speed(feats2) == [0.3]
