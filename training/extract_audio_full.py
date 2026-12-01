
import os
import subprocess
import pandas as pd
from tqdm import tqdm

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

INPUT_CSV = os.path.join(
    BASE_DIR, "training", "metadata_identity_split.csv"
)

OUTPUT_DIR = os.path.join(
    BASE_DIR, "training", "audio_wav"
)

MANIFEST_PATH = os.path.join(
    BASE_DIR, "training", "audio_manifest.csv"
)

ERROR_PATH = os.path.join(
    BASE_DIR, "training", "audio_extraction_errors.csv"
)

os.makedirs(OUTPUT_DIR, exist_ok=True)

df = pd.read_csv(INPUT_CSV)
results = []
errors = []

print("===== FULL AUDIO EXTRACTION =====")
print("Total videos:", len(df))

for index, row in tqdm(df.iterrows(), total=len(df), desc="Extracting audio"):

    video_path = str(row["video_path"])
    audio_path = os.path.join(OUTPUT_DIR, f"audio_{index:05d}.wav")

    command = [
        "ffmpeg", "-y",
        "-i", video_path,
        "-map", "0:a:0",
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        "-c:a", "pcm_s16le",
        audio_path
    ]

    try:
        process = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=120
        )

        if process.returncode == 0 and os.path.isfile(audio_path):
            results.append({
                "video_path": video_path,
                "audio_path": audio_path,
                "split": row["split"],
                "visual_label": row["visual_label"],
                "type": row["type"],
                "group_id": row["group_id"],
                "duration_seconds": os.path.getsize(audio_path) / 32000
            })
        else:
            errors.append({
                "video_path": video_path,
                "error": process.stderr[-1000:]
            })

    except Exception as e:
        errors.append({
            "video_path": video_path,
            "error": str(e)
        })

pd.DataFrame(results).to_csv(MANIFEST_PATH, index=False)
pd.DataFrame(errors).to_csv(ERROR_PATH, index=False)

print("\n===== EXTRACTION SUMMARY =====")
print("Total videos:", len(df))
print("Successful audio files:", len(results))
print("Failed extractions:", len(errors))

if results:
    summary = pd.DataFrame(results)
    print("\nCounts by split:")
    print(summary.groupby("split").size())

print("\nManifest:", MANIFEST_PATH)
print("Error log:", ERROR_PATH)
print("\n===== COMPLETE =====")
