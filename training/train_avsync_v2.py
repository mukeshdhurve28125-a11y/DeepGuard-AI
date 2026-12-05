from pathlib import Path
from collections import defaultdict, Counter
import csv
import random
import re
import wave

import cv2
import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader

ROOT = Path(__file__).resolve().parents[1]
PILOT = ROOT / "training" / "avsync_pilot"
MANIFEST = PILOT / "mouth_frames_manifest.csv"
OUTPUT = ROOT / "training" / "model_output" / "avsync_v2"
OUTPUT.mkdir(parents=True, exist_ok=True)

SEED = 42
BATCH_SIZE = 4
EPOCHS = 20
LR = 0.0003
NUM_FRAMES = 7
IMAGE_SIZE = 224
AUDIO_LENGTH = 24000

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)

if torch.cuda.is_available():
    torch.cuda.manual_seed_all(SEED)


def resolve_path(value):
    path = Path(value)
    return path if path.is_absolute() else ROOT / path


def frame_number(row):
    match = re.search(r"(\d+)$", Path(row["frame_name"]).stem)
    if not match:
        raise ValueError(f"Invalid frame name: {row['frame_name']}")
    return int(match.group(1))


def load_samples():
    with MANIFEST.open(newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    groups = defaultdict(list)

    for row in rows:
        key = (
            row["video_path"],
            row["audio_segment"],
            row["split"],
            int(row["sync_label"])
        )
        groups[key].append(row)

    samples = []

    for key, items in groups.items():
        ordered = sorted(items, key=frame_number)

        if len(ordered) != NUM_FRAMES:
            raise ValueError(f"Expected 7 frames, got {len(ordered)}: {key}")

        numbers = [frame_number(row) for row in ordered]
        if numbers != list(range(NUM_FRAMES)):
            raise ValueError(f"Unexpected frame sequence: {numbers}")

        crop_paths = [resolve_path(row["mouth_crop_path"]) for row in ordered]
        if len(set(crop_paths)) != NUM_FRAMES:
            raise ValueError(f"Duplicate mouth crops: {key}")

        for path in crop_paths:
            if not path.is_file():
                raise FileNotFoundError(path)

        audio_path = resolve_path(key[1])
        if not audio_path.is_file():
            raise FileNotFoundError(audio_path)

        samples.append({
            "frames": crop_paths,
            "audio": audio_path,
            "split": key[2],
            "label": key[3]
        })

    return samples


class MouthAudioDataset(Dataset):
    def __init__(self, samples):
        self.samples = samples

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, index):
        sample = self.samples[index]

        frames = []

        for path in sample["frames"]:
            image = cv2.imread(str(path))
            if image is None:
                raise ValueError(f"Cannot read mouth crop: {path}")

            image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
            image = cv2.resize(
                image,
                (IMAGE_SIZE, IMAGE_SIZE),
                interpolation=cv2.INTER_CUBIC
            )
            image = image.astype(np.float32) / 255.0
            frames.append(image.transpose(2, 0, 1))

        frames = np.stack(frames)

        with wave.open(str(sample["audio"]), "rb") as wav:
            if wav.getnchannels() != 1:
                raise ValueError(f"Audio must be mono: {sample['audio']}")
            if wav.getsampwidth() != 2:
                raise ValueError(f"Audio must be 16-bit: {sample['audio']}")
            if wav.getframerate() != 16000:
                raise ValueError(f"Audio must be 16 kHz: {sample['audio']}")

            audio = np.frombuffer(
                wav.readframes(wav.getnframes()),
                dtype=np.int16
            ).astype(np.float32) / 32768.0

        if len(audio) < AUDIO_LENGTH:
            audio = np.pad(audio, (0, AUDIO_LENGTH - len(audio)))

        audio = audio[:AUDIO_LENGTH]

        return (
            torch.tensor(frames, dtype=torch.float32),
            torch.tensor(audio, dtype=torch.float32).unsqueeze(0),
            torch.tensor(sample["label"], dtype=torch.long)
        )


