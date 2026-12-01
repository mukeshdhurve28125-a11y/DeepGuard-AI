
from pathlib import Path

import pandas as pd
import torch
import torch.nn as nn

from PIL import Image
from torchvision import models, transforms


SOURCE = Path("training/model_output/error_analysis_full")
CHECKPOINT = Path("training/model_output/best_resnet18.pth")

ORIGINAL = Path("training/model_output/test_video_predictions.csv")

OUTPUT = Path("training/model_output/error_10frame_comparison.csv")

BATCH_SIZE = 8

device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

print("\n===== DEVICE =====")
print("Device:", device)

if device.type == "cuda":
    print("GPU:", torch.cuda.get_device_name(0))


print("\n===== LOADING MODEL =====")

model = models.resnet18(weights=None)
model.fc = nn.Linear(model.fc.in_features, 2)

checkpoint = torch.load(
    CHECKPOINT,
    map_location=device,
    weights_only=True
)

model.load_state_dict(checkpoint["model_state_dict"])
model.to(device)
model.eval()

print("ResNet18 loaded successfully")


transform = transforms.Compose([
    transforms.Resize((224, 224)),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225]
    )
])


original = pd.read_csv(ORIGINAL)

results = []

print("\n===== RUNNING 10-FRAME EXPERIMENT =====")

for folder in sorted(SOURCE.glob("video_*")):

    if not folder.is_dir():
        continue

    info_file = folder / "video_info.csv"

    if not info_file.exists():
        continue

    info = pd.read_csv(info_file).iloc[0]

    frame_files = sorted(folder.glob("frame_*.jpg"))

    if not frame_files:
        continue

    tensors = []

    for frame_file in frame_files:

        image = Image.open(frame_file).convert("RGB")
        tensors.append(transform(image))

    batch = torch.stack(tensors).to(device)

    with torch.inference_mode():
        with torch.amp.autocast(
            device_type=device.type,
            enabled=(device.type == "cuda")
        ):
            logits = model(batch)

            probabilities = torch.softmax(logits, dim=1)[:, 1]

    ten_frame_probability = probabilities.float().mean().item()

    prediction = int(ten_frame_probability >= 0.5)

    video_path = str(info["video_path"])

    original_row = original[
        original["video_path"] == video_path
    ]

    original_probability = float(
        original_row.iloc[0]["fake_probability"]
    )

    actual_label = int(info["actual_label"])

    results.append({
        "video": folder.name,
        "video_path": video_path,
        "actual_label": actual_label,
        "original_3frame_probability": original_probability,
        "new_10frame_probability": ten_frame_probability,
        "original_prediction": int(
            original_row.iloc[0]["predicted_label"]
        ),
        "new_10frame_prediction": prediction,
        "correct_after_10frames": prediction == actual_label
    })

    print(
        f"{folder.name}: "
        f"3-frame={original_probability:.4f}, "
        f"10-frame={ten_frame_probability:.4f}, "
        f"prediction={prediction}"
    )


df = pd.DataFrame(results)

df.to_csv(OUTPUT, index=False)

print("\n===== EXPERIMENT SUMMARY =====")
print("Videos tested:", len(df))

if len(df) > 0:
    print(
        "Correct with original 3 frames:",
        (df["original_prediction"] == df["actual_label"]).sum()
    )

    print(
        "Correct with 10 frames:",
        df["correct_after_10frames"].sum()
    )

print("\nResults saved:", OUTPUT.resolve())
print("\n===== COMPLETE =====")
