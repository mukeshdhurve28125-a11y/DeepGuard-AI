
from pathlib import Path
import re

import cv2
import numpy as np
import pandas as pd
import torch
import torch.nn as nn

from PIL import Image
from torchvision import models, transforms
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    balanced_accuracy_score,
    confusion_matrix,
    classification_report,
    roc_auc_score
)

# ---------------- CONFIGURATION ----------------

MANIFEST = Path("training/frame_manifest.csv")
CHECKPOINT = Path("training/model_output/best_resnet18.pth")

OUTPUT_DIR = Path("training/model_output")
OUTPUT_CSV = OUTPUT_DIR / "test_10frame_predictions.csv"
OUTPUT_REPORT = OUTPUT_DIR / "test_10frame_report.txt"

FRAMES_PER_VIDEO = 10

# ---------------- DEVICE ----------------

device = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

print("\n===== DEVICE INFORMATION =====")
print("Device:", device)

if device.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))

# ---------------- TRANSFORM ----------------

transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])

# ---------------- LOAD MODEL ----------------

print("\n===== LOADING RESNET18 =====")

model = models.resnet18(weights=None)
model.fc = nn.Linear(model.fc.in_features, 2)

checkpoint = torch.load(
    CHECKPOINT,
    map_location=device,
    weights_only=True
)

model.load_state_dict(checkpoint["model_state_dict"])
model.to(device)
model.eval()

print("Model loaded successfully.")
print("Original checkpoint epoch:", checkpoint["epoch"])

# ---------------- LOAD TEST VIDEOS ----------------

print("\n===== LOADING TEST VIDEOS =====")

manifest = pd.read_csv(MANIFEST)

test_data = manifest[
    manifest["split"] == "test"
][["video_path", "visual_label"]].drop_duplicates()

test_data = test_data.reset_index(drop=True)

print("Test videos:", len(test_data))
print("Label distribution:")
print(test_data["visual_label"].value_counts())

# ---------------- VIDEO PREDICTION ----------------

results = []
failed_videos = []

print("\n===== RUNNING FULL 10-FRAME EVALUATION =====")

for index, row in test_data.iterrows():

    video_path = str(row["video_path"])
    actual_label = int(row["visual_label"])

    cap = cv2.VideoCapture(video_path)

    if not cap.isOpened():
        failed_videos.append(video_path)
        continue

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

    if total_frames < 1:
        cap.release()
        failed_videos.append(video_path)
        continue

    positions = np.linspace(
        0,
        total_frames - 1,
        FRAMES_PER_VIDEO,
        dtype=int
    )

    tensors = []

    for position in positions:

        cap.set(cv2.CAP_PROP_POS_FRAMES, int(position))

        ret, frame = cap.read()

        if not ret:
            continue

        frame = cv2.cvtColor(
            frame,
            cv2.COLOR_BGR2RGB
        )

        image = Image.fromarray(frame)
        tensors.append(transform(image))

    cap.release()

    if not tensors:
        failed_videos.append(video_path)
        continue

    batch = torch.stack(tensors).to(device)

    with torch.inference_mode():

        with torch.amp.autocast(
            device_type=device.type,
            enabled=(device.type == "cuda")
        ):
            logits = model(batch)
            probabilities = torch.softmax(
                logits, dim=1
            )[:, 1]

    fake_probability = probabilities.float().mean().item()

    predicted_label = int(fake_probability >= 0.5)

    category_match = re.search(
        r"(FakeVideo-FakeAudio|FakeVideo-RealAudio|RealVideo-FakeAudio|RealVideo-RealAudio)",
        video_path
    )

    video_category = (
        category_match.group(1)
        if category_match else "Unknown"
    )

    results.append({
        "video_path": video_path,
        "video_category": video_category,
        "label": actual_label,
        "fake_probability": fake_probability,
        "frame_count": len(tensors),
        "predicted_label": predicted_label
    })

    if (index + 1) % 100 == 0:
        print(
            f"Processed {index + 1}/{len(test_data)} videos"
        )

# ---------------- SAVE PREDICTIONS ----------------

df = pd.DataFrame(results)

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

df.to_csv(OUTPUT_CSV, index=False)

print("\n===== PREDICTION EXTRACTION COMPLETE =====")
print("Successful videos:", len(df))
print("Failed videos:", len(failed_videos))

