
import os
import cv2
import pandas as pd
import numpy as np
import hashlib
from tqdm import tqdm

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MANIFEST = os.path.join(ROOT, "training", "frame_manifest.csv")
MODEL = os.path.join(
    ROOT, "training", "models",
    "face_detection_yunet_2023mar.onnx"
)

OUTPUT = os.path.join(ROOT, "training", "face_frames_full")
OUTPUT_MANIFEST = os.path.join(
    ROOT, "training", "face_frame_manifest.csv"
)
ERROR_LOG = os.path.join(
    ROOT, "training", "face_extraction_errors.csv"
)

os.makedirs(OUTPUT, exist_ok=True)

print("===== LOADING FRAME MANIFEST =====")
df = pd.read_csv(MANIFEST)
print("Total frames:", len(df))

print("\n===== LOADING YUNET =====")
detector = cv2.FaceDetectorYN.create(
    MODEL, "", (320, 320),
    0.8, 0.3, 5000
)
print("YuNet loaded successfully.")

results = []
errors = []

print("\n===== STARTING FACE EXTRACTION =====")

for row in tqdm(df.itertuples(index=False), total=len(df)):

    frame_path = row.frame_path

    try:
        image = cv2.imread(frame_path)

        if image is None:
            errors.append({
                "frame_path": frame_path,
                "reason": "Image could not be read"
            })
            continue

        height, width = image.shape[:2]
        detector.setInputSize((width, height))

        _, faces = detector.detect(image)

        if faces is None or len(faces) == 0:
            errors.append({
                "frame_path": frame_path,
                "reason": "No face detected"
            })
            continue

        # Select the largest detected face
        face = max(
            faces,
            key=lambda f: f[2] * f[3]
        )

        x, y, w, h = face[:4]

        # Square crop with padding
        center_x = x + w / 2
        center_y = y + h / 2

        side = int(max(w, h) * 1.5)
        side = max(side, 32)

        x1 = int(center_x - side / 2)
        y1 = int(center_y - side / 2)
        x2 = x1 + side
        y2 = y1 + side

        # Add black padding where crop extends beyond image
        crop = np.zeros((side, side, 3), dtype=np.uint8)

        src_x1 = max(0, x1)
        src_y1 = max(0, y1)
        src_x2 = min(width, x2)
        src_y2 = min(height, y2)

        dst_x1 = src_x1 - x1
        dst_y1 = src_y1 - y1
        dst_x2 = dst_x1 + (src_x2 - src_x1)
        dst_y2 = dst_y1 + (src_y2 - src_y1)

        crop[dst_y1:dst_y2, dst_x1:dst_x2] = image[
            src_y1:src_y2, src_x1:src_x2
        ]

        face_224 = cv2.resize(
            crop, (224, 224),
            interpolation=cv2.INTER_AREA
        )

        # Stable unique output filename
        key = (
            str(row.split) + "|" +
            str(row.frame_path)
        )
        filename = hashlib.sha256(
            key.encode("utf-8")
        ).hexdigest()[:16] + ".jpg"

        output_dir = os.path.join(OUTPUT, str(row.split))
        os.makedirs(output_dir, exist_ok=True)

        output_path = os.path.join(output_dir, filename)

        saved = cv2.imwrite(output_path, face_224)

        if not saved:
            errors.append({
                "frame_path": frame_path,
                "reason": "Face crop could not be saved"
            })
            continue

        results.append({
            "face_path": output_path,
            "frame_path": row.frame_path,
            "video_path": row.video_path,
            "split": row.split,
            "visual_label": row.visual_label,
            "type": row.type,
            "frame_number": row.frame_number,
            "identity_group": row.identity_group
        })

    except Exception as e:
        errors.append({
            "frame_path": frame_path,
            "reason": str(e)
        })

print("\n===== SAVING RESULTS =====")

result_df = pd.DataFrame(results)
error_df = pd.DataFrame(errors)

result_df.to_csv(OUTPUT_MANIFEST, index=False)
error_df.to_csv(ERROR_LOG, index=False)

print("\n===== FACE EXTRACTION SUMMARY =====")
print("Original frames:", len(df))
print("Successful face crops:", len(result_df))
print("Failed frames:", len(error_df))

if len(result_df) > 0:
    print("\nCounts by split and label:")
    print(
        result_df.groupby(
            ["split", "visual_label"]
        ).size().to_string()
    )

if len(error_df) > 0:
    print("\nFailure reasons:")
    print(error_df["reason"].value_counts().to_string())

print("\nFace manifest:", OUTPUT_MANIFEST)
print("Error log:", ERROR_LOG)
print("\n===== COMPLETE =====")
