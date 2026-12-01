
import os
import numpy as np
import pandas as pd

from sklearn.metrics import (
    accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    balanced_accuracy_score,
    roc_auc_score,
    confusion_matrix,
    classification_report
)

# ==========================================
# PATHS
# ==========================================

BASE_DIR = os.path.dirname(
    os.path.dirname(os.path.abspath(__file__))
)

OUTPUT_DIR = os.path.join(
    BASE_DIR, "training", "model_output"
)

VISUAL_FILE = os.path.join(
    OUTPUT_DIR, "validation_video_predictions.csv"
)

AUDIO_FILE = os.path.join(
    OUTPUT_DIR, "audio_validation_predictions.csv"
)

OUTPUT_FILE = os.path.join(
    OUTPUT_DIR, "multimodal_validation_predictions.csv"
)


# ==========================================
# LOAD PREDICTIONS
# ==========================================

print("===== MULTIMODAL FUSION EVALUATION =====")

visual = pd.read_csv(VISUAL_FILE)
audio = pd.read_csv(AUDIO_FILE)

print("Visual predictions:", len(visual))
print("Audio predictions:", len(audio))

# ==========================================
# CHECK REQUIRED COLUMNS
# ==========================================

visual_required = {
    "video_path",
    "label",
    "fake_probability",
    "predicted_label"
}

audio_required = {
    "video_path",
    "audio_label",
    "fake_audio_probability",
    "predicted_label",
    "type"
}

assert visual_required.issubset(visual.columns), (
    "Visual prediction file is missing required columns."
)

assert audio_required.issubset(audio.columns), (
    "Audio prediction file is missing required columns."
)

assert not visual["video_path"].duplicated().any()
assert not audio["video_path"].duplicated().any()

# ==========================================
# MERGE USING VIDEO PATH
# ==========================================

print("\n===== ALIGNING PREDICTIONS =====")

merged = pd.merge(
    visual[
        [
            "video_path",
            "label",
            "fake_probability",
            "predicted_label"
        ]
    ],
    audio[
        [
            "video_path",
            "audio_label",
            "fake_audio_probability",
            "predicted_label",
            "type"
        ]
    ],
    on="video_path",
    how="inner",
    validate="one_to_one",
    suffixes=("_visual", "_audio")
)

assert len(merged) == len(visual)
assert len(merged) == len(audio)

print("Matched videos:", len(merged))

# ==========================================
# CHECK LABEL CONSISTENCY
# ==========================================

expected_visual = (
    merged["type"]
    .str.startswith("FakeVideo-")
    .astype(int)
)

expected_audio = (
    merged["type"]
    .str.endswith("-FakeAudio")
    .astype(int)
)

visual_mismatches = int(
    (merged["label"] != expected_visual).sum()
)

audio_mismatches = int(
    (merged["audio_label"] != expected_audio).sum()
)

print("Visual label mismatches:", visual_mismatches)
print("Audio label mismatches:", audio_mismatches)

assert visual_mismatches == 0
assert audio_mismatches == 0

# ==========================================
# PREPARE LABELS AND PROBABILITIES
# ==========================================

y_visual = merged["label"].to_numpy()
y_audio = merged["audio_label"].to_numpy()

p_visual = merged["fake_probability"].to_numpy()
p_audio = merged["fake_audio_probability"].to_numpy()

assert np.isfinite(p_visual).all()
assert np.isfinite(p_audio).all()

assert np.all((p_visual >= 0) & (p_visual <= 1))
assert np.all((p_audio >= 0) & (p_audio <= 1))

# ==========================================
# MULTIMODAL FUSION
# ==========================================

# Overall manipulation label:
# Fake if either video OR audio is fake.

y_overall = np.logical_or(
    y_visual == 1,
    y_audio == 1
).astype(int)

# Combined fake probability:
# Maximum probability from either modality.

p_fusion = np.maximum(
    p_visual,
    p_audio
)

# Combined prediction:
# Fake if either modality predicts fake.

pred_fusion = np.logical_or(
    merged["predicted_label_visual"].to_numpy() == 1,
    merged["predicted_label_audio"].to_numpy() == 1
).astype(int)

# ==========================================
# METRIC FUNCTION
# ==========================================

