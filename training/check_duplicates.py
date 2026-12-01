
from pathlib import Path
import pandas as pd

DATASET_DIR = Path(
    r"D:\TY\Deepgaurd_Ai_Project\dataset\FakeAVCeleb_v1.2"
)

df = pd.read_csv(DATASET_DIR / "meta_data.csv")
df.columns = df.columns.str.strip()

df["combined_path"] = (
    df["Unnamed: 9"].astype(str).str.strip()
    + "/"
    + df["path"].astype(str).str.strip()
)

duplicates = df[
    df.duplicated("combined_path", keep=False)
].sort_values("combined_path")

print("\n===== DUPLICATE VIDEO PATH ANALYSIS =====")
print("Duplicate records:", len(duplicates))

if not duplicates.empty:
    columns = [
        "source", "target1", "target2",
        "method", "type", "path", "Unnamed: 9"
    ]

    print(
        duplicates[columns].to_string(index=False)
    )

    print("\nLabels per duplicated path:")
    print(
        duplicates.groupby("combined_path")["type"]
        .nunique()
        .sort_values(ascending=False)
        .to_string()
    )

print("\n===== COMPLETE =====")
