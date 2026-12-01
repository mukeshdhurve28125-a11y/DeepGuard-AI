
from pathlib import Path
import hashlib
import cv2
import pandas as pd

MANIFEST = Path("training/metadata_identity_split.csv")

# Use a new folder so old pilot images don't affect the results
OUTPUT_DIR = Path("training/frames_pilot_balanced")

IMAGE_SIZE = (224, 224)
FRAMES_PER_VIDEO = 3
VIDEOS_PER_LABEL = 5
SEED = 42

df = pd.read_csv(MANIFEST)

# Select 5 real and 5 fake videos from every split
samples = []

for split in ["train", "validation", "test"]:
    for label in [0, 1]:
        part = df[
            (df["split"] == split) &
            (df["visual_label"] == label)
        ]

        if len(part) < VIDEOS_PER_LABEL:
            raise ValueError(
                f"Not enough videos for {split}, label {label}"
            )

        selected = part.sample(
            n=VIDEOS_PER_LABEL,
            random_state=SEED
        )

        samples.extend(selected.to_dict("records"))

print("Videos selected:", len(samples))
print("Expected frames:", len(samples) * FRAMES_PER_VIDEO)

successful_videos = 0
failed_videos = 0
saved_frames = 0

for index, row in enumerate(samples, start=1):
    video_path = Path(row["video_path"])
    split = row["split"]
    label = int(row["visual_label"])

    video_id = hashlib.sha1(
        str(video_path).encode("utf-8")
    ).hexdigest()[:12]

    cap = cv2.VideoCapture(str(video_path))

    if not cap.isOpened():
        print("FAILED TO OPEN:", video_path)
        failed_videos += 1
        continue

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    if total_frames < 3:
        print("TOO FEW FRAMES:", video_path)
        cap.release()
        failed_videos += 1
        continue

    positions = [
        int(total_frames * 0.25),
        int(total_frames * 0.50),
        int(total_frames * 0.75),
    ]

    video_success = True

    for frame_number, position in enumerate(positions, start=1):
        cap.set(cv2.CAP_PROP_POS_FRAMES, position)
        success, frame = cap.read()

        if not success or frame is None:
            print("FRAME READ FAILED:", video_path)
            video_success = False
            continue

        frame = cv2.resize(frame, IMAGE_SIZE)

        output_folder = OUTPUT_DIR / split / str(label)
        output_folder.mkdir(parents=True, exist_ok=True)

        output_file = (
            output_folder /
            f"{video_id}_frame{frame_number}.jpg"
        )

        if cv2.imwrite(str(output_file), frame):
            saved_frames += 1
        else:
            print("IMAGE SAVE FAILED:", output_file)
            video_success = False

    cap.release()

    if video_success:
        successful_videos += 1
    else:
        failed_videos += 1

    if index % 5 == 0:
        print(f"Processed {index}/{len(samples)} videos")

print("\n===== BALANCED PILOT SUMMARY =====")
print("Videos selected:", len(samples))
print("Successful videos:", successful_videos)
print("Failed videos:", failed_videos)
print("Frames saved:", saved_frames)

print("\n===== IMAGE COUNTS =====")

for split in ["train", "validation", "test"]:
    for label in [0, 1]:
        folder = OUTPUT_DIR / split / str(label)
        count = len(list(folder.glob("*.jpg"))) if folder.exists() else 0
        print(f"{split} | label {label} | {count} images")

print("\n===== PILOT COMPLETE =====")
