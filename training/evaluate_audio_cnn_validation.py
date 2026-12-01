
import os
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
    confusion_matrix,
    classification_report
)

# ==========================================
# CONFIGURATION
# ==========================================

BATCH_SIZE = 32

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

MODEL_FILE = os.path.join(
    BASE_DIR, "training", "model_output",
    "best_audio_cnn.pth"
)

OUTPUT_DIR = os.path.join(
    BASE_DIR, "training", "model_output"
)

PREDICTION_FILE = os.path.join(
    OUTPUT_DIR, "audio_validation_predictions.csv"
)

DEVICE = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

USE_AMP = DEVICE.type == "cuda"

# ==========================================
# MODEL ARCHITECTURE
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


# ==========================================
# TEST DATASET
# ==========================================

class AudioTestDataset(Dataset):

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


# ==========================================
# DEVICE INFORMATION
# ==========================================

print("===== AUDIO CNN TEST EVALUATION =====")
print("Device:", DEVICE)

if DEVICE.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))

# ==========================================
# LOAD TEST DATA ONLY
# ==========================================

print("\n===== LOADING TEST DATA =====")

df = pd.read_csv(INDEX_FILE)

test_indices = df.index[
    df["split"] == "validation"
].tolist()

test_df = df[
    df["split"] == "validation"
].copy()

test_df["feature_index"] = test_indices

print("Test samples:", len(test_df))

print("\nTest label distribution:")
print(
    test_df["audio_label"]
    .value_counts()
    .sort_index()
)

features = np.load(
    FEATURE_FILE,
    mmap_mode="r"
)

test_dataset = AudioTestDataset(
    test_df,
    features
)

test_loader = DataLoader(
    test_dataset,
    batch_size=BATCH_SIZE,
    shuffle=False,
    num_workers=0,
    pin_memory=USE_AMP
)

# ==========================================
# LOAD BEST MODEL
# ==========================================

print("\n===== LOADING BEST CHECKPOINT =====")

checkpoint = torch.load(
    MODEL_FILE,
    map_location=DEVICE,
    weights_only=True
)

model = AudioCNN().to(DEVICE)

model.load_state_dict(
    checkpoint["model_state_dict"]
)

model.eval()

print("Checkpoint:", MODEL_FILE)
print("Best validation F1:",
      checkpoint["best_validation_f1"])
print("Best epoch:", checkpoint["epoch"])

# ==========================================
# PREDICTION
# ==========================================

print("\n===== GENERATING TEST PREDICTIONS =====")

all_labels = []
all_predictions = []
all_probabilities = []

with torch.no_grad():

    for batch_index, (mel, labels) in enumerate(test_loader):

        mel = mel.to(DEVICE)

        with torch.amp.autocast(
            device_type=DEVICE.type,
            enabled=USE_AMP
        ):

            outputs = model(mel)

        probabilities = torch.softmax(
            outputs.float(),
            dim=1
        )[:, 1]

        predictions = (
            probabilities >= 0.5
        ).long()

        all_labels.extend(labels.numpy())
        all_predictions.extend(
            predictions.cpu().numpy()
        )
        all_probabilities.extend(
            probabilities.cpu().numpy()
        )

        if (batch_index + 1) % 25 == 0:
            print(
                "Processed batches:",
                batch_index + 1,
                "/",
                len(test_loader)
            )

y_true = np.array(all_labels)
y_pred = np.array(all_predictions)
y_prob = np.array(all_probabilities)

# ==========================================
# METRICS
# ==========================================

print("\n===== TEST PERFORMANCE =====")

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

balanced_accuracy = balanced_accuracy_score(
    y_true, y_pred
)

roc_auc = roc_auc_score(
    y_true, y_prob
)

cm = confusion_matrix(
    y_true,
    y_pred,
    labels=[0, 1]
)

print("Accuracy:", round(accuracy, 4))
print("Precision:", round(precision, 4))
print("Recall:", round(recall, 4))
print("F1 Score:", round(f1, 4))
print("Balanced Accuracy:", round(balanced_accuracy, 4))
print("ROC AUC:", round(roc_auc, 4))

print("\nConfusion Matrix [Real, Fake]:")
print(cm)

print("\nClassification Report:")
print(
    classification_report(
        y_true,
        y_pred,
        target_names=["Real Audio", "Fake Audio"],
        zero_division=0
    )
)

# ==========================================
# SAVE PREDICTIONS
# ==========================================

results = test_df[
    ["audio_path", "video_path", "type", "audio_label"]
].copy()

results["predicted_label"] = y_pred
results["fake_audio_probability"] = y_prob

results["prediction"] = np.where(
    y_pred == 1,
    "Fake Audio",
    "Real Audio"
)

results["correct"] = (
    results["audio_label"].to_numpy() == y_pred
)

results.to_csv(
    PREDICTION_FILE,
    index=False
)

print("\n===== EVALUATION COMPLETE =====")
print("Prediction file:", PREDICTION_FILE)
print("Test samples evaluated:", len(y_true))
print("Correct predictions:", int((y_true == y_pred).sum()))
print("Incorrect predictions:", int((y_true != y_pred).sum()))

