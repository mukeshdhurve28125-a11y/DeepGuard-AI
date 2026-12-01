
import os
import random
import numpy as np
import pandas as pd
import torch
import torch.nn as nn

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
# CONFIGURATION
# ==========================================

SEED = 42
BATCH_SIZE = 32
EPOCHS = 15
LEARNING_RATE = 0.001
PATIENCE = 4

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

if torch.cuda.is_available():
    torch.cuda.manual_seed_all(SEED)

BASE_DIR = os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))
)

FEATURE_FILE = os.path.join(
    BASE_DIR, "training", "audio_features",
    "mel_features.npy"
)

INDEX_FILE = os.path.join(
    BASE_DIR, "training", "audio_features",
    "mel_features_index.csv"
)

OUTPUT_DIR = os.path.join(
    BASE_DIR, "training", "model_output"
)

os.makedirs(OUTPUT_DIR, exist_ok=True)

BEST_MODEL = os.path.join(
    OUTPUT_DIR, "best_audio_cnn.pth"
)

HISTORY_FILE = os.path.join(
    OUTPUT_DIR, "audio_training_history.csv"
)

DEVICE = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

USE_AMP = DEVICE.type == "cuda"

# ==========================================
# DEVICE INFORMATION
# ==========================================

print("===== AUDIO CNN TRAINING =====")
print("Device:", DEVICE)

if DEVICE.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))
    print(
        "GPU memory:",
        round(
            torch.cuda.get_device_properties(0).total_memory
            / (1024 ** 3), 2
        ),
        "GB"
    )

print("Batch size:", BATCH_SIZE)
print("Maximum epochs:", EPOCHS)
print("Mixed precision:", USE_AMP)

# ==========================================
# LOAD MANIFEST AND FEATURES
# ==========================================

print("\n===== LOADING DATA =====")

df = pd.read_csv(INDEX_FILE)

features = np.load(
    FEATURE_FILE,
    mmap_mode="r"
)

assert len(df) == features.shape[0]
assert features.shape[1:] == (128, 251)

train_df = df[df["split"] == "train"].reset_index(drop=True)
val_df = df[df["split"] == "validation"].reset_index(drop=True)

print("Training samples:", len(train_df))
print("Validation samples:", len(val_df))

print("\nTraining labels:")
print(train_df["audio_label"].value_counts().sort_index())

print("\nValidation labels:")
print(val_df["audio_label"].value_counts().sort_index())

# ==========================================
# DATASET
# ==========================================

class AudioFeatureDataset(Dataset):

    def __init__(self, dataframe, feature_array):
        self.df = dataframe
        self.features = feature_array

    def __len__(self):
        return len(self.df)

    def __getitem__(self, index):

        row = self.df.iloc[index]

        feature_index = int(row.name)

        # Convert one feature to float32.
        mel = np.asarray(
            self.features[feature_index],
            dtype=np.float32
        ).copy()

        # Normalize -80..0 dB into 0..1.
        mel = (mel + 80.0) / 80.0
        mel = np.clip(mel, 0.0, 1.0)

        # Add channel dimension.
        mel = torch.from_numpy(mel).unsqueeze(0)

        label = torch.tensor(
            int(row["audio_label"]),
            dtype=torch.long
        )

        return mel, label


# Important: reset_index above means dataframe row positions
# match the original feature indices only if we preserve them.
# Create explicit feature indices from the original manifest.

train_df["feature_index"] = df.index[df["split"] == "train"].tolist()
val_df["feature_index"] = df.index[df["split"] == "validation"].tolist()


