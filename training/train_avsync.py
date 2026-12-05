from pathlib import Path
import csv
import random
import wave
import numpy as np
import cv2
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader

ROOT = Path(__file__).resolve().parents[1]
PILOT = ROOT / "training" / "avsync_pilot"
MANIFEST = PILOT / "avsync_pilot_manifest.csv"
OUTPUT = ROOT / "training" / "model_output"
OUTPUT.mkdir(exist_ok=True)

SEED = 42
BATCH_SIZE = 8
EPOCHS = 15
LR = 0.0005
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)
if torch.cuda.is_available():
    torch.cuda.manual_seed_all(SEED)

class AVSyncDataset(Dataset):
    def __init__(self, rows):
        self.rows = rows

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, index):
        row = self.rows[index]

        frames = []
        paths = sorted(Path(row["frames_dir"]).glob("*.jpg"))

        for path in paths:
            image = cv2.imread(str(path))
            if image is None:
                raise ValueError(f"Cannot read frame: {path}")
            image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            image = cv2.resize(image, (112, 112))
            image = image.astype(np.float32) / 255.0
            frames.append(image.transpose(2, 0, 1))

        if len(frames) != 7:
            raise ValueError(f"Expected 7 frames: {row['frames_dir']}")

        with wave.open(row["audio_segment"], "rb") as wav:
            if wav.getnchannels() != 1 or wav.getsampwidth() != 2:
                raise ValueError("Expected mono 16-bit WAV")
            audio = np.frombuffer(wav.readframes(wav.getnframes()),
                                  dtype=np.int16).astype(np.float32) / 32768.0

        if len(audio) < 24000:
            audio = np.pad(audio, (0, 24000 - len(audio)))
        audio = audio[:24000]

        return (
            torch.tensor(np.array(frames), dtype=torch.float32),
            torch.tensor(audio, dtype=torch.float32).unsqueeze(0),
            torch.tensor(int(row["sync_label"]), dtype=torch.long)
        )

class AVSyncNet(nn.Module):
    def __init__(self):
        super().__init__()

        self.visual_encoder = nn.Sequential(
            nn.Conv2d(3, 16, 3, padding=1), nn.BatchNorm2d(16), nn.ReLU(),
            nn.MaxPool2d(2),
            nn.Conv2d(16, 32, 3, padding=1), nn.BatchNorm2d(32), nn.ReLU(),
            nn.MaxPool2d(2),
            nn.Conv2d(32, 64, 3, padding=1), nn.BatchNorm2d(64), nn.ReLU(),
            nn.AdaptiveAvgPool2d(1),
            nn.Flatten(),
            nn.Linear(64, 128), nn.ReLU()
        )
        self.visual_gru = nn.GRU(128, 128, batch_first=True)

        self.audio_encoder = nn.Sequential(
            nn.Conv1d(1, 32, 9, stride=4, padding=4), nn.BatchNorm1d(32), nn.ReLU(),
            nn.Conv1d(32, 64, 7, stride=4, padding=3), nn.BatchNorm1d(64), nn.ReLU(),
            nn.Conv1d(64, 128, 5, stride=2, padding=2), nn.BatchNorm1d(128), nn.ReLU()
        )
        self.audio_gru = nn.GRU(128, 128, batch_first=True)

        self.classifier = nn.Sequential(
            nn.Linear(128 * 4, 128),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(128, 2)
        )

    def forward(self, frames, audio):
        batch, count, channels, height, width = frames.shape
        visual = frames.reshape(batch * count, channels, height, width)
        visual = self.visual_encoder(visual)
        visual = visual.reshape(batch, count, 128)
        _, visual_hidden = self.visual_gru(visual)
        visual_embedding = visual_hidden[-1]

        audio_features = self.audio_encoder(audio)
        audio_features = audio_features.transpose(1, 2)
        _, audio_hidden = self.audio_gru(audio_features)
        audio_embedding = audio_hidden[-1]

        combined = torch.cat([
            visual_embedding,
            audio_embedding,
            torch.abs(visual_embedding - audio_embedding),
            visual_embedding * audio_embedding
        ], dim=1)

        return self.classifier(combined)

