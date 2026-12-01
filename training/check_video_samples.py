
from pathlib import Path
import cv2
import pandas as pd

DATASET_DIR = Path(
    r"D:\TY\Deepgaurd_Ai_Project\dataset\FakeAVCeleb_v1.2"
)

CSV_FILE = DATASET_DIR / "meta_data.csv"

OUTPUT_DIR = Path("training/preview_frames")
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

df = pd.read_csv(CSV_FILE)

# Remove accidental whitespace in column names
df.columns = df.columns.str.strip()

DIRECTORY_COLUMN = "Unnamed: 9"

def get_video_path(row):
    filename = str(row["path"]).strip()
    directory = str(row[DIRECTORY_COLUMN]).strip()

    directory = directory.replace("\\", "/")
    parts = Path(directory).parts

    if parts and parts[0].lower() == "fakeavceleb":
        parts = parts[1:]

    return DATASET_DIR.joinpath(*parts, filename)

print("\n===== VIDEO SAMPLE TEST =====")

for category in sorted(df["type"].dropna().unique()):

    category_df = df[df["type"] == category].head(3)

    print(f"\nCATEGORY: {category}")

    for index, (_, row) in enumerate(category_df.iterrows()):

        video_path = get_video_path(row)

        print(f"\nVideo: {video_path.name}")

        cap = cv2.VideoCapture(str(video_path))

        if not cap.isOpened():
            print("STATUS: FAILED TO OPEN")
            continue

        fps = cap.get(cv2.CAP_PROP_FPS)
        frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

        duration = frame_count / fps if fps > 0 else 0

        # Read a middle frame
        if frame_count > 0:
            cap.set(
                cv2.CAP_PROP_POS_FRAMES,
                frame_count // 2
            )

        success, frame = cap.read()
        cap.release()

        if success and frame is not None:
            output_name = (
                category.replace("-", "_")
                + f"_{index + 1}.jpg"
            )

            output_path = OUTPUT_DIR / output_name

            cv2.imwrite(str(output_path), frame)

            print("STATUS: SUCCESS")
            print(f"Resolution: {width} x {height}")
            print(f"FPS: {fps:.2f}")
            print(f"Duration: {duration:.2f} seconds")
            print(f"Preview: {output_path}")
        else:
            print("STATUS: FRAME EXTRACTION FAILED")

print("\n===== SAMPLE TEST COMPLETE =====")
