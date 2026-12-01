
import io
import os
import subprocess
import tempfile
import threading
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
import librosa
import numpy as np
import torch
import torch.nn as nn

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from PIL import Image
from torchvision import models, transforms


# ============================================================
# PATHS AND CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).resolve().parent

VISUAL_CHECKPOINT = (
    BASE_DIR / "model_output" / "best_resnet18.pth"
)

AUDIO_CHECKPOINT = (
    BASE_DIR / "model_output" / "best_audio_cnn.pth"
)

MAX_FILE_SIZE = 50 * 1024 * 1024

SAMPLE_RATE = 16000
AUDIO_DURATION = 8
TARGET_AUDIO_LENGTH = SAMPLE_RATE * AUDIO_DURATION

N_MELS = 128
N_FFT = 1024
HOP_LENGTH = 512

DEVICE = torch.device(
    "cuda" if torch.cuda.is_available() else "cpu"
)

visual_model = None
audio_model = None

# Protect the GPU from simultaneous model inference.
inference_lock = threading.Lock()


# ============================================================
# VISUAL MODEL: RESNET18
# ============================================================

def create_visual_model():

    model = models.resnet18(weights=None)

    model.fc = nn.Linear(
        model.fc.in_features,
        2
    )

    return model


# ============================================================
# AUDIO MODEL: CNN
# ============================================================

class ConvBlock(nn.Module):

    def __init__(self, in_channels, out_channels):

        super().__init__()

        self.block = nn.Sequential(

            nn.Conv2d(
                in_channels,
                out_channels,
                kernel_size=3,
                padding=1,
                bias=False
            ),

            nn.BatchNorm2d(out_channels),

            nn.ReLU(inplace=True),

            nn.MaxPool2d(2)
        )

    def forward(self, x):

        return self.block(x)


class AudioCNN(nn.Module):

    def __init__(self):

        super().__init__()

        self.features = nn.Sequential(

            ConvBlock(1, 16),

            ConvBlock(16, 32),

            ConvBlock(32, 64),

            ConvBlock(64, 128)
        )

        self.pool = nn.AdaptiveAvgPool2d((1, 1))

        self.classifier = nn.Sequential(

            nn.Flatten(),

            nn.Dropout(0.35),

            nn.Linear(128, 2)
        )

    def forward(self, x):

        x = self.features(x)

        x = self.pool(x)

        x = self.classifier(x)

        return x


# ============================================================
# LOAD TRAINED CHECKPOINTS
# ============================================================

def load_models():

    global visual_model, audio_model

    print("===== LOADING DEEPGUARD MODELS =====")

    print("Device:", DEVICE)

    if DEVICE.type == "cuda":

        print(
            "GPU:",
            torch.cuda.get_device_name(0)
        )

    if not VISUAL_CHECKPOINT.exists():

        raise FileNotFoundError(
            f"Visual checkpoint not found: {VISUAL_CHECKPOINT}"
        )

    if not AUDIO_CHECKPOINT.exists():

        raise FileNotFoundError(
            f"Audio checkpoint not found: {AUDIO_CHECKPOINT}"
        )

    # Load visual model.

    visual_checkpoint = torch.load(
        VISUAL_CHECKPOINT,
        map_location=DEVICE,
        weights_only=False
    )

    visual_model = create_visual_model()

    visual_model.load_state_dict(
        visual_checkpoint["model_state_dict"]
    )

    visual_model.to(DEVICE)

    visual_model.eval()

    # Load audio model.

    audio_checkpoint = torch.load(
        AUDIO_CHECKPOINT,
        map_location=DEVICE,
        weights_only=False
    )

    audio_model = AudioCNN()

    audio_model.load_state_dict(
        audio_checkpoint["model_state_dict"]
    )

    audio_model.to(DEVICE)

    audio_model.eval()

    print("Visual model loaded successfully.")

    print("Audio model loaded successfully.")

    print("===== MODEL LOADING COMPLETE =====")


@asynccontextmanager
async def lifespan(app: FastAPI):

    load_models()

    yield


app = FastAPI(
    title="DeepGuard AI Inference API",
    version="1.0.0",
    lifespan=lifespan
)


