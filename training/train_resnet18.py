
from pathlib import Path
import random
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
    balanced_accuracy_score
)

# ---------------- CONFIGURATION ----------------

SEED = 42
BATCH_SIZE = 8
EPOCHS = 5
LEARNING_RATE = 0.0001

MANIFEST = Path("training/frame_manifest.csv")
OUTPUT_DIR = Path("training/model_output")

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

BEST_MODEL = OUTPUT_DIR / "best_resnet18.pth"
HISTORY_FILE = OUTPUT_DIR / "training_history.csv"

# ---------------- REPRODUCIBILITY ----------------

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

if torch.cuda.is_available():
    torch.cuda.manual_seed_all(SEED)

device = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

print("\n===== DEVICE INFORMATION =====")
print("Device:", device)

if device.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))
    print(
        "GPU memory:",
        round(
            torch.cuda.get_device_properties(0).total_memory
            / (1024 ** 3), 2
        ),
        "GB"
    )

# ---------------- LOAD MANIFEST ----------------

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

train_df = df[df["split"] == "train"].copy()
val_df = df[df["split"] == "validation"].copy()

print("\n===== DATASET INFORMATION =====")
print("Training frames:", len(train_df))
print("Validation frames:", len(val_df))

print("\nTraining labels:")
print(train_df["visual_label"].value_counts().sort_index())

print("\nValidation labels:")
print(val_df["visual_label"].value_counts().sort_index())

# ---------------- IMAGE TRANSFORMS ----------------

train_transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.RandomHorizontalFlip(p=0.5),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])

val_transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])

# ---------------- DATASET CLASS ----------------

class DeepfakeDataset(Dataset):

    def __init__(self, dataframe, transform):
        self.data = dataframe.reset_index(drop=True)
        self.transform = transform

    def __len__(self):
        return len(self.data)

    def __getitem__(self, index):
        row = self.data.iloc[index]

        image_path = row["frame_path"]
        label = int(row["visual_label"])

        image = Image.open(image_path).convert("RGB")
        image = self.transform(image)

        return image, label, str(row["video_path"])


train_dataset = DeepfakeDataset(
    train_df, train_transform
)

val_dataset = DeepfakeDataset(
    val_df, val_transform
)

train_loader = DataLoader(
    train_dataset,
    batch_size=BATCH_SIZE,
    shuffle=True,
    num_workers=0,
    pin_memory=(device.type == "cuda")
)

val_loader = DataLoader(
    val_dataset,
    batch_size=BATCH_SIZE,
    shuffle=False,
    num_workers=0,
    pin_memory=(device.type == "cuda")
)

# ---------------- MODEL ----------------

print("\n===== LOADING RESNET18 =====")

weights = models.ResNet18_Weights.DEFAULT
model = models.resnet18(weights=weights)

model.fc = nn.Linear(
    model.fc.in_features, 2
)

model = model.to(device)

print("ResNet18 loaded successfully.")

# ---------------- CLASS WEIGHTS ----------------

class_counts = (
    train_df["visual_label"]
    .value_counts()
    .reindex([0, 1], fill_value=0)
    .to_numpy()
)

if np.any(class_counts == 0):
    raise ValueError("A training class has no samples.")

total = class_counts.sum()

class_weights = total / (2.0 * class_counts)

class_weights = torch.tensor(
    class_weights,
    dtype=torch.float32,
    device=device
)

print("\nClass counts [real, fake]:", class_counts)
print("Class weights:", class_weights.tolist())

criterion = nn.CrossEntropyLoss(
    weight=class_weights
)

optimizer = torch.optim.AdamW(
    model.parameters(),
    lr=LEARNING_RATE,
    weight_decay=0.0001
)

scaler = torch.cuda.amp.GradScaler(
    enabled=(device.type == "cuda")
)

# ---------------- EVALUATION ----------------

