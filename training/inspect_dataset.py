
from pathlib import Path
import pandas as pd

DATASET_DIR = Path(
    r"D:\TY\Deepgaurd_Ai_Project\dataset\FakeAVCeleb_v1.2"
)

CSV_FILE = DATASET_DIR / "meta_data.csv"

print("\n===== DEEPGUARD AI PATH VERIFICATION =====")

df = pd.read_csv(CSV_FILE)

# Remove spaces from column names
df.columns = df.columns.str.strip()

# The last column contains the directory path
directory_column = "Unnamed: 9"

if directory_column not in df.columns:
    raise ValueError("Expected directory column not found.")

found_paths = []
missing_paths = []

for _, row in df.iterrows():

    filename = str(row["path"]).strip()
    directory = str(row[directory_column]).strip()

    if not filename or filename.lower() == "nan":
        missing_paths.append(filename)
        continue

    if not directory or directory.lower() == "nan":
        missing_paths.append(filename)
        continue

    directory = directory.replace("\\", "/")
    parts = Path(directory).parts

    # Remove the leading FakeAVCeleb directory name
    if parts and parts[0].lower() == "fakeavceleb":
        parts = parts[1:]

    full_path = DATASET_DIR.joinpath(*parts, filename)

    if full_path.is_file():
        found_paths.append(full_path)
    else:
        missing_paths.append(str(full_path))

print("Total metadata records:", len(df))
print("Video files found:", len(found_paths))
print("Video files missing:", len(missing_paths))

print("\nFirst 5 verified video paths:")

for path in found_paths[:5]:
    print(path)

print("\nFirst 10 missing paths:")

for path in missing_paths[:10]:
    print(path)

print("\n===== VERIFICATION COMPLETE =====")
