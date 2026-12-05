import sys
import csv
import torch
import numpy as np
from pathlib import Path
from torch.utils.data import DataLoader
from sklearn.metrics import (
    confusion_matrix,
    classification_report,
    accuracy_score,
    precision_score,
    recall_score,
    f1_score
)

sys.path.insert(0, str(Path(__file__).resolve().parent))

training_source = Path("training/train_avsync.py").read_text(encoding="utf-8-sig")
definitions = training_source.split('with MANIFEST.open(newline="", encoding="utf-8-sig") as f:', 1)[0]
exec(compile(definitions, "train_avsync_definitions", "exec"))


OUTPUT = Path("training/model_output")
CHECKPOINT = OUTPUT / "best_avsync_pilot.pth"

with MANIFEST.open(newline="", encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))

test_rows = [r for r in rows if r["split"] == "test"]

loader = DataLoader(
    AVSyncDataset(test_rows),
    batch_size=8,
    shuffle=False,
    num_workers=0
)

checkpoint = torch.load(
    CHECKPOINT,
    map_location=DEVICE,
    weights_only=True
)

model = AVSyncNet().to(DEVICE)
model.load_state_dict(checkpoint["model_state_dict"])
model.eval()

actual = []
predicted = []

with torch.no_grad():
    for frames, audio, labels in loader:
        frames = frames.to(DEVICE)
        audio = audio.to(DEVICE)

        logits = model(frames, audio)
        predictions = logits.argmax(dim=1).cpu().numpy()

        actual.extend(labels.numpy().tolist())
        predicted.extend(predictions.tolist())

actual = np.array(actual)
predicted = np.array(predicted)

print("\n===== AV-SYNC TEST EVALUATION =====")
print("Checkpoint epoch:", checkpoint["epoch"])
print("Test samples:", len(actual))
print("Classes: 0=shifted, 1=aligned")

print("\nConfusion Matrix:")
print(confusion_matrix(actual, predicted, labels=[0, 1]))

print("\nClassification Report:")
print(classification_report(
    actual,
    predicted,
    labels=[0, 1],
    target_names=["shifted", "aligned"],
    zero_division=0
))

print("Accuracy :", round(accuracy_score(actual, predicted), 4))
print("Precision:", round(precision_score(actual, predicted, zero_division=0), 4))
print("Recall   :", round(recall_score(actual, predicted, zero_division=0), 4))
print("F1 Score :", round(f1_score(actual, predicted, zero_division=0), 4))

print("\nNOTE: Experimental synthetic-label pilot, not real-world lip-sync validation.")
