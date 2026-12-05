import csv, json, sys, zipfile, tempfile, time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from scipy.io import wavfile
from scipy.signal import resample_poly

TRAIN = Path("training")
MANIFEST = TRAIN / "avsync_controlled_shift_40_manifest.csv"
BASE = TRAIN / "avsync_syncnet_400_results.csv"
OUTPUT = TRAIN / "avsync_controlled_shift_40_results.csv"
WHEEL = TRAIN / "syncnet_python-0.2.3-py3-none-any.whl"
S3FD = TRAIN / "syncnet_pretrained/sfd_face.pth"
SYNC = TRAIN / "syncnet_pretrained/syncnet_v2.model"

if OUTPUT.exists():
    raise SystemExit("STOP: Results already exist; refusing overwrite.")

for p in [MANIFEST, BASE, WHEEL, S3FD, SYNC]:
    if not p.exists():
        raise SystemExit(f"STOP: Missing required file: {p}")

manifest = pd.read_csv(MANIFEST)
base = pd.read_csv(BASE)

if len(manifest) != 40:
    raise SystemExit("STOP: Expected 40 manifest rows.")

base_lookup = {str(r.video_path): r for r in base.itertuples()}

fields = [
    "video_path", "type", "group_id", "variant",
    "injected_shift_ms", "expected_offset_change_frames",
    "measured_offsets_frames", "median_offset_frames",
    "confidences", "distances", "has_face", "track_count",
    "status", "elapsed_seconds", "error"
]

device = "cuda" if torch.cuda.is_available() else "cpu"
print("DEVICE:", device, flush=True)

with tempfile.TemporaryDirectory(prefix="syncnet_controlled_wheel_") as package_dir:
    with zipfile.ZipFile(WHEEL) as z:
        z.extractall(package_dir)
    sys.path.insert(0, package_dir)

    from syncnet_python.syncnet_pipeline import SyncNetPipeline

    cfg = {
        "s3fd_weights": str(S3FD.resolve()),
        "syncnet_weights": str(SYNC.resolve()),
        "batch_size": 20,
        "min_track": 50,
        "frame_rate": 25,
        "vshift": 15,
        "audio_sample_rate": 16000,
    }
    pipeline = SyncNetPipeline(cfg, device=device)

    completed = 0
    errors = 0
    started_all = time.time()

    with OUTPUT.open("x", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fields)
        writer.writeheader()
        f.flush()

        for index, row in manifest.iterrows():
            video = str(row.video_path)
            audio = str(row.audio_path)
            original = base_lookup.get(video)

            if original is None:
                print("STOP: Original result missing:", video, flush=True)
                break

            try:
                rate, samples = wavfile.read(audio)

                if samples.ndim == 2:
                    samples = samples.astype(np.float32).mean(axis=1)

                if rate != 16000:
                    from math import gcd
                    g = gcd(16000, int(rate))
                    samples = resample_poly(samples, 16000 // g, int(rate) // g)
                    rate = 16000

                if len(samples) < 6400:
                    raise ValueError("Audio too short for 200ms shift test.")

                shift = 3200
                variants = {
                    "delayed_200ms": (np.concatenate([
                        np.zeros(shift, dtype=samples.dtype), samples[:-shift]
                    ]), -5),
                    "advanced_200ms": (np.concatenate([
                        samples[shift:], np.zeros(shift, dtype=samples.dtype)
                    ]), 5)
                }

                for variant, (changed, expected) in variants.items():
                    started = time.time()
                    record = {
                        "video_path": video,
                        "type": row.type,
                        "group_id": row.group_id,
                        "variant": variant,
                        "injected_shift_ms": 200 if variant == "delayed_200ms" else -200,
                        "expected_offset_change_frames": expected,
                        "measured_offsets_frames": "[]",
                        "median_offset_frames": "",
                        "confidences": "[]",
                        "distances": "[]",
                        "has_face": False,
                        "track_count": 0,
                        "status": "error",
                        "elapsed_seconds": "",
                        "error": ""
                    }

                    try:
                        with tempfile.TemporaryDirectory(prefix="syncnet_shift_") as td:
                            shifted_audio = Path(td) / "shifted.wav"
                            wavfile.write(str(shifted_audio), rate, changed)
                            off, conf, dist, max_conf, min_dist, face_data, has_face = (
                                pipeline.inference(video, audio_path=str(shifted_audio))
                            )

                        off = [int(x) for x in off]
                        conf = [float(x) for x in conf]
                        dist = [float(x) for x in dist]

                        record.update({
                            "measured_offsets_frames": json.dumps(off),
                            "median_offset_frames": float(np.median(off)) if off else "",
                            "confidences": json.dumps(conf),
                            "distances": json.dumps(dist),
                            "has_face": bool(has_face),
                            "track_count": len(off),
                            "status": "success" if off else "no_track"
                        })
                        completed += 1

                    except Exception as e:
                        errors += 1
                        record["error"] = f"{type(e).__name__}: {str(e)[:400]}"

                    record["elapsed_seconds"] = round(time.time() - started, 3)
                    writer.writerow(record)
                    f.flush()

            except Exception as e:
                errors += 1
                print(f"SAMPLE ERROR {index+1}: {type(e).__name__}: {e}", flush=True)

            if (index + 1) % 5 == 0 or index == len(manifest) - 1:
                print(
                    f"VIDEOS {index+1}/40 | SHIFT TESTS SAVED {completed+errors} "
                    f"| SUCCESS {completed} | ERRORS {errors} "
                    f"| ELAPSED {(time.time()-started_all)/60:.1f} min",
                    flush=True
                )

print("CONTROLLED VALIDATION FINISHED")
print("RESULTS:", OUTPUT)
print("SUCCESS:", completed)
print("ERRORS:", errors)
