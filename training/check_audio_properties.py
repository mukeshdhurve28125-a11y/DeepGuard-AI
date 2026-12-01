
import os
import wave
import pandas as pd
from tqdm import tqdm

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MANIFEST = os.path.join(
    BASE_DIR, "training", "audio_manifest_labeled.csv"
)

df = pd.read_csv(MANIFEST)

print("===== AUDIO PROPERTIES CHECK =====")
print("Total files:", len(df))

sample_rates = {}
channels = {}
durations = []
errors = []

for _, row in tqdm(df.iterrows(), total=len(df), desc="Checking WAV files"):
    path = row["audio_path"]

    try:
        with wave.open(path, "rb") as audio:
            sr = audio.getframerate()
            ch = audio.getnchannels()
            frames = audio.getnframes()

            duration = frames / sr

            sample_rates[sr] = sample_rates.get(sr, 0) + 1
            channels[ch] = channels.get(ch, 0) + 1
            durations.append(duration)

            if sr != 16000 or ch != 1 or frames == 0:
                errors.append(path)

    except Exception as e:
        errors.append(f"{path}: {e}")

print("\n===== RESULTS =====")
print("Sample rates:", sample_rates)
print("Channels:", channels)

if durations:
    print("Minimum duration:", round(min(durations), 2), "seconds")
    print("Maximum duration:", round(max(durations), 2), "seconds")
    print("Average duration:", round(sum(durations) / len(durations), 2), "seconds")

print("Invalid files:", len(errors))

if errors:
    print("First 10 errors:")
    for error in errors[:10]:
        print(error)

print("\n===== COMPLETE =====")
