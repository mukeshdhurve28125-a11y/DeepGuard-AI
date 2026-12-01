
from pathlib import Path
import pandas as pd
import csv
import re

DATASET_DIR = Path(
    r"D:\TY\Deepgaurd_Ai_Project\dataset\FakeAVCeleb_v1.2"
)

CSV_FILE = DATASET_DIR / "meta_data.csv"

print("\n===== RAW CSV FIRST 5 ROWS =====")

with open(CSV_FILE, "r", encoding="utf-8-sig", newline="") as f:
    reader = csv.reader(f)
    for i, row in enumerate(reader):
        print(f"Row {i}: {row}")
        if i >= 4:
            break

df = pd.read_csv(CSV_FILE)
df.columns = df.columns.str.strip()

print("\n===== COLUMN NAMES =====")
print(df.columns.tolist())

print("\n===== SAMPLE METADATA =====")
print(df.head(10).to_string(index=False))

print("\n===== TARGET1 VALUES =====")
print("Examples:")
print(df["target1"].dropna().astype(str).unique()[:40])

print("\n===== TARGET2 VALUES =====")
print("Examples:")
print(df["target2"].dropna().astype(str).unique()[:40])

print("\n===== FILENAME ID PATTERNS =====")

filenames = df["path"].astype(str)

extracted_ids = set()

for filename in filenames:
    extracted_ids.update(
        re.findall(r"id\d{5}", filename, flags=re.IGNORECASE)
    )

print("Unique IDs found in filenames:", len(extracted_ids))
print("First 40 IDs:", sorted(extracted_ids)[:40])

print("\n===== SOURCE ID COUNT =====")
print("Unique source values:", df["source"].nunique())
print("Source examples:", df["source"].dropna().unique()[:20])

print("\n===== COMPLETE =====")
