
import os
import copy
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
    balanced_accuracy_score,
    confusion_matrix
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MANIFEST = os.path.join(ROOT, "training", "face_frame_manifest.csv")
OUTPUT = os.path.join(ROOT, "training", "model_output")

os.makedirs(OUTPUT, exist_ok=True)

CHECKPOINT = os.path.join(
    OUTPUT, "best_resnet18_faces.pth"
)
HISTORY = os.path.join(
    OUTPUT, "face_training_history.csv"
)

BATCH_SIZE = 8
EPOCHS = 5
LEARNING_RATE = 1e-4
IMAGE_SIZE = 224

torch.manual_seed(42)
np.random.seed(42)

device = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

print("===== DEVICE INFORMATION =====")
print("Device:", device)

if device.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))

print("\n===== LOADING FACE DATASET =====")

df = pd.read_csv(MANIFEST)

train_df = df[df["split"] == "train"].copy()
val_df = df[df["split"] == "validation"].copy()

print("Training face crops:", len(train_df))
print("Validation face crops:", len(val_df))

print("\nTraining labels:")
print(train_df["visual_label"].value_counts().sort_index())

print("\nValidation labels:")
print(val_df["visual_label"].value_counts().sort_index())


class FaceDataset(Dataset):

    def __init__(self, dataframe, transform=None):
        self.data = dataframe.reset_index(drop=True)
        self.transform = transform

    def __len__(self):
        return len(self.data)

    def __getitem__(self, index):

        row = self.data.iloc[index]

        image = Image.open(row["face_path"]).convert("RGB")
        label = int(row["visual_label"])

        if self.transform:
            image = self.transform(image)

        return image, label, row["video_path"]


train_transform = transforms.Compose([
    transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
    transforms.RandomHorizontalFlip(p=0.5),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])

val_transform = transforms.Compose([
    transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])

train_dataset = FaceDataset(train_df, train_transform)
val_dataset = FaceDataset(val_df, val_transform)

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

print("\n===== CALCULATING CLASS WEIGHTS =====")

counts = train_df["visual_label"].value_counts().sort_index()

class_weights = len(train_df) / (
    2.0 * counts.reindex([0, 1]).values
)

class_weights = torch.tensor(
    class_weights,
    dtype=torch.float32,
    device=device
)

print("Class weights:", class_weights.tolist())

print("\n===== LOADING RESNET18 =====")

weights = models.ResNet18_Weights.DEFAULT
model = models.resnet18(weights=weights)

model.fc = nn.Linear(model.fc.in_features, 2)
model = model.to(device)

criterion = nn.CrossEntropyLoss(
    weight=class_weights
)

optimizer = torch.optim.AdamW(
    model.parameters(),
    lr=LEARNING_RATE,
    weight_decay=1e-4
)

use_amp = device.type == "cuda"

scaler = torch.amp.GradScaler(
    "cuda",
    enabled=use_amp
)

print("Model loaded successfully.")

def validate():

    model.eval()

    video_probabilities = {}
    video_labels = {}

    with torch.no_grad():

        for images, labels, video_paths in val_loader:

            images = images.to(
                device,
                non_blocking=True
            )

            with torch.amp.autocast(
                device_type=device.type,
                enabled=use_amp
            ):
                outputs = model(images)

            probabilities = torch.softmax(
                outputs.float(), dim=1
            )[:, 1].cpu().numpy()

            labels = labels.numpy()

            for path, label, probability in zip(
                video_paths, labels, probabilities
            ):

                video_probabilities.setdefault(
                    path, []
                ).append(float(probability))

                video_labels[path] = int(label)

    paths = list(video_probabilities.keys())

    y_true = np.array([
        video_labels[path] for path in paths
    ])

    y_prob = np.array([
        np.mean(video_probabilities[path])
        for path in paths
    ])

    y_pred = (y_prob >= 0.5).astype(int)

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


print("\n===== STARTING FACE MODEL TRAINING =====")

best_f1 = -1.0
history = []

for epoch in range(EPOCHS):

    model.train()

    running_loss = 0.0
    correct = 0
    total = 0

    print(f"\n===== EPOCH {epoch + 1}/{EPOCHS} =====")

    for images, labels, _ in train_loader:

        images = images.to(
            device,
            non_blocking=True
        )

        labels = labels.to(
            device,
            non_blocking=True
        )

        optimizer.zero_grad(set_to_none=True)

        with torch.amp.autocast(
            device_type=device.type,
            enabled=use_amp
        ):
            outputs = model(images)
            loss = criterion(outputs, labels)

        scaler.scale(loss).backward()
        scaler.step(optimizer)
        scaler.update()

        running_loss += loss.item() * images.size(0)

        predictions = outputs.argmax(dim=1)
        correct += (predictions == labels).sum().item()
        total += labels.size(0)

    train_loss = running_loss / total
    train_accuracy = correct / total

    print("Train loss:", round(train_loss, 4))
    print("Train frame accuracy:", round(train_accuracy, 4))

    print("\n===== VALIDATION =====")

    val_metrics = validate()

    print("Video accuracy:", round(val_metrics["accuracy"], 4))
    print("Precision:", round(val_metrics["precision"], 4))
    print("Recall:", round(val_metrics["recall"], 4))
    print("F1 score:", round(val_metrics["f1"], 4))
    print(
        "Balanced accuracy:",
        round(val_metrics["balanced_accuracy"], 4)
    )
    print("Confusion matrix:", val_metrics["confusion_matrix"])

    history.append({
        "epoch": epoch + 1,
        "train_loss": train_loss,
        "train_frame_accuracy": train_accuracy,
        "validation_video_accuracy": val_metrics["accuracy"],
        "validation_precision": val_metrics["precision"],
        "validation_recall": val_metrics["recall"],
        "validation_f1": val_metrics["f1"],
        "validation_balanced_accuracy": val_metrics["balanced_accuracy"]
    })

    if val_metrics["f1"] > best_f1:

        best_f1 = val_metrics["f1"]

        torch.save({
            "epoch": epoch + 1,
            "model_state_dict": copy.deepcopy(
                model.state_dict()
            ),
            "class_weights": class_weights.cpu(),
            "validation_metrics": val_metrics,
            "architecture": "ResNet18",
            "num_classes": 2,
            "image_size": IMAGE_SIZE,
            "input_type": "YuNet face crops"
        }, CHECKPOINT)

        print("\nBEST FACE MODEL CHECKPOINT SAVED")

    pd.DataFrame(history).to_csv(
        HISTORY, index=False
    )

    if device.type == "cuda":
        torch.cuda.empty_cache()

print("\n===== TRAINING COMPLETE =====")
print("Best validation F1:", best_f1)
print("Best checkpoint:", CHECKPOINT)
print("Training history:", HISTORY)
