
import os
import pandas as pd
import cv2

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

original = pd.read_csv(
    os.path.join(ROOT, "training", "frame_manifest.csv")
)
faces = pd.read_csv(
    os.path.join(ROOT, "training", "face_frame_manifest.csv")
)
errors = pd.read_csv(
    os.path.join(ROOT, "training", "face_extraction_errors.csv")
)

print("===== DATASET SUMMARY =====")
print("Original frames:", len(original))
print("Face crops:", len(faces))
print("Failed frames:", len(errors))

print("\n===== FILE EXISTENCE CHECK =====")

missing = sum(
    not os.path.isfile(p) for p in faces["face_path"]
)
print("Missing files:", missing)

print("\n===== DUPLICATE CHECK =====")
print("Duplicate frame paths:", faces["frame_path"].duplicated().sum())
print("Duplicate face paths:", faces["face_path"].duplicated().sum())

print("\n===== LABEL AND SPLIT CHECK =====")

merged = original.merge(
    faces,
    on="frame_path",
    suffixes=("_original", "_face")
)

label_errors = (
    merged["visual_label_original"] !=
    merged["visual_label_face"]
).sum()

split_errors = (
    merged["split_original"] !=
    merged["split_face"]
).sum()

identity_errors = (
    merged["identity_group_original"] !=
    merged["identity_group_face"]
).sum()

print("Matched original frames:", len(merged))
print("Label mismatches:", label_errors)
print("Split mismatches:", split_errors)
print("Identity mismatches:", identity_errors)

print("\n===== VIDEO FRAME COUNTS =====")

counts = faces.groupby("video_path").size()

print("Videos with 3 crops:", (counts == 3).sum())
print("Videos with fewer than 3:", (counts < 3).sum())
print("Videos with more than 3:", (counts > 3).sum())

print("\n===== IDENTITY SPLIT CHECK =====")

identity_splits = faces.groupby(
    "identity_group"
)["split"].nunique()

leakage = (identity_splits > 1).sum()

print("Identity groups crossing splits:", leakage)

print("\n===== IMAGE QUALITY SAMPLE CHECK =====")

sample = faces.sample(
    n=min(100, len(faces)),
    random_state=42
)

invalid = 0

for path in sample["face_path"]:
    image = cv2.imread(path)

    if image is None or image.shape[:2] != (224, 224):
        invalid += 1

print("Images sampled:", len(sample))
print("Invalid sampled images:", invalid)

print("\n===== FINAL RESULT =====")

checks = [
    missing == 0,
    faces["frame_path"].is_unique,
    faces["face_path"].is_unique,
    label_errors == 0,
    split_errors == 0,
    identity_errors == 0,
    leakage == 0,
    len(merged) + len(errors) == len(original),
    invalid == 0
]

if all(checks):
    print("ALL CHECKS PASSED")
else:
    print("SOME CHECKS FAILED - DO NOT TRAIN YET")

print("\n===== COMPLETE =====")
