from pathlib import Path

import numpy as np
import pandas as pd
from PIL import Image

import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader
from torchvision import models, transforms

from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    confusion_matrix,
    balanced_accuracy_score,
    classification_report,
    roc_auc_score
)


# ---------------- CONFIGURATION ----------------

BATCH_SIZE = 8

MANIFEST = Path("training/frame_manifest.csv")
CHECKPOINT = Path("training/model_output/best_resnet18.pth")

OUTPUT_DIR = Path("training/model_output")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

PREDICTIONS_FILE = OUTPUT_DIR / "validation_video_predictions.csv"
METRICS_FILE = OUTPUT_DIR / "validation_evaluation_report.txt"


# ---------------- DEVICE ----------------

device = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

print("\n===== DEVICE INFORMATION =====")
print("Device:", device)

if device.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))


# ---------------- LOAD TEST DATA ----------------

print("\n===== LOADING TEST DATA =====")

df = pd.read_csv(MANIFEST)

required_columns = [
    "frame_path",
    "video_path",
    "split",
    "visual_label"
]

for column in required_columns:
    if column not in df.columns:
        raise ValueError(f"Missing column: {column}")

test_df = df[df["split"] == "validation"].copy()

if test_df.empty:
    raise ValueError("No test data found.")

print("Test frames:", len(test_df))
print("\nTest label distribution:")
print(test_df["visual_label"].value_counts().sort_index())

# Verify each video has exactly 3 frames.
frame_counts = test_df.groupby("video_path").size()

if not (frame_counts == 3).all():
    raise ValueError(
        "Some test videos do not have exactly 3 frames."
    )

# Verify each video has only one label.
label_counts = test_df.groupby("video_path")[
    "visual_label"
].nunique()

if not (label_counts == 1).all():
    raise ValueError(
        "Conflicting labels found for a test video."
    )

print("Unique test videos:", len(frame_counts))
print("All test videos have exactly 3 frames.")


# ---------------- IMAGE TRANSFORMS ----------------

test_transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])


# ---------------- DATASET ----------------

class DeepfakeTestDataset(Dataset):

    def __init__(self, dataframe, transform):
        self.data = dataframe.reset_index(drop=True)
        self.transform = transform

    def __len__(self):
        return len(self.data)

    def __getitem__(self, index):
        row = self.data.iloc[index]

        image = Image.open(
            row["frame_path"]
        ).convert("RGB")

        image = self.transform(image)

        label = int(row["visual_label"])
        video_path = str(row["video_path"])

        return image, label, video_path


test_dataset = DeepfakeTestDataset(
    test_df,
    test_transform
)

test_loader = DataLoader(
    test_dataset,
    batch_size=BATCH_SIZE,
    shuffle=False,
    num_workers=0,
    pin_memory=(device.type == "cuda")
)


# ---------------- LOAD TRAINED MODEL ----------------

print("\n===== LOADING TRAINED RESNET18 =====")

if not CHECKPOINT.exists():
    raise FileNotFoundError(
        f"Model checkpoint not found: {CHECKPOINT}"
    )

# No pretrained weights download is needed.
model = models.resnet18(weights=None)

model.fc = nn.Linear(
    model.fc.in_features,
    2
)

checkpoint = torch.load(
    CHECKPOINT,
    map_location=device,
    weights_only=True
)

if checkpoint.get("architecture") != "ResNet18":
    raise ValueError("Unexpected model architecture.")

model.load_state_dict(
    checkpoint["model_state_dict"]
)

model = model.to(device)
model.eval()

print("Trained model loaded successfully.")
print("Best checkpoint epoch:", checkpoint["epoch"])
print("Checkpoint validation metrics:")
print(checkpoint["validation_metrics"])


# ---------------- TEST PREDICTIONS ----------------

print("\n===== RUNNING TEST EVALUATION =====")

predictions = []

