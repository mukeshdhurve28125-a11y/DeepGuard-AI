
from pathlib import Path

import cv2
import pandas as pd
from PIL import Image, ImageDraw

# Project paths
PREDICTIONS_FILE = Path("training/model_output/test_video_predictions.csv")
OUTPUT_DIR = Path("training/model_output/misclassified_frames")

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# Load incorrect predictions
df = pd.read_csv(PREDICTIONS_FILE)

errors = df[df["label"] != df["predicted_label"]].copy()

print("\n===== MISCLASSIFIED VIDEO INSPECTION =====")
print("Incorrect videos:", len(errors))

if len(errors) == 0:
    print("No incorrect predictions found.")
    raise SystemExit

# Contact sheet settings
thumb_width = 320
thumb_height = 220
cell_height = 270
columns = 3

sheet_width = columns * (thumb_width + 20)
sheet_height = len(errors) * cell_height

sheet = Image.new("RGB", (sheet_width, sheet_height), "white")
draw = ImageDraw.Draw(sheet)

successful = 0
failed = 0

for index, row in enumerate(errors.itertuples(index=False)):
    video_path = Path(row.video_path)

    print(f"\nProcessing {index + 1}/{len(errors)}")
    print(video_path.name)

    cap = cv2.VideoCapture(str(video_path))

    if not cap.isOpened():
        print("ERROR: Cannot open video")
        failed += 1
        continue

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    if total_frames <= 0:
        print("ERROR: Invalid frame count")
        cap.release()
        failed += 1
        continue

    positions = [0.25, 0.50, 0.75]
    frames_found = 0

    for col, position in enumerate(positions):
        frame_number = min(
            int(total_frames * position),
            total_frames - 1
        )

        cap.set(cv2.CAP_PROP_POS_FRAMES, frame_number)
        ret, frame = cap.read()

        if not ret:
            print(f"Could not read frame at {frame_number}")
            continue

        frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
        image = Image.fromarray(frame)
        image.thumbnail((thumb_width, thumb_height))

        x = col * (thumb_width + 20) + 10
        y = index * cell_height + 35

        sheet.paste(image, (x, y))
        draw.text(
            (x, y - 20),
            f"Video {index + 1} - Frame {col + 1}",
            fill="black"
        )

        frames_found += 1

    cap.release()

    draw.text(
        (10, index * cell_height + 5),
        f"{index + 1}. {video_path.name[:90]}",
        fill="blue"
    )

    draw.text(
        (10, index * cell_height + 255),
        f"Actual: FAKE | Predicted: REAL | "
        f"Fake probability: {row.fake_probability:.4f}",
        fill="red"
    )

    if frames_found > 0:
        successful += 1
    else:
        failed += 1

# Save contact sheet
contact_sheet_path = OUTPUT_DIR / "misclassified_contact_sheet.jpg"
sheet.save(contact_sheet_path, quality=90)

print("\n===== INSPECTION COMPLETE =====")
print("Videos processed:", successful)
print("Videos failed:", failed)
print("Contact sheet:", contact_sheet_path.resolve())