# ---------------- EVALUATION ----------------

if len(df) == 0:
    raise RuntimeError("No test videos were successfully evaluated.")

y_true = df["label"]
y_pred = df["predicted_label"]
y_prob = df["fake_probability"]

accuracy = accuracy_score(y_true, y_pred)
precision = precision_score(y_true, y_pred, zero_division=0)
recall = recall_score(y_true, y_pred, zero_division=0)
f1 = f1_score(y_true, y_pred, zero_division=0)
balanced_acc = balanced_accuracy_score(y_true, y_pred)

cm = confusion_matrix(y_true, y_pred, labels=[0, 1])

auc = (
    roc_auc_score(y_true, y_prob)
    if len(y_true.unique()) == 2 else float("nan")
)

report = classification_report(
    y_true,
    y_pred,
    labels=[0, 1],
    target_names=["Real", "Fake"],
    zero_division=0
)

print("\n======================================")
print("       FULL 10-FRAME TEST RESULTS")
print("======================================")

print("Videos evaluated:", len(df))
print(f"Accuracy:           {accuracy:.4f}")
print(f"Precision:          {precision:.4f}")
print(f"Recall:             {recall:.4f}")
print(f"F1 Score:           {f1:.4f}")
print(f"Balanced Accuracy:  {balanced_acc:.4f}")
print(f"ROC AUC:            {auc:.4f}")

print("\nConfusion Matrix [Real, Fake]:")
print(cm)

print("\nClassification Report:")
print(report)

# ---------------- CATEGORY ANALYSIS ----------------

df["correct"] = df["label"] == df["predicted_label"]

print("\n===== CATEGORY PERFORMANCE =====")

category_results = df.groupby("video_category").agg(
    videos=("video_path", "size"),
    correct=("correct", "sum"),
    accuracy=("correct", "mean")
)

print(category_results.to_string())

# ---------------- COMPARE ORIGINAL 3-FRAME RESULTS ----------------

original_file = OUTPUT_DIR / "test_video_predictions.csv"

if original_file.exists():

    original = pd.read_csv(original_file)

    comparison = df.merge(
        original[["video_path", "predicted_label"]],
        on="video_path",
        suffixes=("_10frame", "_3frame")
    )

    original_accuracy = accuracy_score(
        comparison["label"],
        comparison["predicted_label_3frame"]
    )

    new_accuracy = accuracy_score(
        comparison["label"],
        comparison["predicted_label_10frame"]
    )

    print("\n===== 3-FRAME VS 10-FRAME =====")
    print(f"Original 3-frame accuracy: {original_accuracy:.4f}")
    print(f"New 10-frame accuracy:    {new_accuracy:.4f}")
    print("Videos compared:", len(comparison))

# ---------------- SAVE REPORT ----------------

with open(OUTPUT_REPORT, "w", encoding="utf-8") as file:

    file.write("FULL 10-FRAME RESNET18 TEST EVALUATION\n\n")
    file.write(f"Videos evaluated: {len(df)}\n")
    file.write(f"Failed videos: {len(failed_videos)}\n")
    file.write(f"Accuracy: {accuracy:.4f}\n")
    file.write(f"Precision: {precision:.4f}\n")
    file.write(f"Recall: {recall:.4f}\n")
    file.write(f"F1 Score: {f1:.4f}\n")
    file.write(f"Balanced Accuracy: {balanced_acc:.4f}\n")
    file.write(f"ROC AUC: {auc:.4f}\n\n")
    file.write("Confusion Matrix [Real, Fake]:\n")
    file.write(str(cm))
    file.write("\n\nClassification Report:\n")
    file.write(report)
    file.write("\n\nCategory Performance:\n")
    file.write(category_results.to_string())

print("\n===== FILES SAVED =====")
print("Predictions:", OUTPUT_CSV.resolve())
print("Report:", OUTPUT_REPORT.resolve())

if failed_videos:
    failed_file = OUTPUT_DIR / "test_10frame_failed_videos.txt"
    failed_file.write_text(
        "\n".join(failed_videos),
        encoding="utf-8"
    )
    print("Failed video list:", failed_file.resolve())

print("\n===== FULL 10-FRAME EVALUATION COMPLETE =====")