def evaluate_video_level(model, loader):

    model.eval()

    predictions = []

    with torch.no_grad():

        for images, labels, video_paths in loader:

            images = images.to(device)

            with torch.cuda.amp.autocast(
                enabled=(device.type == "cuda")
            ):
                outputs = model(images)
                probabilities = torch.softmax(
                    outputs, dim=1
                )[:, 1]

            for i in range(len(labels)):
                predictions.append({
                    "video_path": video_paths[i],
                    "label": int(labels[i]),
                    "fake_probability": float(
                        probabilities[i].cpu()
                    )
                })

    result = pd.DataFrame(predictions)

    # Average the three frame predictions per video
    videos = result.groupby("video_path").agg(
        label=("label", "first"),
        fake_probability=("fake_probability", "mean")
    ).reset_index()

    y_true = videos["label"].to_numpy()

    y_pred = (
        videos["fake_probability"].to_numpy() >= 0.5
    ).astype(int)

    metrics = {
        "accuracy": accuracy_score(y_true, y_pred),
        "precision": precision_score(
            y_true, y_pred, zero_division=0
        ),
        "recall": recall_score(
            y_true, y_pred, zero_division=0
        ),
        "f1": f1_score(
            y_true, y_pred, zero_division=0
        ),
        "balanced_accuracy": balanced_accuracy_score(
            y_true, y_pred
        ),
        "confusion_matrix": confusion_matrix(
            y_true, y_pred, labels=[0, 1]
        ).tolist()
    }

    return metrics

# ---------------- TRAINING LOOP ----------------

history = []
best_f1 = -1.0

print("\n===== STARTING MODEL TRAINING =====")

for epoch in range(EPOCHS):

    model.train()

    running_loss = 0.0
    correct = 0
    total_samples = 0

    for batch_index, (images, labels, _) in enumerate(
        train_loader, start=1
    ):

        images = images.to(device)
        labels = labels.to(device)

        optimizer.zero_grad(set_to_none=True)

        with torch.cuda.amp.autocast(
            enabled=(device.type == "cuda")
        ):
            outputs = model(images)
            loss = criterion(outputs, labels)

        scaler.scale(loss).backward()
        scaler.step(optimizer)
        scaler.update()

        running_loss += loss.item() * images.size(0)

        predictions = outputs.argmax(dim=1)

        correct += (
            predictions == labels
        ).sum().item()

        total_samples += labels.size(0)

        if batch_index % 500 == 0:
            print(
                f"Epoch {epoch + 1}/{EPOCHS} | "
                f"Batch {batch_index}/{len(train_loader)}"
            )

    train_loss = running_loss / total_samples
    train_accuracy = correct / total_samples

    val_metrics = evaluate_video_level(
        model, val_loader
    )

    print(f"\n===== EPOCH {epoch + 1}/{EPOCHS} =====")
    print(f"Training loss: {train_loss:.4f}")
    print(f"Training frame accuracy: {train_accuracy:.4f}")
    print(
        f"Validation video accuracy: "
        f"{val_metrics['accuracy']:.4f}"
    )
    print(
        f"Validation video precision: "
        f"{val_metrics['precision']:.4f}"
    )
    print(
        f"Validation video recall: "
        f"{val_metrics['recall']:.4f}"
    )
    print(
        f"Validation video F1: "
        f"{val_metrics['f1']:.4f}"
    )
    print(
        f"Validation balanced accuracy: "
        f"{val_metrics['balanced_accuracy']:.4f}"
    )
    print(
        "Confusion matrix [real, fake]:",
        val_metrics["confusion_matrix"]
    )

    history.append({
        "epoch": epoch + 1,
        "train_loss": train_loss,
        "train_frame_accuracy": train_accuracy,
        "validation_video_accuracy": val_metrics["accuracy"],
        "validation_video_precision": val_metrics["precision"],
        "validation_video_recall": val_metrics["recall"],
        "validation_video_f1": val_metrics["f1"],
        "validation_balanced_accuracy": (
            val_metrics["balanced_accuracy"]
        )
    })

    # Save the best model using validation video-level F1
    if val_metrics["f1"] > best_f1:

        best_f1 = val_metrics["f1"]

        torch.save({
            "epoch": epoch + 1,
            "model_state_dict": model.state_dict(),
            "class_weights": class_weights.cpu(),
            "validation_metrics": val_metrics,
            "architecture": "ResNet18",
            "num_classes": 2,
            "image_size": 224
        }, BEST_MODEL)

        print("BEST MODEL CHECKPOINT SAVED.")

    pd.DataFrame(history).to_csv(
        HISTORY_FILE, index=False
    )

print("\n===== TRAINING FINISHED =====")
print("Best validation video F1:", best_f1)
print("Best model:", BEST_MODEL.resolve())
print("Training history:", HISTORY_FILE.resolve())

print("\n===== COMPLETE =====")
