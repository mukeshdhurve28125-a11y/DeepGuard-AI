
from pathlib import Path
import hashlib
import cv2
import pandas as pd

MANIFEST = Path("training/metadata_identity_split.csv")
OUTPUT_DIR = Path("training/frames_full")
FRAME_MANIFEST = Path("training/frame_manifest.csv")
ERROR_LOG = Path("training/frame_extraction_errors.csv")

IMAGE_SIZE = (224, 224)
FRAMES_PER_VIDEO = 3

df = pd.read_csv(MANIFEST)

required = {
    "video_path", "split", "visual_label", "type"
}

if not required.issubset(df.columns):
    raise ValueError("Required columns missing from metadata manifest.")

if df["video_path"].duplicated().any():
    raise ValueError("Duplicate video paths found in split manifest.")

if df["video_path"].isna().any():
    raise ValueError("Missing video paths found.")

records = []
errors = []

total = len(df)
successful_videos = 0
failed_videos = 0
saved_frames = 0

print("Videos to process:", total)
print("Expected frames:", total * FRAMES_PER_VIDEO)
print("Output folder:", OUTPUT_DIR.resolve())

for index, row in enumerate(df.to_dict("records"), start=1):

    video_path = Path(row["video_path"])
    split = row["split"]
    label = int(row["visual_label"])

    if not video_path.is_file():
        errors.append({
            "video_path": str(video_path),
            "error": "File not found"
        })
        failed_videos += 1
        continue

    video_id = hashlib.sha1(
        str(video_path).encode("utf-8")
    ).hexdigest()[:12]

    cap = cv2.VideoCapture(str(video_path))

    if not cap.isOpened():
        errors.append({
            "video_path": str(video_path),
            "error": "Could not open video"
        })
        failed_videos += 1
        continue

    total_frames = int(
        cap.get(cv2.CAP_PROP_FRAME_COUNT)
    )

    if total_frames < FRAMES_PER_VIDEO:
        cap.release()
        errors.append({
            "video_path": str(video_path),
            "error": f"Too few frames: {total_frames}"
        })
        failed_videos += 1
        continue

    positions = [
        int(total_frames * 0.25),
        int(total_frames * 0.50),
        int(total_frames * 0.75)
    ]

    video_records = []
    video_ok = True

    for frame_number, position in enumerate(
        positions, start=1
    ):

        cap.set(cv2.CAP_PROP_POS_FRAMES, position)
        success, frame = cap.read()

        if not success or frame is None:
            video_ok = False
            errors.append({
                "video_path": str(video_path),
                "error": f"Could not read frame {frame_number}"
            })
            break

        frame = cv2.resize(frame, IMAGE_SIZE)

        output_folder = (
            OUTPUT_DIR / split / str(label)
        )
        output_folder.mkdir(parents=True, exist_ok=True)

        output_file = (
            output_folder /
            f"{video_id}_frame{frame_number}.jpg"
        )

        saved = cv2.imwrite(
            str(output_file),
            frame,
            [cv2.IMWRITE_JPEG_QUALITY, 90]
        )

        if not saved:
            video_ok = False
            errors.append({
                "video_path": str(video_path),
                "error": f"Could not save frame {frame_number}"
            })
            break

        video_records.append({
            "frame_path": str(output_file.resolve()),
            "video_path": str(video_path),
            "split": split,
            "visual_label": label,
            "type": row["type"],
            "frame_number": frame_number,
            "identity_group": row["group_id"]
        })

    cap.release()

    if video_ok and len(video_records) == FRAMES_PER_VIDEO:
        records.extend(video_records)
        saved_frames += len(video_records)
        successful_videos += 1
    else:
        # Do not keep incomplete videos in the frame manifest.
        for record in video_records:
            Path(record["frame_path"]).unlink(missing_ok=True)

        failed_videos += 1

    if index % 100 == 0 or index == total:
        print(
            f"Processed {index}/{total} | "
            f"Successful: {successful_videos} | "
            f"Failed: {failed_videos} | "
            f"Frames: {saved_frames}"
        )

# Save the frame manifest and error report
pd.DataFrame(records).to_csv(
    FRAME_MANIFEST, index=False
)

pd.DataFrame(
    errors, columns=["video_path", "error"]
).to_csv(ERROR_LOG, index=False)

print("\n===== FULL EXTRACTION SUMMARY =====")
print("Total videos:", total)
print("Successful videos:", successful_videos)
print("Failed videos:", failed_videos)
print("Frames saved:", saved_frames)
print("Frame manifest:", FRAME_MANIFEST.resolve())
print("Error log:", ERROR_LOG.resolve())

print("\n===== COUNTS BY SPLIT AND LABEL =====")

if records:
    frame_df = pd.DataFrame(records)

    print(
        frame_df.groupby(
            ["split", "visual_label"]
        ).size().to_string()
    )

print("\n===== EXTRACTION COMPLETE =====")
