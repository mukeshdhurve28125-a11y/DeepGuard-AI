
import os
from collections import Counter

BASE_DIR = r"D:\TY\Deepgaurd_Ai_Project"
DATASET_DIR = os.path.join(
    BASE_DIR, "dataset", "FakeAVCeleb_v1.2"
)

AUDIO_EXTENSIONS = {
    ".wav", ".mp3", ".flac", ".m4a",
    ".aac", ".ogg", ".wma"
}

print("===== AUDIO DATASET INSPECTION =====")
print("Dataset:", DATASET_DIR)

if not os.path.exists(DATASET_DIR):
    raise FileNotFoundError(
        "FakeAVCeleb dataset folder not found."
    )

audio_files = []
extension_counts = Counter()
folder_counts = Counter()
total_size = 0

for root, dirs, files in os.walk(DATASET_DIR):

    for filename in files:

        extension = os.path.splitext(filename)[1].lower()

        if extension in AUDIO_EXTENSIONS:

            path = os.path.join(root, filename)

            try:
                size = os.path.getsize(path)
            except OSError:
                continue

            audio_files.append(path)
            extension_counts[extension] += 1
            folder_counts[os.path.relpath(root, DATASET_DIR)] += 1
            total_size += size

print("\n===== AUDIO FILE SUMMARY =====")
print("Total audio files:", len(audio_files))
print("Total audio size (GB):", round(
    total_size / (1024 ** 3), 3
))

print("\n===== AUDIO FORMAT COUNTS =====")
for extension, count in extension_counts.most_common():
    print(extension, ":", count)

print("\n===== TOP 20 AUDIO FOLDERS =====")
for folder, count in folder_counts.most_common(20):
    print(folder, ":", count)

print("\n===== SAMPLE AUDIO FILES =====")
for path in audio_files[:20]:
    print(path)

print("\n===== COMPLETE =====")
