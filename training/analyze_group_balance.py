
from pathlib import Path
from collections import defaultdict, Counter
import pandas as pd
import re

DATASET_DIR = Path(
    r"D:\TY\Deepgaurd_Ai_Project\dataset\FakeAVCeleb_v1.2"
)

df = pd.read_csv(DATASET_DIR / "meta_data.csv")
df.columns = df.columns.str.strip()

ID_PATTERN = re.compile(r"id\d{5}", re.IGNORECASE)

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

def get_ids(row):
    ids = set()

    for column in ["source", "target1", "target2"]:
        value = str(row[column]).strip()
        if ID_PATTERN.fullmatch(value):
            ids.add(value.lower())

    filename_ids = ID_PATTERN.findall(str(row["path"]))
    ids.update(value.lower() for value in filename_ids)

    return ids

# First pass: build identity connections
for _, row in df.iterrows():
    ids = get_ids(row)

    for identity in ids:
        find(identity)

    if len(ids) > 1:
        ids = sorted(ids)
        for identity in ids[1:]:
            union(ids[0], identity)

# Second pass: collect identities and video rows by group
group_data = defaultdict(lambda: {
    "identities": set(),
    "rows": [],
})

for _, row in df.iterrows():
    ids = get_ids(row)

    if not ids:
        continue

    root = find(sorted(ids)[0])

    group_data[root]["identities"].update(ids)
    group_data[root]["rows"].append(row)

print("\n===== IDENTITY GROUP BALANCE =====")

for number, (root, info) in enumerate(
    sorted(group_data.items()), start=1
):
    group_df = pd.DataFrame(info["rows"])

    print(f"\nGROUP {number}")
    print("Identities:", len(info["identities"]))
    print("Metadata rows:", len(group_df))

    print("\nVideo type counts:")
    print(group_df["type"].value_counts().to_string())

    print("\nCategory counts:")
    print(group_df["category"].value_counts().to_string())

    print("\nUnique video paths:", group_df["path"].nunique())

print("\n===== TOTAL GROUPS =====")
print("Groups:", len(group_data))
print("Total identities:", sum(
    len(info["identities"]) for info in group_data.values()
))

print("\n===== COMPLETE =====")
