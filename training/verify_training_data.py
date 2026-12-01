
from pathlib import Path
import random
import cv2
import pandas as pd

MANIFEST = Path("training/frame_manifest.csv")

df = pd.read_csv(MANIFEST)

print("\n===== DATASET INTEGRITY CHECK =====")

# 1. Total frame count
print("Total frames:", len(df))

# 2. Check duplicate frame paths
print("Duplicate frame paths:", df["frame_path"].duplicated().sum())

# 3. Check missing image files
missing = [
    path for path in df["frame_path"]
    if not Path(path).is_file()
]
print("Missing image files:", len(missing))

# 4. Check each video has exactly 3 frames
frames_per_video = df.groupby("video_path").size()

print("Unique videos:", len(frames_per_video))
print("Videos with exactly 3 frames:",
      int((frames_per_video == 3).sum()))
print("Videos with incorrect frame count:",
      int((frames_per_video != 3).sum()))

# 5. Check no identity group crosses splits
group_splits = df.groupby("identity_group")["split"].nunique()

print("Identity groups crossing splits:",
      int((group_splits > 1).sum()))

# 6. Check labels are consistent within each video
video_labels = df.groupby("video_path")["visual_label"].nunique()

print("Videos with conflicting labels:",
      int((video_labels > 1).sum()))

# 7. Check sample image dimensions and decoding
random.seed(42)
sample = []

for split in ["train", "validation", "test"]:
    for label in [0, 1]:
        subset = df[
            (df["split"] == split) &
            (df["visual_label"] == label)
        ]

        if len(subset) > 0:
            sample.extend(
                subset.sample(
                    n=min(5, len(subset)),
                    random_state=42
                )["frame_path"].tolist()
            )

bad_images = []

for path in sample:
    image = cv2.imread(str(path))

    if image is None:
        bad_images.append(path)
    elif image.shape[:2] != (224, 224):
        bad_images.append(path)

print("Images checked:", len(sample))
print("Invalid sample images:", len(bad_images))

# 8. Print split distribution
print("\n===== FINAL DISTRIBUTION =====")

print(
    df.groupby(["split", "visual_label"])
      .size()
      .to_string()
)

# 9. Final decision
checks = [
    len(df) == 64632,
    df["frame_path"].duplicated().sum() == 0,
    len(missing) == 0,
    (frames_per_video == 3).all(),
    (group_splits == 1).all(),
    (video_labels == 1).all(),
    len(bad_images) == 0
]

print("\n===== RESULT =====")

if all(checks):
    print("ALL CHECKS PASSED")
    print("Dataset is ready for model training.")
else:
    print("SOME CHECKS FAILED")
    print("Do not start model training yet.")

print("\n===== COMPLETE =====")
