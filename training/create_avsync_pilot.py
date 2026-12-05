from pathlib import Path
import csv
import random
import subprocess
import cv2
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
TRAINING = ROOT / "training"
OUT = TRAINING / "avsync_pilot"
MANIFEST = TRAINING / "audio_manifest_labeled.csv"

WINDOW = 1.5
SHIFT_MIN = 0.7
SHIFT_MAX = 1.5
MAX_VIDEOS = {"train": 100, "validation": 30, "test": 30}
FPS = 5
SEED = 42

random.seed(SEED)
OUT.mkdir(parents=True, exist_ok=True)

df = pd.read_csv(MANIFEST)
required = {"video_path", "audio_path", "split", "visual_label", "audio_label", "type", "group_id"}
missing = required - set(df.columns)
if missing:
    raise ValueError(f"Missing manifest columns: {sorted(missing)}")

rows = []
errors = []

def extract_audio(source, start, destination):
    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-ss", f"{start:.3f}", "-i", str(source),
        "-t", str(WINDOW), "-vn", "-ac", "1", "-ar", "16000",
        "-c:a", "pcm_s16le", str(destination)
    ]
    result = subprocess.run(command, capture_output=True, text=True)
    return result.returncode == 0 and destination.exists() and destination.stat().st_size > 1000

for split, limit in MAX_VIDEOS.items():
    subset = df[df["split"].astype(str) == split].copy()
    subset = subset.sample(frac=1, random_state=SEED).head(limit)

    print(f"\nProcessing {split}: {len(subset)} videos")

    for index, row in subset.iterrows():
        video = Path(str(row["video_path"]))
        audio = Path(str(row["audio_path"]))

        if not video.is_absolute():
            video = ROOT / video
        if not audio.is_absolute():
            audio = ROOT / audio

        cap = cv2.VideoCapture(str(video))
        if not cap.isOpened() or not audio.exists():
            errors.append([str(video), "video_or_audio_unavailable"])
            cap.release()
            continue

        duration = cap.get(cv2.CAP_PROP_FRAME_COUNT) / max(cap.get(cv2.CAP_PROP_FPS), 1)
        cap.release()

        if duration < WINDOW + SHIFT_MAX + 0.5:
            errors.append([str(video), "video_too_short"])
            continue

        # Keep the aligned and shifted windows safely inside the video.
        # Balance shift directions and choose valid timestamps.
        direction = random.choice([-1, 1])
        shift = random.uniform(SHIFT_MIN, SHIFT_MAX)

        if direction == -1:
            min_start = max(0.5, 0.1 + shift)
            max_start = duration - WINDOW - 0.1
        else:
            min_start = 0.5
            max_start = duration - WINDOW - shift - 0.1

        if max_start <= min_start:
            errors.append([str(video), "no_valid_shift"])
            continue

        start = random.uniform(min_start, max_start)
        shifted_start = start + direction * shift

        video_id = f"{split}_{index}"
        for label, audio_start in [(1, start), (0, shifted_start)]:
            sample_dir = OUT / split / video_id / str(label)
            sample_dir.mkdir(parents=True, exist_ok=True)

            audio_out = sample_dir / "audio.wav"
            if not extract_audio(audio, audio_start, audio_out):
                errors.append([str(video), f"audio_extract_failed_label_{label}"])
                continue

            frames_dir = sample_dir / "frames"
            frames_dir.mkdir(exist_ok=True)
            cap = cv2.VideoCapture(str(video))
            frame_times = [start + i / FPS for i in range(int(WINDOW * FPS))]
            frame_ok = True

            for frame_index, timestamp in enumerate(frame_times):
                cap.set(cv2.CAP_PROP_POS_MSEC, timestamp * 1000)
                ok, frame = cap.read()
                if not ok:
                    frame_ok = False
                    break
                frame = cv2.resize(frame, (224, 224))
                if not cv2.imwrite(str(frames_dir / f"frame_{frame_index:03d}.jpg"), frame):
                    frame_ok = False
                    break
            cap.release()

            if not frame_ok:
                errors.append([str(video), f"frame_extract_failed_label_{label}"])
                continue

            rows.append({
                "video_path": str(video),
                "audio_source_path": str(audio),
                "split": split,
                "sync_label": label,
                "video_start_seconds": round(start, 4),
                "audio_start_seconds": round(audio_start, 4),
                "shift_seconds": round(audio_start - start, 4),
                "duration_seconds": WINDOW,
                "audio_segment": str(audio_out),
                "frames_dir": str(frames_dir),
                "visual_label": row["visual_label"],
                "audio_label": row["audio_label"],
                "type": row["type"],
                "group_id": row["group_id"]
            })

    print(f"Completed {split}")

manifest_out = OUT / "avsync_pilot_manifest.csv"
with manifest_out.open("w", newline="", encoding="utf-8") as f:
    writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()) if rows else [
        "video_path", "audio_source_path", "split", "sync_label",
        "video_start_seconds", "audio_start_seconds", "shift_seconds",
        "duration_seconds", "audio_segment", "frames_dir",
        "visual_label", "audio_label", "type", "group_id"
    ])
    writer.writeheader()
    writer.writerows(rows)

with (OUT / "errors.csv").open("w", newline="", encoding="utf-8") as f:
    writer = csv.writer(f)
    writer.writerow(["video_path", "error"])
    writer.writerows(errors)

print("\n===== AV-SYNC PILOT EXTRACTION COMPLETE =====")
print("Samples:", len(rows))
print("Errors:", len(errors))
if rows:
    print("Labels:", pd.Series([r["sync_label"] for r in rows]).value_counts().to_dict())
    print("Splits:", pd.Series([r["split"] for r in rows]).value_counts().to_dict())
print("Manifest:", manifest_out)
