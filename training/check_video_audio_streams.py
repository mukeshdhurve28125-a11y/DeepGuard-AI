
import os
import json
import subprocess
import pandas as pd
from tqdm import tqdm

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

INPUT_CSV = os.path.join(BASE_DIR, "training", "metadata_identity_split.csv")
OUTPUT_CSV = os.path.join(BASE_DIR, "training", "model_output", "audio_stream_inspection.csv")

print("===== VIDEO AUDIO STREAM INSPECTION =====", flush=True)

df = pd.read_csv(INPUT_CSV)

print("Total videos:", len(df), flush=True)
print("Columns:", list(df.columns), flush=True)

path_column = next(
    (c for c in ["video_path", "path", "source_path", "filepath"] if c in df.columns),
    None
)

if path_column is None:
    raise ValueError("Video path column not found in metadata CSV.")

os.makedirs(os.path.dirname(OUTPUT_CSV), exist_ok=True)

results = []

for _, row in tqdm(df.iterrows(), total=len(df), desc="Checking audio"):
    video_path = str(row[path_column])

    if not os.path.isabs(video_path):
        video_path = os.path.join(BASE_DIR, video_path)

    result = {
        "video_path": video_path,
        "split": row.get("split", ""),
        "visual_label": row.get("visual_label", ""),
        "audio_present": False,
        "codec": "",
        "sample_rate": "",
        "channels": "",
        "error": ""
    }

    if not os.path.isfile(video_path):
        result["error"] = "Video file not found"
        results.append(result)
        continue

    command = [
        "ffprobe",
        "-v", "error",
        "-select_streams", "a",
        "-show_entries", "stream=codec_name,sample_rate,channels",
        "-of", "json",
        video_path
    ]

    try:
        process = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=30
        )

        if process.returncode != 0:
            result["error"] = process.stderr.strip()
        else:
            data = json.loads(process.stdout)
            streams = data.get("streams", [])

            if streams:
                result["audio_present"] = True
                result["codec"] = streams[0].get("codec_name", "")
                result["sample_rate"] = streams[0].get("sample_rate", "")
                result["channels"] = streams[0].get("channels", "")

    except Exception as e:
        result["error"] = str(e)

    results.append(result)

output = pd.DataFrame(results)
output.to_csv(OUTPUT_CSV, index=False)

unique_videos = output.drop_duplicates("video_path")

print("\n===== AUDIO INSPECTION SUMMARY =====")
print("Total videos checked:", len(unique_videos))
print("Videos with audio:", unique_videos["audio_present"].sum())
print("Videos without audio:", (~unique_videos["audio_present"]).sum())
print("\nAudio codec counts:")
print(unique_videos[unique_videos["audio_present"]]["codec"].value_counts())
print("\nErrors:")
print(output["error"].value_counts().head(10))
print("\nSaved report:", OUTPUT_CSV)
print("\n===== COMPLETE =====")
