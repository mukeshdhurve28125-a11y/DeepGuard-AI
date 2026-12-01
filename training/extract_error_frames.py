
from pathlib import Path
import cv2
import pandas as pd

PREDICTIONS_FILE = Path(
    "training/model_output/test_video_predictions.csv"
)

OUTPUT_DIR = Path(
    "training/model_output/error_analysis_full"
)

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

df = pd.read_csv(PREDICTIONS_FILE)
errors = df[df["label"] != df["predicted_label"]].copy()

print("\n===== FULL RESOLUTION ERROR FRAME EXTRACTION =====")
print("Incorrect videos:", len(errors))

saved = 0
failed = 0

for video_number, row in enumerate(errors.itertuples(index=False), 1):

    video_path = Path(row.video_path)

    print(f"\nVideo {video_number}/{len(errors)}")
    print(video_path.name)

    cap = cv2.VideoCapture(str(video_path))

    if not cap.isOpened():
        print("Could not open video")
        failed += 1
        continue

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    if total_frames < 1:
        print("Invalid video")
        cap.release()
        failed += 1
        continue

    video_folder = OUTPUT_DIR / f"video_{video_number:02d}"
    video_folder.mkdir(parents=True, exist_ok=True)

    frame_positions = [
        int(i * (total_frames - 1) / 9)
        for i in range(10)
    ]

    video_saved = 0

    for frame_number, position in enumerate(frame_positions, 1):

        cap.set(cv2.CAP_PROP_POS_FRAMES, position)
        ret, frame = cap.read()

        if not ret:
            continue

        output_path = video_folder / (
            f"frame_{frame_number:02d}.jpg"
        )

        success = cv2.imwrite(str(output_path), frame)

        if success:
            saved += 1
            video_saved += 1

    cap.release()

    print("Frames saved:", video_saved)

    # Save prediction information for this video
    info = {
        "video_path": str(video_path),
        "actual_label": row.label,
        "fake_probability": row.fake_probability,
        "predicted_label": row.predicted_label,
        "frames_saved": video_saved
    }

    pd.DataFrame([info]).to_csv(
        video_folder / "video_info.csv",
        index=False
    )

print("\n===== EXTRACTION COMPLETE =====")
print("Total frames saved:", saved)
print("Videos failed:", failed)
print("Output folder:", OUTPUT_DIR.resolve())
