
import os
import numpy as np
import pandas as pd

BASE_DIR = os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))
)

FEATURE_FILE = os.path.join(
    BASE_DIR, "training", "audio_features",
    "mel_features.npy"
)

INDEX_FILE = os.path.join(
    BASE_DIR, "training", "audio_features",
    "mel_features_index.csv"
)

print("===== AUDIO FEATURE VERIFICATION =====")

df = pd.read_csv(INDEX_FILE)

features = np.load(
    FEATURE_FILE,
    mmap_mode="r"
)

print("Manifest records:", len(df))
print("Feature shape:", features.shape)
print("Feature dtype:", features.dtype)

print("\n===== FILE SIZE =====")
size_gb = os.path.getsize(FEATURE_FILE) / (1024 ** 3)
print("Feature cache size:", round(size_gb, 3), "GB")

print("\n===== FEATURE VALUE CHECK =====")

nan_count = 0
inf_count = 0
minimum = float("inf")
maximum = float("-inf")

for start in range(0, len(features), 128):
    batch = np.asarray(features[start:start + 128])

    nan_count += int(np.isnan(batch).sum())
    inf_count += int(np.isinf(batch).sum())

    if np.isfinite(batch).any():
        minimum = min(minimum, float(np.nanmin(batch)))
        maximum = max(maximum, float(np.nanmax(batch)))

print("NaN values:", nan_count)
print("Infinite values:", inf_count)
print("Minimum:", minimum)
print("Maximum:", maximum)

print("\n===== SPLIT DISTRIBUTION =====")
print(df["split"].value_counts())

print("\n===== AUDIO LABEL DISTRIBUTION =====")
print(df["audio_label"].value_counts().sort_index())

print("\n===== FINAL CHECKS =====")

checks = {
    "Correct feature count": len(df) == features.shape[0],
    "Correct dimensions": features.shape[1:] == (128, 251),
    "Correct dtype": features.dtype == np.float16,
    "No NaN values": nan_count == 0,
    "No infinite values": inf_count == 0,
    "No missing audio paths": df["audio_path"].notna().all(),
    "All splits valid": set(df["split"].unique()) == {
        "train", "validation", "test"
    },
    "All labels valid": set(df["audio_label"].unique()) == {0, 1},
}

for name, passed in checks.items():
    print(("PASS" if passed else "FAIL"), "-", name)

if all(checks.values()):
    print("\nRESULT: ALL AUDIO FEATURE CHECKS PASSED")
else:
    print("\nRESULT: VERIFICATION FAILED")
