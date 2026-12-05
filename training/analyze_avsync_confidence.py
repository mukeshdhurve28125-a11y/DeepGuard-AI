import csv
import torch
import numpy as np
from pathlib import Path
from torch.utils.data import DataLoader

training_source = Path("training/train_avsync.py").read_text(encoding="utf-8-sig")
definitions = training_source.split(
    'with MANIFEST.open(newline="", encoding="utf-8-sig") as f:', 1
)[0]
exec(compile(definitions, "train_avsync_definitions", "exec"))

OUTPUT = Path("training/model_output")
CHECKPOINT = OUTPUT / "best_avsync_pilot.pth"
REPORT = OUTPUT / "avsync_confidence_analysis.csv"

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

results = []
sample_index = 0

with torch.no_grad():
    for frames, audio, labels in loader:
        frames = frames.to(DEVICE)
        audio = audio.to(DEVICE)

        logits = model(frames, audio)
        probabilities = torch.softmax(logits, dim=1).cpu().numpy()
        predictions = probabilities.argmax(axis=1)

        for i in range(len(labels)):
            actual = int(labels[i])
            predicted = int(predictions[i])
            source = test_rows[sample_index]
            sample_index += 1

            results.append({
                "video_path": source["video_path"],
                "split": source["split"],
                "actual": actual,
                "actual_label": "aligned" if actual == 1 else "shifted",
                "predicted": predicted,
                "predicted_label": "aligned" if predicted == 1 else "shifted",
                "video_start_seconds": source["video_start_seconds"],
                "audio_start_seconds": source["audio_start_seconds"],
                "shift_seconds": source["shift_seconds"],
                "shift_magnitude_seconds": abs(float(source["shift_seconds"])),
                "shifted_probability": round(float(probabilities[i][0]), 4),
                "aligned_probability": round(float(probabilities[i][1]), 4),
                "confidence": round(float(probabilities[i].max()), 4),
                "correct": actual == predicted
            })

with REPORT.open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=list(results[0].keys()))
    writer.writeheader()
    writer.writerows(results)

for label, name in [(0, "SHIFTED"), (1, "ALIGNED")]:
    subset = [r for r in results if r["actual"] == label]
    correct = [r for r in subset if r["correct"]]
    wrong = [r for r in subset if not r["correct"]]

    print(f"\n{name}")
    print("Samples:", len(subset))
    print("Correct:", len(correct))
    print("Incorrect:", len(wrong))

    if correct:
        print("Mean correct confidence:",
              round(np.mean([r["confidence"] for r in correct]), 4))

    if wrong:
        print("Mean incorrect confidence:",
              round(np.mean([r["confidence"] for r in wrong]), 4))

print("\n===== CONFIDENCE ANALYSIS COMPLETE =====")
print("Checkpoint epoch:", checkpoint["epoch"])
print("Test samples:", len(results))
print("Overall accuracy:",
      round(np.mean([r["correct"] for r in results]), 4))
print("Mean confidence:",
      round(np.mean([r["confidence"] for r in results]), 4))
print("Report:", REPORT)
print("NOTE: Experimental synthetic-label pilot; not real-world lip-sync validation.")
