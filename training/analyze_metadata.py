
from pathlib import Path
import pandas as pd

DATASET_DIR = Path(
    r"D:\TY\Deepgaurd_Ai_Project\dataset\FakeAVCeleb_v1.2"
)

CSV_FILE = DATASET_DIR / "meta_data.csv"

df = pd.read_csv(CSV_FILE)
df.columns = df.columns.str.strip()

print("\n===== DEEPGUARD METADATA ANALYSIS =====")

# 1. Dataset size
print("\n1. TOTAL RECORDS")
print(len(df))

# 2. Video labels
print("\n2. VIDEO CATEGORY DISTRIBUTION")
print(df["type"].value_counts(dropna=False))

# 3. Identity information
identity_columns = ["source", "target1", "target2"]

print("\n3. UNIQUE IDENTITY COUNTS")

for column in identity_columns:
    if column in df.columns:
        values = df[column].astype(str).str.strip()
        valid = values[~values.isin(["-", "", "nan", "None"])]

        print(f"\n{column}")
        print("Unique identities:", valid.nunique())
        print("Missing or placeholder:", len(values) - len(valid))
        print("Examples:", valid.unique()[:10].tolist())

# 4. Identity counts by video category
print("\n4. IDENTITIES BY VIDEO CATEGORY")

print(
    df.groupby("type")[identity_columns]
      .nunique()
      .to_string()
)

# 5. Method distribution
print("\n5. METHOD DISTRIBUTION")

if "method" in df.columns:
    print(df["method"].value_counts(dropna=False))

# 6. Duplicate video paths
print("\n6. DUPLICATE PATH CHECK")

if "Unnamed: 9" in df.columns:
    directory = df["Unnamed: 9"].astype(str).str.strip()
    filename = df["path"].astype(str).str.strip()

    combined = directory + "/" + filename

    print("Unique video paths:", combined.nunique())
    print("Duplicate path records:", combined.duplicated().sum())

# 7. Example records from each category
print("\n7. SAMPLE RECORDS BY CATEGORY")

for category in sorted(df["type"].dropna().unique()):
    print(f"\n{category}")

    columns = [
        "source", "target1", "target2",
        "method", "type", "path"
    ]

    print(
        df.loc[df["type"] == category, columns]
          .head(3)
          .to_string(index=False)
    )

print("\n===== ANALYSIS COMPLETE =====")