# ============================================================
# HEALTH CHECK
# ============================================================

@app.get("/health")
def health():

    ready = (
        visual_model is not None
        and audio_model is not None
    )

    return {

        "status": "ok" if ready else "unavailable",

        "ready": ready,

        "service": "DeepGuard AI Inference API",

        "device": str(DEVICE),

        "visual_model": (
            "ResNet18"
            if visual_model is not None
            else "not_loaded"
        ),

        "audio_model": (
            "AudioCNN"
            if audio_model is not None
            else "not_loaded"
        )
    }


# ============================================================
# FILE VALIDATION AND TEMPORARY STORAGE
# ============================================================

async def read_upload(file: UploadFile):

    content = await file.read(MAX_FILE_SIZE + 1)

    if not content:

        raise HTTPException(
            status_code=400,
            detail="Uploaded file is empty."
        )

    if len(content) > MAX_FILE_SIZE:

        raise HTTPException(
            status_code=413,
            detail="File exceeds the 50 MB limit."
        )

    return content


def safe_suffix(filename: str):

    suffix = Path(filename or "").suffix.lower()

    allowed = {

        ".mp4", ".avi", ".mov", ".mkv",
        ".webm", ".mpeg", ".mpg",

        ".wav", ".mp3", ".m4a",
        ".aac", ".flac", ".ogg",

        ".jpg", ".jpeg", ".png",
        ".webp", ".bmp"
    }

    if suffix not in allowed:

        return ".bin"

    return suffix


# ============================================================
# VISUAL PREPROCESSING
# ============================================================

visual_transform = transforms.Compose([

    transforms.Resize((224, 224)),

    transforms.ToTensor(),

    transforms.Normalize(

        mean=[0.485, 0.456, 0.406],

        std=[0.229, 0.224, 0.225]
    )
])


def predict_visual_frame(image: Image.Image):

    image = image.convert("RGB")

    tensor = visual_transform(image)

    tensor = tensor.unsqueeze(0).to(DEVICE)

    with inference_lock:

        with torch.inference_mode():

            output = visual_model(tensor)

            probabilities = torch.softmax(
                output,
                dim=1
            )

    fake_probability = probabilities[0][1].item()

    return fake_probability


def predict_visual_image(content: bytes):

    try:

        image = Image.open(
            io.BytesIO(content)
        ).convert("RGB")

    except Exception:

        raise HTTPException(
            status_code=400,
            detail="Invalid or unsupported image file."
        )

    fake_probability = predict_visual_frame(image)

    fake_score = fake_probability * 100

    real_score = (1 - fake_probability) * 100

    confidence = max(
        fake_score,
        real_score
    )

    return {

        "visual_score": round(fake_score, 4),

        "confidence": round(confidence, 4),

        "score_scale": "percent",

        "faces_detected": [],

        "frame_predictions": [

            {

                "frame": 1,

                "timestamp": 0,

                "fake_score": round(fake_score, 4),

                "real_score": round(real_score, 4)
            }
        ],

        "suspicious_timestamps": [],

        "model_version": "resnet18-deepguard-v1",

        "provider": "DeepGuard AI"
    }


# ============================================================
# VIDEO FRAME EXTRACTION
# ============================================================

def extract_video_frames(video_path: str):

    cap = cv2.VideoCapture(video_path)

    if not cap.isOpened():

        raise HTTPException(
            status_code=400,
            detail="Unable to open video file."
        )

    total_frames = int(
        cap.get(cv2.CAP_PROP_FRAME_COUNT)
    )

    fps = cap.get(cv2.CAP_PROP_FPS)

    if total_frames <= 0:

        cap.release()

        raise HTTPException(
            status_code=400,
            detail="Video contains no readable frames."
        )

    if not np.isfinite(fps) or fps <= 0:

        fps = 0

    positions = [

        int(total_frames * 0.25),

        int(total_frames * 0.50),

        int(total_frames * 0.75)
    ]

    results = []

    try:

        for frame_number in positions:

            cap.set(
                cv2.CAP_PROP_POS_FRAMES,
                frame_number
            )

            success, frame = cap.read()

            if not success:

                continue

            resized = cv2.resize(
                frame,
                (224, 224)
            )

            # Training frames were saved as JPEG quality 90.
            # Reproduce that conversion before PIL preprocessing.

            success, encoded = cv2.imencode(
                ".jpg",
                resized,
                [cv2.IMWRITE_JPEG_QUALITY, 90]
            )

            if not success:

                continue

            image = Image.open(
                io.BytesIO(encoded.tobytes())
            ).convert("RGB")

            fake_probability = predict_visual_frame(
                image
            )

            timestamp = (
                frame_number / fps
                if fps > 0
                else 0
            )

            results.append({

                "frame": frame_number,

                "timestamp": round(timestamp, 4),

                "fake_probability": fake_probability
            })

    finally:

        cap.release()

    if not results:

        raise HTTPException(
            status_code=400,
            detail="Could not extract usable video frames."
        )

    return results


