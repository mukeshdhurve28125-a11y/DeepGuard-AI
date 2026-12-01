
import os
import numpy as np
import pandas as pd
import librosa
from tqdm import tqdm

# ==============================
# PATHS
# ==============================

BASE_DIR = os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))
)

MANIFEST = os.path.join(
    BASE_DIR, "training", "audio_manifest_labeled.csv"
)

OUTPUT_DIR = os.path.join(
    BASE_DIR, "training", "audio_features"
)

FEATURE_FILE = os.path.join(
    OUTPUT_DIR, "mel_features.npy"
)

INDEX_FILE = os.path.join(
    OUTPUT_DIR, "mel_features_index.csv"
)

# ==============================
# CONFIGURATION
# ==============================

SAMPLE_RATE = 16000
DURATION = 8
TARGET_LENGTH = SAMPLE_RATE * DURATION

N_MELS = 128
N_FFT = 1024
HOP_LENGTH = 512

# ==============================
# LOAD MANIFEST
# ==============================

df = pd.read_csv(MANIFEST)

print("===== AUDIO FEATURE PREPROCESSING =====")
print("Total audio files:", len(df))
print("Output directory:", OUTPUT_DIR)

os.makedirs(OUTPUT_DIR, exist_ok=True)

if os.path.exists(FEATURE_FILE):
    raise FileExistsError(
        "Feature cache already exists. "
        "Check the existing file before rerunning."
    )

# Expected shape: (videos, mel bands, time frames)
expected_shape = (len(df), N_MELS, 251)

# Create disk-backed feature array.
# This avoids loading the entire dataset into RAM.
features = np.lib.format.open_memmap(
    FEATURE_FILE,
    mode="w+",
    dtype=np.float16,
    shape=expected_shape
)

errors = []

# ==============================
# PROCESS AUDIO FILES
# ==============================

for index, row in tqdm(
    df.iterrows(),
    total=len(df),
    desc="Generating Mel features"
):
    audio_path = row["audio_path"]

    try:
        audio, sr = librosa.load(
            audio_path,
            sr=SAMPLE_RATE,
            mono=True
        )

        if len(audio) == 0:
            raise ValueError("Empty audio")

        # Center crop long audio.
        # Center pad short audio.
        if len(audio) > TARGET_LENGTH:
            start = (len(audio) - TARGET_LENGTH) // 2
            audio = audio[start:start + TARGET_LENGTH]

        elif len(audio) < TARGET_LENGTH:
            missing = TARGET_LENGTH - len(audio)
            left = missing // 2
            right = missing - left

            audio = np.pad(
                audio,
                (left, right)
            )

        mel = librosa.feature.melspectrogram(
            y=audio,
            sr=sr,
            n_fft=N_FFT,
            hop_length=HOP_LENGTH,
            n_mels=N_MELS,
            power=2.0
        )

        log_mel = librosa.power_to_db(
            mel,
            ref=np.max
        )

        if log_mel.shape != (128, 251):
            raise ValueError(
                f"Unexpected shape: {log_mel.shape}"
            )

        if not np.isfinite(log_mel).all():
            raise ValueError("NaN or infinite values found")

        features[index] = log_mel.astype(np.float16)

    except Exception as e:
        errors.append({
            "index": index,
            "audio_path": audio_path,
            "error": str(e)
        })

        # Mark failed feature with NaN.
        features[index] = np.nan

# Flush disk-backed array.
features.flush()
del features

# Save index in exactly the same row order.
df.to_csv(INDEX_FILE, index=False)

# Save error report.
error_file = os.path.join(
    OUTPUT_DIR, "preprocessing_errors.csv"
)

pd.DataFrame(errors).to_csv(
    error_file,
    index=False
)

# ==============================
# FINAL SUMMARY
# ==============================

print("\n===== PREPROCESSING SUMMARY =====")
print("Total files:", len(df))
print("Successful:", len(df) - len(errors))
print("Failed:", len(errors))
print("Feature shape:", expected_shape)
print("Feature dtype: float16")
print("Feature file:", FEATURE_FILE)
print("Index file:", INDEX_FILE)
print("Error file:", error_file)

if errors:
    print("\nFirst 10 errors:")
    for error in errors[:10]:
        print(error)

print("\n===== COMPLETE =====")
