
import torch
import pandas as pd
import numpy as np

from pathlib import Path
from PIL import Image
from torchvision import models, transforms
from torch.utils.data import Dataset, DataLoader
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    balanced_accuracy_score,
    roc_auc_score,
    confusion_matrix
)

# ==========================================
# PATHS
# ==========================================

ROOT = Path(__file__).resolve().parent.parent

MANIFEST = ROOT / "training" / "frame_manifest.csv"
CHECKPOINT = ROOT / "training" / "model_output" / "best_resnet18.pth"

OUTPUT_FILE = (
    ROOT / "training" / "model_output" /
    "validation_mean_vs_max_comparison.csv"
)

FRAME_OUTPUT = (
    ROOT / "training" / "model_output" /
    "validation_all_frame_predictions.csv"
)

DEVICE = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

THRESHOLD = 0.5
BATCH_SIZE = 8

# ==========================================
# LOAD VALIDATION MANIFEST
# ==========================================

print("===== VALIDATION AGGREGATION COMPARISON =====")
print("Device:", DEVICE)

if DEVICE.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))

manifest = pd.read_csv(MANIFEST)

frames = manifest[
    manifest["split"] == "validation"
].copy().reset_index(drop=True)

if frames.empty:
    raise ValueError("No validation frames found.")

if not frames["frame_path"].apply(
    lambda p: Path(p).is_file()
).all():
    raise FileNotFoundError(
        "One or more validation frame files are missing."
    )

label_counts = frames.groupby("video_path")[
    "visual_label"
].nunique()

if (label_counts > 1).any():
    raise ValueError("Some videos have conflicting labels.")

print("Validation frames:", len(frames))
print("Validation videos:", frames["video_path"].nunique())

# ==========================================
# IMAGE TRANSFORM
# ==========================================

transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])

class ValidationDataset(Dataset):

    def __init__(self, dataframe):
        self.data = dataframe

    def __len__(self):
        return len(self.data)

    def __getitem__(self, index):
        row = self.data.iloc[index]

        image = Image.open(
            row["frame_path"]
        ).convert("RGB")

        return transform(image)

# ==========================================
# LOAD RESNET18
# ==========================================

model = models.resnet18(weights=None)
model.fc = torch.nn.Linear(
    model.fc.in_features, 2
)

checkpoint = torch.load(
    CHECKPOINT,
    map_location=DEVICE,
    weights_only=True
)

model.load_state_dict(
    checkpoint["model_state_dict"]
)

model.to(DEVICE)
model.eval()

print("ResNet18 checkpoint loaded.")

# ==========================================
# FRAME-LEVEL INFERENCE
# ==========================================

dataset = ValidationDataset(frames)

loader = DataLoader(
    dataset,
    batch_size=BATCH_SIZE,
    shuffle=False,
    num_workers=0
)

all_probabilities = []

with torch.no_grad():

    for batch_index, images in enumerate(loader):

        images = images.to(DEVICE)

        if DEVICE.type == "cuda":
            with torch.autocast(device_type="cuda"):
                outputs = model(images)
        else:
            outputs = model(images)

        probabilities = torch.softmax(
            outputs.float(), dim=1
        )[:, 1]

        all_probabilities.extend(
            probabilities.cpu().numpy().tolist()
        )

        if (batch_index + 1) % 100 == 0:
            print(
                "Processed batches:",
                batch_index + 1
            )

frames["fake_probability"] = all_probabilities

frames.to_csv(FRAME_OUTPUT, index=False)

print("Frame predictions saved.")

# ==========================================
# VIDEO-LEVEL AGGREGATION
# ==========================================

video_results = (
    frames.groupby("video_path")
    .agg(
        actual_label=("visual_label", "first"),
        mean_probability=("fake_probability", "mean"),
        max_probability=("fake_probability", "max"),
        frame_count=("frame_path", "count")
    )
    .reset_index()
)

video_results["mean_prediction"] = (
    video_results["mean_probability"] >= THRESHOLD
).astype(int)

video_results["max_prediction"] = (
    video_results["max_probability"] >= THRESHOLD
).astype(int)

# ==========================================
# METRICS
# ==========================================

def evaluate_method(name, y_true, probabilities, predictions):

    print(f"\n===== {name} =====")

    print("Accuracy:",
          round(accuracy_score(y_true, predictions), 4))

    print("Precision:",
          round(precision_score(
              y_true, predictions, zero_division=0
          ), 4))

    print("Recall:",
          round(recall_score(
              y_true, predictions, zero_division=0
          ), 4))

    print("F1 Score:",
          round(f1_score(
              y_true, predictions, zero_division=0
          ), 4))

    print("Balanced Accuracy:",
          round(balanced_accuracy_score(
              y_true, predictions
          ), 4))

    print("ROC AUC:",
          round(roc_auc_score(
              y_true, probabilities
          ), 4))

    print("Confusion Matrix [Real, Fake]:")
    print(confusion_matrix(
        y_true, predictions, labels=[0, 1]
    ))

y_true = video_results["actual_label"].astype(int).to_numpy()

evaluate_method(
    "MEAN AGGREGATION",
    y_true,
    video_results["mean_probability"].to_numpy(),
    video_results["mean_prediction"].to_numpy()
)

evaluate_method(
    "MAX AGGREGATION",
    y_true,
    video_results["max_probability"].to_numpy(),
    video_results["max_prediction"].to_numpy()
)

# ==========================================
# SAVE COMPARISON
# ==========================================

video_results["video_name"] = (
    video_results["video_path"].apply(
        lambda p: Path(p).name
    )
)

video_results.to_csv(
    OUTPUT_FILE, index=False
)

print("\n===== COMPARISON COMPLETE =====")
print("Videos evaluated:", len(video_results))
print("Frames evaluated:", len(frames))
print("Mean detected fake videos:",
      int(video_results["mean_prediction"].sum()))
print("Max detected fake videos:",
      int(video_results["max_prediction"].sum()))

print("Video results:", OUTPUT_FILE)
print("Frame results:", FRAME_OUTPUT)