def predict_visual_video(content: bytes, suffix: str):

    with tempfile.TemporaryDirectory() as temp_dir:

        video_path = os.path.join(
            temp_dir,
            "input" + suffix
        )

        with open(video_path, "wb") as f:

            f.write(content)

        predictions = extract_video_frames(
            video_path
        )

    fake_probabilities = [

        item["fake_probability"]

        for item in predictions
    ]

    # Same video-level averaging approach as training.

    fake_probability = float(
        np.mean(fake_probabilities)
    )

    fake_score = fake_probability * 100

    real_score = (1 - fake_probability) * 100

    confidence = max(
        fake_score,
        real_score
    )

    frame_predictions = []

    for item in predictions:

        frame_fake = (
            item["fake_probability"] * 100
        )

        frame_real = (
            (1 - item["fake_probability"]) * 100
        )

        frame_predictions.append({

            "frame": item["frame"],

            "timestamp": item["timestamp"],

            "fake_score": round(frame_fake, 4),

            "real_score": round(frame_real, 4)
        })

    return {

        "visual_score": round(fake_score, 4),

        "confidence": round(confidence, 4),

        "score_scale": "percent",

        "faces_detected": [],

        "frame_predictions": frame_predictions,

        "suspicious_timestamps": [],

        "model_version": "resnet18-deepguard-v1",

        "provider": "DeepGuard AI"
    }


# ============================================================
# VISUAL INFERENCE ENDPOINT
# ============================================================

@app.post("/predict/visual")
async def predict_visual(

    file: UploadFile = File(...),

    modality: str = Form("visual"),

    media_type: str = Form(...),

    request_id: str = Form(""),

    sha256: str = Form(""),

    expected_model: str = Form("ResNet18")
):

    if visual_model is None:

        raise HTTPException(
            status_code=503,
            detail="Visual model is not ready."
        )

    content = await read_upload(file)

    suffix = safe_suffix(file.filename)

    media_type = media_type.lower()

    if media_type == "image":

        return predict_visual_image(content)

    if media_type == "video":

        return predict_visual_video(
            content,
            suffix
        )

    raise HTTPException(
        status_code=400,
        detail="Visual endpoint supports image and video files."
    )


# ============================================================
# AUDIO PREPROCESSING
# ============================================================

def preprocess_audio(audio_path: str):

    audio, sr = librosa.load(

        audio_path,

        sr=SAMPLE_RATE,

        mono=True
    )

    if len(audio) == 0:

        raise ValueError("Empty audio.")

    # Exact center crop used during training.

    if len(audio) > TARGET_AUDIO_LENGTH:

        start = (
            len(audio) - TARGET_AUDIO_LENGTH
        ) // 2

        audio = audio[
            start:start + TARGET_AUDIO_LENGTH
        ]

    # Exact center padding used during training.

    elif len(audio) < TARGET_AUDIO_LENGTH:

        missing = (
            TARGET_AUDIO_LENGTH - len(audio)
        )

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
            f"Unexpected Mel shape: {log_mel.shape}"
        )

    if not np.isfinite(log_mel).all():

        raise ValueError(
            "Audio features contain invalid values."
        )

    # Match training feature storage and conversion.

    log_mel = log_mel.astype(
        np.float16
    ).astype(
        np.float32
    )

    # Match the normalization used during training.

    normalized = (
        log_mel + 80.0
    ) / 80.0

    normalized = np.clip(
        normalized,
        0.0,
        1.0
    )

    tensor = torch.from_numpy(
        normalized
    )

    # Expected input: [1, 128, 251]

    tensor = tensor.unsqueeze(0)

    # Add batch dimension: [1, 1, 128, 251]

    tensor = tensor.unsqueeze(0)

    return tensor.to(DEVICE)


