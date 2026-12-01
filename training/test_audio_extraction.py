import os
import subprocess
import pandas as pd
import wave

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

INPUT_CSV = os.path.join(
    BASE_DIR, "training", "metadata_identity_split.csv"
)

OUTPUT_DIR = os.path.join(
    BASE_DIR, "training", "audio_extraction_test"
)

os.makedirs(OUTPUT_DIR, exist_ok=True)

df = pd.read_csv(INPUT_CSV).head(5)

print("===== TEST AUDIO EXTRACTION =====")

for index, row in df.iterrows():

    video_path = row["video_path"]

    output_path = os.path.join(
        OUTPUT_DIR, f"test_audio_{index:05d}.wav"
    )

    command = [
        "ffmpeg",
        "-y",
        "-i", video_path,
        "-map", "0:a:0",
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        "-c:a", "pcm_s16le",
        output_path
    ]

    print(f"\nExtracting video {index + 1}/5")

    result = subprocess.run(
        command,
        capture_output=True,
        text=True
    )

    if result.returncode != 0:
        print("FAILED:", video_path)
        print(result.stderr[-1000:])
        continue

    try:
        with wave.open(output_path, "rb") as audio:
            print("SUCCESS")
            print("Sample rate:", audio.getframerate())
            print("Channels:", audio.getnchannels())
            print("Duration:", round(
                audio.getnframes() / audio.getframerate(), 2
            ), "seconds")
            print("File size:", os.path.getsize(output_path), "bytes")

    except Exception as error:
        print("WAV verification failed:", error)

print("\n===== TEST COMPLETE =====")
print("Output folder:", OUTPUT_DIR)