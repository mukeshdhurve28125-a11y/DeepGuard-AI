
import os
import pandas as pd

BASE_DIR = os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))
)

OUTPUT_DIR = os.path.join(
    BASE_DIR, "training", "model_output"
)

FILES = {
    "VISUAL": "test_video_predictions.csv",
    "AUDIO": "audio_test_predictions.csv"
}

dataframes = {}

for name, filename in FILES.items():

    path = os.path.join(OUTPUT_DIR, filename)

    print("\n" + "=" * 60)
    print(name, "PREDICTION FILE")
    print("=" * 60)

    df = pd.read_csv(path)
    dataframes[name] = df

    print("File:", filename)
    print("Rows:", len(df))

    print("\nColumns:")
    print(df.columns.tolist())

    print("\nFirst 3 rows:")
    print(df.head(3).to_string(index=False))

    print("\nDuplicate video paths:",
          df["video_path"].duplicated().sum()
          if "video_path" in df.columns else "COLUMN MISSING")

    if "visual_label" in df.columns:
        print("\nVisual label distribution:")
        print(df["visual_label"].value_counts())

    if "audio_label" in df.columns:
        print("\nAudio label distribution:")
        print(df["audio_label"].value_counts())

    if "predicted_label" in df.columns:
        print("\nPrediction distribution:")
        print(df["predicted_label"].value_counts())


print("\n" + "=" * 60)
print("VISUAL AND AUDIO ALIGNMENT CHECK")
print("=" * 60)

visual = dataframes["VISUAL"]
audio = dataframes["AUDIO"]

if "video_path" in visual.columns and "video_path" in audio.columns:

    visual_paths = set(visual["video_path"])
    audio_paths = set(audio["video_path"])

    print("Visual unique videos:", len(visual_paths))
    print("Audio unique videos:", len(audio_paths))

    print("Common videos:", len(visual_paths & audio_paths))
    print("Only visual:", len(visual_paths - audio_paths))
    print("Only audio:", len(audio_paths - visual_paths))

    print(
        "Same video sets:",
        visual_paths == audio_paths
    )

else:
    print("Cannot compare: video_path column missing.")

print("\n===== INSPECTION COMPLETE =====")