with MANIFEST.open(newline="", encoding="utf-8-sig") as f:
    rows = list(csv.DictReader(f))

splits = {
    name: [r for r in rows if r["split"] == name]
    for name in ["train", "validation", "test"]
}

for name, items in splits.items():
    if not items:
        raise ValueError(f"Missing {name} samples")

print("DEVICE:", DEVICE)
print("SPLITS:", {k: len(v) for k, v in splits.items()})

train_loader = DataLoader(
    AVSyncDataset(splits["train"]),
    batch_size=BATCH_SIZE, shuffle=True, num_workers=0
)
val_loader = DataLoader(
    AVSyncDataset(splits["validation"]),
    batch_size=BATCH_SIZE, shuffle=False, num_workers=0
)
test_loader = DataLoader(
    AVSyncDataset(splits["test"]),
    batch_size=BATCH_SIZE, shuffle=False, num_workers=0
)

model = AVSyncNet().to(DEVICE)
optimizer = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=1e-4)
criterion = nn.CrossEntropyLoss()
best_val_loss = float("inf")
history = []

def evaluate(loader):
    model.eval()
    total_loss = 0.0
    correct = 0
    total = 0

    with torch.no_grad():
        for frames, audio, labels in loader:
            frames = frames.to(DEVICE)
            audio = audio.to(DEVICE)
            labels = labels.to(DEVICE)

            logits = model(frames, audio)
            loss = criterion(logits, labels)
            total_loss += loss.item() * labels.size(0)
            correct += (logits.argmax(1) == labels).sum().item()
            total += labels.size(0)

    return total_loss / total, correct / total

print("\nSTARTING AV-SYNC TRAINING")

for epoch in range(1, EPOCHS + 1):
    model.train()
    running_loss = 0.0
    total = 0

    for frames, audio, labels in train_loader:
        frames = frames.to(DEVICE)
        audio = audio.to(DEVICE)
        labels = labels.to(DEVICE)

        optimizer.zero_grad(set_to_none=True)
        logits = model(frames, audio)
        loss = criterion(logits, labels)
        loss.backward()
        optimizer.step()

        running_loss += loss.item() * labels.size(0)
        total += labels.size(0)

    train_loss = running_loss / total
    val_loss, val_accuracy = evaluate(val_loader)

    history.append({
        "epoch": epoch,
        "train_loss": train_loss,
        "validation_loss": val_loss,
        "validation_accuracy": val_accuracy
    })

    print(
        f"Epoch {epoch:02d}/{EPOCHS} | "
        f"Train Loss: {train_loss:.4f} | "
        f"Val Loss: {val_loss:.4f} | "
        f"Val Accuracy: {val_accuracy:.4f}"
    )

    if val_loss < best_val_loss:
        best_val_loss = val_loss
        torch.save({
            "model_state_dict": model.state_dict(),
            "epoch": epoch,
            "validation_loss": val_loss,
            "architecture": "AVSyncNet",
            "classes": ["shifted", "aligned"]
        }, OUTPUT / "best_avsync_pilot.pth")

history_path = OUTPUT / "avsync_pilot_training_history.csv"
with history_path.open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=history[0].keys())
    writer.writeheader()
    writer.writerows(history)

checkpoint = torch.load(
    OUTPUT / "best_avsync_pilot.pth",
    map_location=DEVICE,
    weights_only=True
)
model.load_state_dict(checkpoint["model_state_dict"])

test_loss, test_accuracy = evaluate(test_loader)

print("\n===== AV-SYNC PILOT TRAINING COMPLETE =====")
print("Best epoch:", checkpoint["epoch"])
print("Test loss:", round(test_loss, 4))
print("Test accuracy:", round(test_accuracy, 4))
print("Checkpoint:", OUTPUT / "best_avsync_pilot.pth")
print("History:", history_path)
print("NOTE: Experimental synthetic-label pilot; not validated real-world lip-sync accuracy.")