with torch.inference_mode():

    for batch_index, (images, labels, video_paths) in enumerate(
        test_loader,
        start=1
    ):

        images = images.to(device)

        with torch.amp.autocast(
            device_type="cuda",
            enabled=(device.type == "cuda")
        ):

            outputs = model(images)

            probabilities = torch.softmax(
                outputs,
                dim=1
            )[:, 1]

        probabilities = probabilities.cpu().numpy()

        for i in range(len(labels)):

            predictions.append({
                "video_path": video_paths[i],
                "label": int(labels[i]),
                "fake_probability": float(probabilities[i])
            })

        if batch_index % 500 == 0:
            print(
                f"Processed batches: {batch_index}/"
                f"{len(test_loader)}"
            )


# ---------------- VIDEO LEVEL AGGREGATION ----------------

print("\n===== VIDEO LEVEL PREDICTIONS =====")

frame_results = pd.DataFrame(predictions)

video_results = frame_results.groupby(
    "video_path"
).agg(
    label=("label", "first"),
    fake_probability=("fake_probability", "mean"),
    frame_count=("fake_probability", "count")
).reset_index()

if not (video_results["frame_count"] == 3).all():
    raise ValueError(
        "Video-level aggregation did not produce 3 frames per video."
    )

video_results["predicted_label"] = (
    video_results["fake_probability"] >= 0.5
).astype(int)

y_true = video_results["label"].to_numpy()
y_pred = video_results["predicted_label"].to_numpy()
y_prob = video_results["fake_probability"].to_numpy()


# ---------------- METRICS ----------------

accuracy = accuracy_score(y_true, y_pred)

precision = precision_score(
    y_true, y_pred, zero_division=0
)

recall = recall_score(
    y_true, y_pred, zero_division=0
)

f1 = f1_score(
    y_true, y_pred, zero_division=0
)

balanced_acc = balanced_accuracy_score(
    y_true, y_pred
)

cm = confusion_matrix(
    y_true,
    y_pred,
    labels=[0, 1]
)

roc_auc = roc_auc_score(y_true, y_prob)

report = classification_report(
    y_true,
    y_pred,
    labels=[0, 1],
    target_names=["Real", "Fake"],
    zero_division=0
)


# ---------------- DISPLAY RESULTS ----------------

print("\n======================================")
print("       FINAL TEST RESULTS")
print("======================================")

print("Test videos:", len(video_results))
print(f"Accuracy:           {accuracy:.4f}")
print(f"Precision:          {precision:.4f}")
print(f"Recall:             {recall:.4f}")
print(f"F1 Score:           {f1:.4f}")
print(f"Balanced Accuracy:  {balanced_acc:.4f}")
print(f"ROC AUC:            {roc_auc:.4f}")

print("\nConfusion Matrix [Real, Fake]:")
print(cm)

print("\nClassification Report:")
print(report)


# ---------------- SAVE RESULTS ----------------

video_results.to_csv(
    PREDICTIONS_FILE,
    index=False
)

with open(
    METRICS_FILE,
    "w",
    encoding="utf-8"
) as file:

    file.write("DEEPGUARD AI - RESNET18 TEST EVALUATION\n")
    file.write("=" * 45 + "\n\n")

    file.write(f"Test videos: {len(video_results)}\n")
    file.write(f"Accuracy: {accuracy:.4f}\n")
    file.write(f"Precision: {precision:.4f}\n")
    file.write(f"Recall: {recall:.4f}\n")
    file.write(f"F1 Score: {f1:.4f}\n")
    file.write(f"Balanced Accuracy: {balanced_acc:.4f}\n")
    file.write(f"ROC AUC: {roc_auc:.4f}\n\n")

    file.write("Confusion Matrix [Real, Fake]:\n")
    file.write(str(cm))
    file.write("\n\nClassification Report:\n")
    file.write(report)

print("\n===== FILES SAVED =====")
print("Predictions:", PREDICTIONS_FILE.resolve())
print("Metrics:", METRICS_FILE.resolve())

print("\n===== TEST EVALUATION COMPLETE =====")
