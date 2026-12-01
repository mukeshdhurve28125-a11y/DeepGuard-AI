
import os
import numpy as np
import pandas as pd
import librosa

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MANIFEST = os.path.join(
    BASE_DIR, "training", "audio_manifest_labeled.csv"
)

df = pd.read_csv(MANIFEST)

# Select one audio file
audio_path = df.iloc[0]["audio_path"]

print("===== MEL SPECTROGRAM TEST =====")
print("Audio file:", audio_path)

# Load audio
audio, sr = librosa.load(
    audio_path,
    sr=16000,
    mono=True
)

print("Sample rate:", sr)
print("Original duration:", round(len(audio) / sr, 2), "seconds")

# Make audio exactly 8 seconds
TARGET_LENGTH = 8 * sr

if len(audio) < TARGET_LENGTH:
    audio = np.pad(
        audio,
        (0, TARGET_LENGTH - len(audio))
    )
else:
    audio = audio[:TARGET_LENGTH]

# Generate Mel spectrogram
mel = librosa.feature.melspectrogram(
    y=audio,
    sr=sr,
    n_fft=1024,
    hop_length=512,
    n_mels=128,
    power=2.0
)

# Convert to log scale
log_mel = librosa.power_to_db(
    mel,
    ref=np.max
)

print("\n===== FEATURE RESULTS =====")
print("Mel shape:", mel.shape)
print("Log-Mel shape:", log_mel.shape)
print("Minimum value:", float(log_mel.min()))
print("Maximum value:", float(log_mel.max()))
print("Mean value:", float(log_mel.mean()))
print("NaN values:", int(np.isnan(log_mel).sum()))
print("Infinite values:", int(np.isinf(log_mel).sum()))

assert log_mel.shape == (128, 251)
assert np.isfinite(log_mel).all()

print("\nRESULT: MEL SPECTROGRAM TEST PASSED")