class IndexedAudioDataset(Dataset):

    def __init__(self, dataframe, feature_array):
        self.df = dataframe.reset_index(drop=True)
        self.features = feature_array

    def __len__(self):
        return len(self.df)

    def __getitem__(self, index):

        row = self.df.iloc[index]
        feature_index = int(row["feature_index"])

        mel = np.asarray(
            self.features[feature_index],
            dtype=np.float32
        ).copy()

        mel = (mel + 80.0) / 80.0
        mel = np.clip(mel, 0.0, 1.0)

        mel = torch.from_numpy(mel).unsqueeze(0)

        label = torch.tensor(
            int(row["audio_label"]),
            dtype=torch.long
        )

        return mel, label


train_dataset = IndexedAudioDataset(train_df, features)
val_dataset = IndexedAudioDataset(val_df, features)

train_loader = DataLoader(
    train_dataset,
    batch_size=BATCH_SIZE,
    shuffle=True,
    num_workers=0,
    pin_memory=USE_AMP
)

val_loader = DataLoader(
    val_dataset,
    batch_size=BATCH_SIZE,
    shuffle=False,
    num_workers=0,
    pin_memory=USE_AMP
)

# ==========================================
# COMPACT CNN MODEL
# ==========================================

class ConvBlock(nn.Module):

    def __init__(self, in_channels, out_channels):

        super().__init__()

        self.block = nn.Sequential(
            nn.Conv2d(
                in_channels,
                out_channels,
                kernel_size=3,
                padding=1,
                bias=False
            ),
            nn.BatchNorm2d(out_channels),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(2)
        )

    def forward(self, x):
        return self.block(x)


class AudioCNN(nn.Module):

    def __init__(self):

        super().__init__()

        self.features = nn.Sequential(
            ConvBlock(1, 16),
            ConvBlock(16, 32),
            ConvBlock(32, 64),
            ConvBlock(64, 128)
        )

        self.pool = nn.AdaptiveAvgPool2d((1, 1))

        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Dropout(0.35),
            nn.Linear(128, 2)
        )

    def forward(self, x):

        x = self.features(x)
        x = self.pool(x)
        x = self.classifier(x)

        return x


model = AudioCNN().to(DEVICE)

print("\nModel parameters:",
      sum(p.numel() for p in model.parameters()))

# ==========================================
# LOSS AND OPTIMIZER
# ==========================================

class_counts = (
    train_df["audio_label"]
    .value_counts()
    .sort_index()
    .values
)

class_weights = len(train_df) / (
    2.0 * class_counts
)

class_weights = torch.tensor(
    class_weights,
    dtype=torch.float32,
    device=DEVICE
)

criterion = nn.CrossEntropyLoss(
    weight=class_weights
)

optimizer = torch.optim.AdamW(
    model.parameters(),
    lr=LEARNING_RATE,
    weight_decay=1e-4
)

scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
    optimizer,
    mode="max",
    factor=0.5,
    patience=2
)

scaler = torch.amp.GradScaler(
    "cuda",
    enabled=USE_AMP
)

# ==========================================
# TRAINING FUNCTION
# ==========================================

def train_one_epoch():

    model.train()

    total_loss = 0.0
    total_correct = 0
    total_samples = 0

    for mel, labels in train_loader:

        mel = mel.to(
            DEVICE,
            non_blocking=True
        )

        labels = labels.to(
            DEVICE,
            non_blocking=True
        )

        optimizer.zero_grad(set_to_none=True)

        with torch.amp.autocast(
            device_type=DEVICE.type,
            enabled=USE_AMP
        ):

            outputs = model(mel)
            loss = criterion(outputs, labels)

        scaler.scale(loss).backward()
        scaler.step(optimizer)
        scaler.update()

        total_loss += loss.item() * labels.size(0)

        predictions = outputs.argmax(dim=1)

        total_correct += (
            predictions == labels
        ).sum().item()

        total_samples += labels.size(0)

    return (
        total_loss / total_samples,
        total_correct / total_samples
    )


# ==========================================
# VALIDATION FUNCTION
# ==========================================

