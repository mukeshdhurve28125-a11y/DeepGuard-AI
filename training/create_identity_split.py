
from pathlib import Path
from collections import defaultdict
import pandas as pd
import re
import random

DATASET_DIR = Path(
    r"D:\TY\Deepgaurd_Ai_Project\dataset\FakeAVCeleb_v1.2"
)

OUTPUT_FILE = Path("training/metadata_identity_split.csv")
SEED = 42

df = pd.read_csv(DATASET_DIR / "meta_data.csv")
df.columns = df.columns.str.strip()

ID_PATTERN = re.compile(r"id\d{5}", re.IGNORECASE)

def get_ids(row):
    ids = set()

    for column in ["source", "target1", "target2"]:
        value = str(row[column]).strip()
        if ID_PATTERN.fullmatch(value):
            ids.add(value.lower())

    ids.update(
        value.lower()
        for value in ID_PATTERN.findall(str(row["path"]))
    )

    return ids

# Build identity connections
parent = {}

def find(x):
    parent.setdefault(x, x)
    if parent[x] != x:
        parent[x] = find(parent[x])
    return parent[x]

def union(a, b):
    ra = find(a)
    rb = find(b)

    if ra != rb:
        parent[rb] = ra

for _, row in df.iterrows():
    ids = get_ids(row)

    for identity in ids:
        find(identity)

    ids = sorted(ids)

    for identity in ids[1:]:
        union(ids[0], identity)

# Assign each metadata row to its final identity group
df["group_id"] = df.apply(
    lambda row: find(sorted(get_ids(row))[0]),
    axis=1
)

# Build full physical video paths
def make_full_path(row):
    directory = str(row["Unnamed: 9"]).replace("\\", "/")
    directory = directory.removeprefix("FakeAVCeleb/")

    return str(
        (DATASET_DIR / directory / str(row["path"])).resolve()
    )

df["video_path"] = df.apply(make_full_path, axis=1)

# Assign visual labels
label_map = {
    "RealVideo-RealAudio": 0,
    "RealVideo-FakeAudio": 0,
    "FakeVideo-RealAudio": 1,
    "FakeVideo-FakeAudio": 1,
}

df["visual_label"] = df["type"].map(label_map)

if df["visual_label"].isna().any():
    raise ValueError("Unknown video type found!")

# Check duplicate physical paths for conflicting labels/groups
conflicts = df.groupby("video_path").agg(
    label_count=("visual_label", "nunique"),
    group_count=("group_id", "nunique")
)

bad = conflicts[
    (conflicts["label_count"] > 1) |
    (conflicts["group_count"] > 1)
]

if len(bad):
    print("ERROR: Conflicting duplicate video paths found:")
    print(bad.head(20))
    raise ValueError("Resolve duplicate conflicts before splitting.")

original_rows = len(df)

# Remove repeated metadata records for the same physical video
df = df.drop_duplicates(
    subset=["video_path"],
    keep="first"
).copy()

print("\n===== DEDUPLICATION =====")
print("Original metadata rows:", original_rows)
print("Unique physical videos:", len(df))
print("Duplicate metadata rows removed:", original_rows - len(df))

# Randomly assign complete identity groups
groups = sorted(df["group_id"].unique().tolist())

if len(groups) != 10:
    raise ValueError(
        f"Expected 10 identity groups, found {len(groups)}"
    )

rng = random.Random(SEED)
rng.shuffle(groups)

train_groups = groups[:7]
val_groups = groups[7:8]
test_groups = groups[8:10]

def assign_split(group):
    if group in train_groups:
        return "train"
    if group in val_groups:
        return "validation"
    return "test"

df["split"] = df["group_id"].map(assign_split)

# Verify that no identity group crosses splits
group_split_counts = df.groupby("group_id")["split"].nunique()

if (group_split_counts > 1).any():
    raise ValueError("Identity leakage detected!")

# Verify every video exists
missing = df[~df["video_path"].map(
    lambda path: Path(path).is_file()
)]

if len(missing):
    raise FileNotFoundError(
        f"{len(missing)} video files are missing."
    )

# Print split summary
print("\n===== IDENTITY GROUP ASSIGNMENT =====")
print("Training groups:", train_groups)
print("Validation groups:", val_groups)
print("Testing groups:", test_groups)

print("\n===== SPLIT SUMMARY =====")

for split in ["train", "validation", "test"]:
    part = df[df["split"] == split]

    print(f"\n{split.upper()}")
    print("Identity groups:", part["group_id"].nunique())
    print("Video count:", len(part))
    print("Real videos:", int((part["visual_label"] == 0).sum()))
    print("Fake videos:", int((part["visual_label"] == 1).sum()))

    print("\nVideo type counts:")
    print(part["type"].value_counts().to_string())

# Save manifest
columns = [
    "video_path",
    "type",
    "visual_label",
    "group_id",
    "split",
    "method",
    "race",
    "gender",
]

df[columns].to_csv(OUTPUT_FILE, index=False)

print("\nSaved split manifest:", OUTPUT_FILE)
print("\n===== SPLIT COMPLETE =====")
