
import os
import pandas as pd

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MANIFEST = os.path.join(BASE_DIR, "training", "audio_manifest.csv")

print("===== AUDIO DATASET VERIFICATION =====")

df = pd.read_csv(MANIFEST)

print("\nTotal manifest records:", len(df))

# Check required columns
required = ["video_path", "audio_path", "split", "visual_label", "type", "group_id"]
missing_columns = [c for c in required if c not in df.columns]

if missing_columns:
    raise ValueError(f"Missing columns: {missing_columns}")

# Check duplicate paths
print("Duplicate audio paths:", df["audio_path"].duplicated().sum())

# Check file existence and size
existing = df["audio_path"].apply(os.path.isfile)
print("Existing audio files:", existing.sum())
print("Missing audio files:", (~existing).sum())

valid_sizes = df["audio_path"].apply(
    lambda p: os.path.getsize(p) > 44 if os.path.isfile(p) else False
)

print("Valid non-empty WAV files:", valid_sizes.sum())
print("Invalid or empty files:", (~valid_sizes).sum())

# Check splits
print("\n===== SPLIT DISTRIBUTION =====")
print(df["split"].value_counts())

# Check original dataset categories
print("\n===== VIDEO TYPE DISTRIBUTION =====")
print(df["type"].value_counts())

# Audio labels based on FakeAVCeleb category names
def get_audio_label(video_type):
    name = str(video_type).lower()

    if "realaudio" in name:
        return 0
    elif "fakeaudio" in name:
        return 1
    return -1

df["audio_label"] = df["type"].apply(get_audio_label)

print("\n===== AUDIO LABEL DISTRIBUTION =====")
print(df["audio_label"].value_counts().sort_index())

print("\n===== AUDIO LABELS BY SPLIT =====")
print(pd.crosstab(df["split"], df["audio_label"]))

print("\n===== IDENTITY GROUP CHECK =====")
print("Identity groups:", df["group_id"].nunique())

cross_split = df.groupby("group_id")["split"].nunique()
print("Identity groups crossing splits:", (cross_split > 1).sum())

# Save audio label manifest
OUTPUT = os.path.join(BASE_DIR, "training", "audio_manifest_labeled.csv")
df.to_csv(OUTPUT, index=False)

print("\nLabeled manifest saved:", OUTPUT)

print("\n===== VERIFICATION COMPLETE =====")