def validate():

    model.eval()

    total_loss = 0.0
    total_samples = 0

    all_labels = []
    all_predictions = []
    all_probabilities = []

    with torch.no_grad():

        for mel, labels in val_loader:

            mel = mel.to(DEVICE)
            labels = labels.to(DEVICE)

            with torch.amp.autocast(
                device_type=DEVICE.type,
                enabled=USE_AMP
            ):

                outputs = model(mel)
                loss = criterion(outputs, labels)

            probabilities = torch.softmax(
                outputs.float(),
                dim=1
            )[:, 1]

            predictions = (
                probabilities >= 0.5
            ).long()

            total_loss += loss.item() * labels.size(0)
            total_samples += labels.size(0)

            all_labels.extend(labels.cpu().numpy())
            all_predictions.extend(predictions.cpu().numpy())
            all_probabilities.extend(probabilities.cpu().numpy())

    y_true = np.array(all_labels)
    y_pred = np.array(all_predictions)
    y_prob = np.array(all_probabilities)

    metrics = {
        "loss": total_loss / total_samples,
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
        "roc_auc": roc_auc_score(y_true, y_prob),
        "confusion_matrix": confusion_matrix(
            y_true, y_pred
        )
    }

    return metrics


# ==========================================
# TRAINING LOOP
# ==========================================

history = []

best_f1 = -1.0
epochs_without_improvement = 0

for epoch in range(1, EPOCHS + 1):

    print(f"\n========== EPOCH {epoch}/{EPOCHS} ==========")

    train_loss, train_accuracy = train_one_epoch()

    val = validate()

    scheduler.step(val["f1"])

    current_lr = optimizer.param_groups[0]["lr"]

    print("Train loss:", round(train_loss, 4))
    print("Train accuracy:", round(train_accuracy, 4))

    print("Validation loss:", round(val["loss"], 4))
    print("Validation accuracy:", round(val["accuracy"], 4))
    print("Validation precision:", round(val["precision"], 4))
    print("Validation recall:", round(val["recall"], 4))
    print("Validation F1:", round(val["f1"], 4))
    print("Validation balanced accuracy:",
          round(val["balanced_accuracy"], 4))
    print("Validation ROC AUC:", round(val["roc_auc"], 4))
    print("Learning rate:", current_lr)

    print("Confusion matrix [Real, Fake]:")
    print(val["confusion_matrix"])

    history.append({
        "epoch": epoch,
        "train_loss": train_loss,
        "train_accuracy": train_accuracy,
        "validation_loss": val["loss"],
        "validation_accuracy": val["accuracy"],
        "validation_precision": val["precision"],
        "validation_recall": val["recall"],
        "validation_f1": val["f1"],
        "validation_balanced_accuracy": val["balanced_accuracy"],
        "validation_roc_auc": val["roc_auc"],
        "learning_rate": current_lr
    })

    pd.DataFrame(history).to_csv(
        HISTORY_FILE,
        index=False
    )

    if val["f1"] > best_f1:

        best_f1 = val["f1"]
        epochs_without_improvement = 0

        torch.save({
            "model_state_dict": model.state_dict(),
            "best_validation_f1": best_f1,
            "epoch": epoch,
            "config": {
                "sample_rate": 16000,
                "duration_seconds": 8,
                "n_mels": 128,
                "n_fft": 1024,
                "hop_length": 512,
                "input_shape": [1, 128, 251]
            }
        }, BEST_MODEL)

        print("\nBEST MODEL SAVED:", BEST_MODEL)

    else:

        epochs_without_improvement += 1

    if epochs_without_improvement >= PATIENCE:

        print("\nEarly stopping triggered.")
        break


# ==========================================
# FINAL SUMMARY
# ==========================================

print("\n===== AUDIO TRAINING COMPLETE =====")
print("Best validation F1:", round(best_f1, 4))
print("Best model:", BEST_MODEL)
print("Training history:", HISTORY_FILE)

print("\nIMPORTANT:")
print("Test dataset was not used during training.")
print("Final test evaluation will be performed separately.")