class AVSyncNetV2(nn.Module):
    def __init__(self):
        super().__init__()

        self.visual_encoder = nn.Sequential(
            nn.Conv2d(3, 16, 3, padding=1),
            nn.BatchNorm2d(16),
            nn.ReLU(),
            nn.MaxPool2d(2),

            nn.Conv2d(16, 32, 3, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(),
            nn.MaxPool2d(2),

            nn.Conv2d(32, 64, 3, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(),

            nn.AdaptiveAvgPool2d(1),
            nn.Flatten(),
            nn.Linear(64, 128),
            nn.ReLU()
        )

        self.visual_gru = nn.GRU(
            128, 128, batch_first=True
        )

        self.audio_encoder = nn.Sequential(
            nn.Conv1d(1, 32, 9, stride=4, padding=4),
            nn.BatchNorm1d(32),
            nn.ReLU(),

            nn.Conv1d(32, 64, 7, stride=4, padding=3),
            nn.BatchNorm1d(64),
            nn.ReLU(),

            nn.Conv1d(64, 128, 5, stride=2, padding=2),
            nn.BatchNorm1d(128),
            nn.ReLU()
        )

        self.audio_gru = nn.GRU(
            128, 128, batch_first=True
        )

        self.classifier = nn.Sequential(
            nn.Linear(128 * 4, 128),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(128, 2)
        )

    def forward(self, frames, audio):
        batch, count, channels, height, width = frames.shape

        visual = frames.reshape(
            batch * count, channels, height, width
        )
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


def evaluate(model, loader, criterion):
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


def main():
    samples = load_samples()

    splits = {
        name: [s for s in samples if s["split"] == name]
        for name in ("train", "validation", "test")
    }

    for name, items in splits.items():
        if not items:
            raise ValueError(f"Missing {name} samples")

    print("DEVICE:", DEVICE)
    print("IMAGE SIZE:", IMAGE_SIZE)
    print("FRAMES PER SAMPLE:", NUM_FRAMES)
    print("SPLITS:", {k: len(v) for k, v in splits.items()})
    print("LABEL COUNTS:", {
        name: dict(Counter(s["label"] for s in items))
        for name, items in splits.items()
    })

    train_loader = DataLoader(
        MouthAudioDataset(splits["train"]),
        batch_size=BATCH_SIZE,
        shuffle=True,
        num_workers=0,
        pin_memory=torch.cuda.is_available()
    )

    val_loader = DataLoader(
        MouthAudioDataset(splits["validation"]),
        batch_size=BATCH_SIZE,
        shuffle=False,
        num_workers=0,
        pin_memory=torch.cuda.is_available()
    )

    test_loader = DataLoader(
        MouthAudioDataset(splits["test"]),
        batch_size=BATCH_SIZE,
        shuffle=False,
        num_workers=0,
        pin_memory=torch.cuda.is_available()
    )

    model = AVSyncNetV2().to(DEVICE)
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=LR,
        weight_decay=1e-4
    )
    criterion = nn.CrossEntropyLoss()

    checkpoint_path = OUTPUT / "best_avsync_v2.pth"
    history_path = OUTPUT / "avsync_v2_training_history.csv"

    best_val_loss = float("inf")
    history = []

    print("\nSTARTING AV-SYNC V2 TRAINING")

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
        val_loss, val_accuracy = evaluate(
            model, val_loader, criterion
        )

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
                "architecture": "AVSyncNetV2",
                "image_size": IMAGE_SIZE,
                "num_frames": NUM_FRAMES,
                "classes": ["shifted", "aligned"]
            }, checkpoint_path)

    with history_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=history[0].keys()
        )
        writer.writeheader()
        writer.writerows(history)

    checkpoint = torch.load(
        checkpoint_path,
        map_location=DEVICE,
        weights_only=True
    )

    model.load_state_dict(checkpoint["model_state_dict"])

    test_loss, test_accuracy = evaluate(
        model, test_loader, criterion
    )

    print("\n===== AV-SYNC V2 TRAINING COMPLETE =====")
    print("Best epoch:", checkpoint["epoch"])
    print("Test loss:", round(test_loss, 4))
    print("Test accuracy:", round(test_accuracy, 4))
    print("Checkpoint:", checkpoint_path)
    print("History:", history_path)
    print(
        "NOTE: Experimental synthetic-label pilot. "
        "Not validated real-world lip-sync accuracy."
    )


if __name__ == "__main__":
    main()
