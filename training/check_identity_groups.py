
from pathlib import Path
from collections import Counter
import pandas as pd
import re

DATASET_DIR = Path(
    r"D:\TY\Deepgaurd_Ai_Project\dataset\FakeAVCeleb_v1.2"
)

df = pd.read_csv(DATASET_DIR / "meta_data.csv")
df.columns = df.columns.str.strip()

ID_PATTERN = re.compile(r"id\d{5}", re.IGNORECASE)

# Find identity IDs only when the complete value is an ID.
def exact_id(value):
    value = str(value).strip()
    return value if ID_PATTERN.fullmatch(value) else None

# Disjoint-set structure for grouping connected identities.
parent = {}

def find(x):
    parent.setdefault(x, x)
    if parent[x] != x:
        parent[x] = find(parent[x])
    return parent[x]

def union(a, b):
    ra, rb = find(a), find(b)
    if ra != rb:
        parent[rb] = ra

row_identity_counts = Counter()
rows_with_multiple_ids = 0
non_id_targets = []

for _, row in df.iterrows():
    ids = set()

    for column in ["source", "target1", "target2"]:
        value = str(row[column]).strip()

        found = exact_id(value)
        if found:
            ids.add(found)

        if column in ["target1", "target2"]:
            if value not in ["-", "nan", ""] and not found:
                non_id_targets.append((column, value, row["type"]))

    # Also inspect IDs appearing in the filename.
    filename_ids = ID_PATTERN.findall(str(row["path"]))
    ids.update(filename_ids)

    if ids:
        row_identity_counts[len(ids)] += 1

    if len(ids) > 1:
        rows_with_multiple_ids += 1
        first = sorted(ids)[0]

        for other in sorted(ids)[1:]:
            union(first, other)

# Build connected groups.
groups = {}

for identity in list(parent.keys()):
    root = find(identity)
    groups.setdefault(root, set()).add(identity)

group_sizes = sorted(
    [len(group) for group in groups.values()],
    reverse=True
)

print("\n===== IDENTITY CONNECTION ANALYSIS =====")
print("Total metadata rows:", len(df))
print("Unique source identities:", df["source"].nunique())
print("Rows involving multiple identifiable IDs:", rows_with_multiple_ids)
print("Identity groups:", len(groups))

print("\nLargest 20 identity group sizes:")
print(group_sizes[:20])

print("\nIdentity count per row:")
for count, rows in sorted(row_identity_counts.items()):
    print(f"{count} identity IDs: {rows} rows")

print("\n===== NON-ID TARGET EXAMPLES =====")
for item in non_id_targets[:30]:
    print(item)

print("\n===== COMPLETE =====")