def evaluate_model(name, y_true, y_pred, y_prob):

    print("\n" + "=" * 55)
    print(name)
    print("=" * 55)

    accuracy = accuracy_score(y_true, y_pred)

    precision = precision_score(
        y_true, y_pred, zero_division=0
    )

    recall = recall_score(
        y_true, y_pred, zero_division=0
    )

    f1 = f1_score(
        y_true, y_pred, zero_division=0
    )

    balanced = balanced_accuracy_score(
        y_true, y_pred
    )

    auc = roc_auc_score(y_true, y_prob)

    cm = confusion_matrix(
        y_true,
        y_pred,
        labels=[0, 1]
    )

    print("Accuracy:", round(accuracy, 4))
    print("Precision:", round(precision, 4))
    print("Recall:", round(recall, 4))
    print("F1 Score:", round(f1, 4))
    print("Balanced Accuracy:", round(balanced, 4))
    print("ROC AUC:", round(auc, 4))

    print("\nConfusion Matrix [Real, Fake]:")
    print(cm)

    print("\nClassification Report:")
    print(
        classification_report(
            y_true,
            y_pred,
            target_names=["Real", "Fake"],
            zero_division=0
        )
    )

    return {
        "model": name,
        "accuracy": accuracy,
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "balanced_accuracy": balanced,
        "roc_auc": auc
    }


# ==========================================
# EVALUATE EACH MODALITY
# ==========================================

results = []

visual_metrics = evaluate_model(
    "VISUAL MODEL - VIDEO MANIPULATION",
    y_visual,
    merged["predicted_label_visual"].to_numpy(),
    p_visual
)

results.append(visual_metrics)

audio_metrics = evaluate_model(
    "AUDIO MODEL - AUDIO MANIPULATION",
    y_audio,
    merged["predicted_label_audio"].to_numpy(),
    p_audio
)

results.append(audio_metrics)

# ==========================================
# EVALUATE MULTIMODAL RESULT
# ==========================================

fusion_metrics = evaluate_model(
    "MULTIMODAL FUSION - OVERALL MANIPULATION",
    y_overall,
    pred_fusion,
    p_fusion
)

results.append(fusion_metrics)

# ==========================================
# MODALITY COMBINATION ANALYSIS
# ==========================================

print("\n===== MODALITY COMBINATION ANALYSIS =====")

merged["visual_correct"] = (
    merged["predicted_label_visual"] == y_visual
)

merged["audio_correct"] = (
    merged["predicted_label_audio"] == y_audio
)

print(
    "Visual correct:",
    int(merged["visual_correct"].sum())
)

print(
    "Audio correct:",
    int(merged["audio_correct"].sum())
)

print(
    "Both modalities correct:",
    int(
        (
            merged["visual_correct"]
            & merged["audio_correct"]
        ).sum()
    )
)

print(
    "Only visual correct:",
    int(
        (
            merged["visual_correct"]
            & ~merged["audio_correct"]
        ).sum()
    )
)

print(
    "Only audio correct:",
    int(
        (
            ~merged["visual_correct"]
            & merged["audio_correct"]
        ).sum()
    )
)

print(
    "Both modalities incorrect:",
    int(
        (
            ~merged["visual_correct"]
            & ~merged["audio_correct"]
        ).sum()
    )
)

# ==========================================
# CATEGORY-WISE PERFORMANCE
# ==========================================

print("\n===== PERFORMANCE BY DATASET CATEGORY =====")

merged["overall_label"] = y_overall
merged["fusion_prediction"] = pred_fusion
merged["fusion_fake_probability"] = p_fusion

for category, group in merged.groupby("type"):

    category_accuracy = accuracy_score(
        group["overall_label"],
        group["fusion_prediction"]
    )

    print(
        category,
        "| Videos:", len(group),
        "| Accuracy:", round(category_accuracy, 4)
    )

# ==========================================
# SAVE PREDICTIONS
# ==========================================

merged["visual_prediction"] = np.where(
    merged["predicted_label_visual"] == 1,
    "Fake Video",
    "Real Video"
)

merged["audio_prediction"] = np.where(
    merged["predicted_label_audio"] == 1,
    "Fake Audio",
    "Real Audio"
)

merged["overall_prediction"] = np.where(
    merged["fusion_prediction"] == 1,
    "Manipulated Media",
    "Real Media"
)

merged["overall_actual"] = np.where(
    merged["overall_label"] == 1,
    "Manipulated Media",
    "Real Media"
)

merged.to_csv(
    OUTPUT_FILE,
    index=False
)

# ==========================================
# SAVE METRICS
# ==========================================

metrics_file = os.path.join(
    OUTPUT_DIR,
    "multimodal_validation_metrics.csv"
)

pd.DataFrame(results).to_csv(
    metrics_file,
    index=False
)

print("\n===== MULTIMODAL EVALUATION COMPLETE =====")
print("Total videos:", len(merged))
print("Prediction file:", OUTPUT_FILE)
print("Metrics file:", metrics_file)