# ============================================================
# VIDEO AUDIO EXTRACTION
# ============================================================

def extract_audio_from_video(
    video_path: str,
    audio_path: str
):

    command = [

        "ffmpeg",

        "-y",

        "-i", video_path,

        "-vn",

        "-ac", "1",

        "-ar", str(SAMPLE_RATE),

        "-c:a", "pcm_s16le",

        audio_path
    ]

    try:

        result = subprocess.run(

            command,

            capture_output=True,

            text=True,

            timeout=120
        )

    except FileNotFoundError:

        raise HTTPException(
            status_code=500,
            detail="FFmpeg is not available on the inference server."
        )

    except subprocess.TimeoutExpired:

        raise HTTPException(
            status_code=408,
            detail="Video audio extraction timed out."
        )

    if result.returncode != 0:

        raise HTTPException(
            status_code=400,
            detail="Could not extract audio from the video."
        )

    if not os.path.exists(audio_path):

        raise HTTPException(
            status_code=400,
            detail="Extracted audio file was not created."
        )

    if os.path.getsize(audio_path) == 0:

        raise HTTPException(
            status_code=400,
            detail="Video does not contain a usable audio stream."
        )


# ============================================================
# AUDIO PREDICTION
# ============================================================

def predict_audio_file(audio_path: str):

    try:

        tensor = preprocess_audio(
            audio_path
        )

    except HTTPException:

        raise

    except Exception:

        raise HTTPException(
            status_code=400,
            detail="Unable to process the audio file."
        )

    with inference_lock:

        with torch.inference_mode():

            output = audio_model(tensor)

            probabilities = torch.softmax(
                output,
                dim=1
            )

    fake_probability = probabilities[0][1].item()

    fake_score = fake_probability * 100

    real_score = (1 - fake_probability) * 100

    confidence = max(
        fake_score,
        real_score
    )

    return {

        "audio_score": round(fake_score, 4),

        "confidence": round(confidence, 4),

        "score_scale": "percent",

        "sample_rate_hz": SAMPLE_RATE,

        "model_version": "audio-cnn-deepguard-v1",

        "provider": "DeepGuard AI"
    }


# ============================================================
# AUDIO INFERENCE ENDPOINT
# ============================================================

@app.post("/predict/audio")
async def predict_audio(

    file: UploadFile = File(...),

    modality: str = Form("audio"),

    media_type: str = Form(...),

    request_id: str = Form(""),

    sha256: str = Form(""),

    expected_features: str = Form("log_mel_spectrogram_128")
):

    if audio_model is None:

        raise HTTPException(
            status_code=503,
            detail="Audio model is not ready."
        )

    content = await read_upload(file)

    suffix = safe_suffix(file.filename)

    media_type = media_type.lower()

    with tempfile.TemporaryDirectory() as temp_dir:

        input_path = os.path.join(
            temp_dir,
            "input" + suffix
        )

        with open(input_path, "wb") as f:

            f.write(content)

        if media_type == "video":

            audio_path = os.path.join(
                temp_dir,
                "extracted_audio.wav"
            )

            extract_audio_from_video(
                input_path,
                audio_path
            )

        elif media_type in ("audio", "image"):

            if media_type == "image":

                raise HTTPException(
                    status_code=400,
                    detail="Audio endpoint does not support images."
                )

            audio_path = input_path

        else:

            raise HTTPException(
                status_code=400,
                detail="Audio endpoint supports audio and video files."
            )

        return predict_audio_file(
            audio_path
        )


# ============================================================
# RUN DIRECTLY
# ============================================================

if __name__ == "__main__":

    import uvicorn

    uvicorn.run(

        "inference_api:app",

        host="127.0.0.1",

        port=8001,

        reload=False
    )
