
import os
import torch
import pandas as pd
import numpy as np

from PIL import Image
from torch import nn
from torch.utils.data import Dataset, DataLoader
from torchvision import models, transforms
from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    balanced_accuracy_score,
    confusion_matrix,
    roc_auc_score,
    classification_report
)
from tqdm import tqdm

# ==========================================
# CONFIGURATION
# ==========================================

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MANIFEST_PATH = os.path.join(
    BASE_DIR, "training", "face_frame_manifest.csv"
)

CHECKPOINT_PATH = os.path.join(
    BASE_DIR, "training", "model_output",
    "best_resnet18_faces.pth"
)

OUTPUT_DIR = os.path.join(
    BASE_DIR, "training", "model_output"
)

DEVICE = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

BATCH_SIZE = 8

# ==========================================
# DEVICE INFORMATION
# ==========================================

print("\n===== DEVICE INFORMATION =====")
print("Device:", DEVICE)

if torch.cuda.is_available():
    print("GPU:", torch.cuda.get_device_name(0))

# ==========================================
# LOAD TEST DATA
# ==========================================

print("\n===== LOADING TEST DATA =====")

df = pd.read_csv(MANIFEST_PATH)

print("Manifest columns:", list(df.columns))

# Automatically identify face image path column
path_candidates = [
    "face_path",
    "face_frame_path",
    "crop_path",
    "image_path"
]

IMAGE_COLUMN = next(
    (c for c in path_candidates if c in df.columns),
    None
)

if IMAGE_COLUMN is None:
    raise ValueError(
        "Face image path column not found. "
        "Check the manifest columns printed above."
    )

required_columns = ["video_path", "split", "visual_label"]

for col in required_columns:
    if col not in df.columns:
        raise ValueError(f"Missing required column: {col}")

test_df = df[df["split"] == "test"].copy()

print("Test face crops:", len(test_df))

print("\nTest label distribution:")
print(test_df["visual_label"].value_counts())

# ==========================================
# IMAGE PATH RESOLUTION
# ==========================================

def resolve_path(path):
    path = str(path)

    if os.path.isabs(path):
        return path

    return os.path.normpath(os.path.join(BASE_DIR, path))


test_df[IMAGE_COLUMN] = test_df[IMAGE_COLUMN].apply(resolve_path)

missing = test_df[
    ~test_df[IMAGE_COLUMN].apply(os.path.isfile)
]

if len(missing) > 0:
    raise FileNotFoundError(
        f"{len(missing)} test face images are missing."
    )

# ==========================================
# DATASET
# ==========================================

transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])


class FaceTestDataset(Dataset):

    def __init__(self, dataframe):
        self.data = dataframe.reset_index(drop=True)

    def __len__(self):
        return len(self.data)

    def __getitem__(self, index):
        row = self.data.iloc[index]

        image = Image.open(
            row[IMAGE_COLUMN]
        ).convert("RGB")

        image = transform(image)

        label = int(row["visual_label"])

        return image, label, index


dataset = FaceTestDataset(test_df)

loader = DataLoader(
    dataset,
    batch_size=BATCH_SIZE,
    shuffle=False,
    num_workers=0,
    pin_memory=torch.cuda.is_available()
)

# ==========================================
# LOAD RESNET18 MODEL
# ==========================================

print("\n===== LOADING FACE RESNET18 =====")

model = models.resnet18(weights=None)
model.fc = nn.Linear(model.fc.in_features, 2)

checkpoint = torch.load(
    CHECKPOINT_PATH,
    map_location=DEVICE,
    weights_only=False
)

# Support common checkpoint formats
if isinstance(checkpoint, dict):
    if "model_state_dict" in checkpoint:
        state_dict = checkpoint["model_state_dict"]
    elif "state_dict" in checkpoint:
        state_dict = checkpoint["state_dict"]
    elif "model" in checkpoint:
        state_dict = checkpoint["model"]
    else:
        state_dict = checkpoint
else:
    state_dict = checkpoint

# Handle DataParallel checkpoints
state_dict = {
    key.replace("module.", "", 1): value
    for key, value in state_dict.items()
}

model.load_state_dict(state_dict)
model = model.to(DEVICE)
model.eval()

print("Face model loaded successfully.")

# ==========================================
# RUN TEST PREDICTIONS
# ==========================================

print("\n===== RUNNING TEST PREDICTIONS =====")

all_probabilities = []
all_labels = []
all_indices = []

with torch.no_grad():

    for images, labels, indices in tqdm(
        loader, desc="Evaluating test faces"
    ):

        images = images.to(DEVICE)

        outputs = model(images)

        probabilities = torch.softmax(outputs, dim=1)

        fake_probabilities = probabilities[:, 1]

        all_probabilities.extend(
            fake_probabilities.cpu().numpy()
        )

        all_labels.extend(labels.numpy())
        all_indices.extend(indices.numpy())

# ==========================================
# FRAME-LEVEL RESULTS
# ==========================================

test_df["fake_probability"] = np.array(all_probabilities)
test_df["true_label"] = np.array(all_labels)

# ==========================================
# VIDEO-LEVEL AGGREGATION
# ==========================================

print("\n===== VIDEO-LEVEL EVALUATION =====")

video_df = test_df.groupby("video_path").agg(
    true_label=("visual_label", "first"),
    fake_probability=("fake_probability", "mean"),
    face_crops=("fake_probability", "count")
).reset_index()

video_df["predicted_label"] = (
    video_df["fake_probability"] >= 0.5
).astype(int)

y_true = video_df["true_label"].astype(int)
y_pred = video_df["predicted_label"].astype(int)
y_prob = video_df["fake_probability"]

# ==========================================
# METRICS
# ==========================================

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

matrix = confusion_matrix(
    y_true, y_pred, labels=[0, 1]
)

auc = roc_auc_score(y_true, y_prob)

# ==========================================
# DISPLAY RESULTS
# ==========================================

print("\n========== FINAL FACE MODEL RESULTS ==========")

print("Test videos:", len(video_df))
print("Test face crops:", len(test_df))

print(f"Accuracy: {accuracy:.4f}")
print(f"Precision: {precision:.4f}")
print(f"Recall: {recall:.4f}")
print(f"F1 score: {f1:.4f}")
print(f"Balanced accuracy: {balanced_acc:.4f}")
print(f"ROC AUC: {auc:.4f}")

print("\nConfusion Matrix:")
print(matrix)

print("\nClassification Report:")
print(
    classification_report(
        y_true,
        y_pred,
        target_names=["Real", "Fake"],
        zero_division=0
    )
)

# ==========================================
# SAVE RESULTS
# ==========================================

os.makedirs(OUTPUT_DIR, exist_ok=True)

output_path = os.path.join(
    OUTPUT_DIR,
    "face_model_test_predictions.csv"
)

video_df.to_csv(output_path, index=False)

print("\nPredictions saved:", output_path)

print("\n===== FACE MODEL EVALUATION COMPLETE =====")
