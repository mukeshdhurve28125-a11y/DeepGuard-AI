
import torch
import pandas as pd
import numpy as np
from pathlib import Path
from PIL import Image
from torchvision import models, transforms
from torch.utils.data import Dataset, DataLoader

# ==========================================
# PATHS
# ==========================================

ROOT = Path(__file__).resolve().parent.parent

MANIFEST = ROOT / "training" / "frame_manifest.csv"
CHECKPOINT = ROOT / "training" / "model_output" / "best_resnet18.pth"
FUSION_FILE = ROOT / "training" / "model_output" / "multimodal_validation_predictions.csv"

OUTPUT_FILE = ROOT / "training" / "model_output" / "missed_frame_analysis.csv"

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")

# ==========================================
# LOAD MISSED VIDEOS
# ==========================================

fusion = pd.read_csv(FUSION_FILE)

missed = fusion[
    (fusion["type"] == "FakeVideo-RealAudio") &
    (fusion["fusion_prediction"] != fusion["overall_label"])
]

missed_paths = set(missed["video_path"].astype(str))

manifest = pd.read_csv(MANIFEST)

frames = manifest[
    manifest["video_path"].astype(str).isin(missed_paths) &
    (manifest["split"] == "validation")
].copy()

if len(frames) != 21:
    raise ValueError(
        f"Expected 21 frames, found {len(frames)}. "
        "Check the missed-video list and manifest."
    )

if not frames["frame_path"].apply(
    lambda p: Path(p).is_file()
).all():
    raise FileNotFoundError("One or more frame files are missing.")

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

class FrameDataset(Dataset):
    def __init__(self, dataframe):
        self.data = dataframe.reset_index(drop=True)

    def __len__(self):
        return len(self.data)

    def __getitem__(self, index):
        row = self.data.iloc[index]

        image = Image.open(
            row["frame_path"]
        ).convert("RGB")

        return transform(image)

# ==========================================
# LOAD RESNET18 CHECKPOINT
# ==========================================

print("===== MISSED FRAME ANALYSIS =====")
print("Device:", DEVICE)

if DEVICE.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))

model = models.resnet18(weights=None)
model.fc = torch.nn.Linear(model.fc.in_features, 2)

checkpoint = torch.load(
    CHECKPOINT,
    map_location=DEVICE,
    weights_only=True
)

model.load_state_dict(checkpoint["model_state_dict"])
model.to(DEVICE)
model.eval()

print("ResNet18 checkpoint loaded successfully.")

# ==========================================
# FRAME-LEVEL PREDICTIONS
# ==========================================

dataset = FrameDataset(frames)
loader = DataLoader(
    dataset,
    batch_size=8,
    shuffle=False,
    num_workers=0
)

probabilities = []

with torch.no_grad():
    for images in loader:
        images = images.to(DEVICE)

        if DEVICE.type == "cuda":
            with torch.autocast(device_type="cuda"):
                outputs = model(images)
        else:
            outputs = model(images)

        fake_probs = torch.softmax(
            outputs.float(), dim=1
        )[:, 1]

        probabilities.extend(
            fake_probs.cpu().numpy().tolist()
        )

# ==========================================
# SAVE RESULTS
# ==========================================

frames = frames.reset_index(drop=True)

frames["fake_probability"] = probabilities
frames["predicted_label"] = (
    frames["fake_probability"] >= 0.5
).astype(int)

frames["video_name"] = frames["video_path"].apply(
    lambda p: Path(p).name
)

frames["frame_name"] = frames["frame_path"].apply(
    lambda p: Path(p).name
)

frames["correct_prediction"] = (
    frames["visual_label"].astype(int) ==
    frames["predicted_label"]
)

frames.to_csv(OUTPUT_FILE, index=False)

print("\n===== FRAME-LEVEL RESULTS =====")

print(
    frames[[
        "video_name",
        "frame_name",
        "visual_label",
        "fake_probability",
        "predicted_label",
        "correct_prediction"
    ]].to_string(index=False)
)

print("\n===== SUMMARY =====")
print("Total videos:", frames["video_path"].nunique())
print("Total frames:", len(frames))
print("Correct frames:", int(frames["correct_prediction"].sum()))
print("Incorrect frames:", int((~frames["correct_prediction"]).sum()))

print("\nSaved:", OUTPUT_FILE)
print("===== ANALYSIS COMPLETE =====")
