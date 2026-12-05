import csv
import json
import sys
import time
import zipfile
import tempfile
import logging
from pathlib import Path

import pandas as pd
import torch

ROOT = Path.cwd()
TRAIN = ROOT / "training"
MANIFEST = TRAIN / "avsync_syncnet_400_manifest.csv"
OUTPUT = TRAIN / "avsync_syncnet_400_results.csv"
WHEEL = TRAIN / "syncnet_python-0.2.3-py3-none-any.whl"
S3FD = TRAIN / "syncnet_pretrained" / "sfd_face.pth"
SYNCNET = TRAIN / "syncnet_pretrained" / "syncnet_v2.model"

if OUTPUT.exists():
    raise SystemExit("STOP: Results file already exists. Refusing to overwrite.")
if not MANIFEST.exists() or not WHEEL.exists() or not S3FD.exists() or not SYNCNET.exists():
    raise SystemExit("STOP: Required manifest, wheel, or checkpoint missing.")

logging.basicConfig(level=logging.ERROR)
df = pd.read_csv(MANIFEST)

required = {"video_path", "audio_path", "type", "group_id", "split", "duration_seconds"}
if not required.issubset(df.columns):
    raise SystemExit("STOP: Manifest columns are incomplete.")
if len(df) != 400:
    raise SystemExit(f"STOP: Expected 400 rows, found {len(df)}.")
if df[["video_path", "audio_path"]].isna().any().any():
    raise SystemExit("STOP: Manifest contains missing media paths.")

for col in ("video_path", "audio_path"):
    missing = [p for p in df[col] if not Path(str(p)).is_file()]
    if missing:
        raise SystemExit(f"STOP: {len(missing)} missing files in {col}.")

fields = [
    "video_path", "audio_path", "type", "group_id", "split",
    "duration_seconds", "status", "offsets_frames", "offsets_ms",
    "confidences", "distances", "max_confidence", "min_distance",
    "has_face", "track_count", "elapsed_seconds",
    "error_type", "error_message"
]

device = "cuda" if torch.cuda.is_available() else "cpu"
print("DEVICE:", device, flush=True)
print("SAMPLES:", len(df), flush=True)
print("Loading SyncNet pipeline...", flush=True)

with tempfile.TemporaryDirectory(prefix="syncnet_wheel_") as package_dir:
    with zipfile.ZipFile(WHEEL) as z:
        z.extractall(package_dir)
    sys.path.insert(0, package_dir)

    from syncnet_python.syncnet_pipeline import SyncNetPipeline

    cfg = {
        "s3fd_weights": str(S3FD.resolve()),
        "syncnet_weights": str(SYNCNET.resolve()),
        "batch_size": 20,
        "min_track": 50,
        "frame_rate": 25,
        "vshift": 15,
        "audio_sample_rate": 16000,
    }
    pipeline = SyncNetPipeline(cfg, device=device)

    with OUTPUT.open("x", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        f.flush()

        completed = 0
        failed = 0
        started_all = time.time()

        for idx, row in df.iterrows():
            started = time.time()
            result = {
                "video_path": row["video_path"],
                "audio_path": row["audio_path"],
                "type": row["type"],
                "group_id": row["group_id"],
                "split": row["split"],
                "duration_seconds": row["duration_seconds"],
                "status": "error",
                "offsets_frames": "[]",
                "offsets_ms": "[]",
                "confidences": "[]",
                "distances": "[]",
                "max_confidence": "",
                "min_distance": "",
                "has_face": False,
                "track_count": 0,
                "elapsed_seconds": "",
                "error_type": "",
                "error_message": "",
            }

            try:
                offsets, confs, dists, max_conf, min_dist, face_data, has_face = (
                    pipeline.inference(
                        str(row["video_path"]),
                        audio_path=str(row["audio_path"])
                    )
                )

                offsets = [int(x) for x in offsets]
                confs = [float(x) for x in confs]
                dists = [float(x) for x in dists]

                result.update({
                    "status": "success" if offsets else "no_track",
                    "offsets_frames": json.dumps(offsets),
                    "offsets_ms": json.dumps([x * 40 for x in offsets]),
                    "confidences": json.dumps(confs),
                    "distances": json.dumps(dists),
                    "max_confidence": float(max_conf),
                    "min_distance": float(min_dist),
                    "has_face": bool(has_face),
                    "track_count": len(offsets),
                })
                completed += 1

            except Exception as e:
                failed += 1
                result["error_type"] = type(e).__name__
                result["error_message"] = str(e)[:500]

            result["elapsed_seconds"] = round(time.time() - started, 3)
            writer.writerow(result)
            f.flush()

            n = idx + 1
            if n % 10 == 0 or n == len(df):
                elapsed = time.time() - started_all
                print(
                    f"PROGRESS {n}/{len(df)} | successful={completed} "
                    f"| errors={failed} | elapsed={elapsed/60:.1f} min",
                    flush=True
                )

print("EVALUATION FINISHED")
print("RESULTS:", OUTPUT)
print("SUCCESS:", completed)
print("ERRORS:", failed)
