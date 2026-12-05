
import asyncio
import io
import os
import subprocess
import tempfile
import threading
import sys
import zipfile
import shutil
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
import librosa
import numpy as np
import torch
import torch.nn as nn

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from PIL import Image
from starlette.concurrency import run_in_threadpool
from torchvision import models, transforms


# ============================================================
# PATHS AND CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).resolve().parent

VISUAL_CHECKPOINT = (
    BASE_DIR / "model_output" / "best_resnet18.pth"
)

FACE_VISUAL_CHECKPOINT = (
    BASE_DIR / "model_output" / "best_resnet18_faces.pth"
)

FACE_DETECTOR_MODEL = (
    BASE_DIR / "models" / "face_detection_yunet_2023mar.onnx"
)

AUDIO_CHECKPOINT = (
    BASE_DIR / "model_output" / "best_audio_cnn.pth"
)

MAX_FILE_SIZE = 100 * 1024 * 1024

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
visual_image_model = None
audio_model = None
face_detector = None
syncnet_pipeline = None
syncnet_package_dir = None

SYNCNET_WHEEL = BASE_DIR / "syncnet_python-0.2.3-py3-none-any.whl"
SYNCNET_WEIGHTS = BASE_DIR / "syncnet_pretrained" / "syncnet_v2.model"
S3FD_WEIGHTS = BASE_DIR / "syncnet_pretrained" / "sfd_face.pth"

SYNCNET_VIDEO_EXTENSIONS = {
    ".mp4", ".avi", ".mov", ".mkv", ".webm", ".mpeg", ".mpg"
}

# Protect the GPU from simultaneous model inference.
inference_lock = threading.Lock()
syncnet_request_lock = asyncio.Lock()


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

    global visual_model, visual_image_model, audio_model, face_detector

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

    if not FACE_VISUAL_CHECKPOINT.is_file():

        raise FileNotFoundError(
            f"Image face-crop checkpoint not found: {FACE_VISUAL_CHECKPOINT}"
        )

    if not AUDIO_CHECKPOINT.exists():

        raise FileNotFoundError(
            f"Audio checkpoint not found: {AUDIO_CHECKPOINT}"
        )

    if not FACE_DETECTOR_MODEL.is_file():

        raise FileNotFoundError(
            f"YuNet face detector not found: {FACE_DETECTOR_MODEL}"
        )

    face_detector = cv2.FaceDetectorYN.create(
        str(FACE_DETECTOR_MODEL),
        "",
        (320, 320),
        0.8,
        0.3,
        5000,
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

    # Still images use the checkpoint trained on YuNet face crops.
    face_visual_checkpoint = torch.load(
        FACE_VISUAL_CHECKPOINT,
        map_location=DEVICE,
        weights_only=False
    )

    if face_visual_checkpoint.get("input_type") != "YuNet face crops":
        raise ValueError(
            "Image checkpoint must be trained on YuNet face crops."
        )

    visual_image_model = create_visual_model()
    visual_image_model.load_state_dict(
        face_visual_checkpoint["model_state_dict"]
    )
    visual_image_model.to(DEVICE)
    visual_image_model.eval()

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




def load_syncnet_model():
    """Load pretrained SyncNet separately from the required DeepGuard models."""
    global syncnet_pipeline, syncnet_package_dir

    if not SYNCNET_WHEEL.is_file():
        raise FileNotFoundError(f"SyncNet wheel not found: {SYNCNET_WHEEL}")

    if not SYNCNET_WEIGHTS.is_file():
        raise FileNotFoundError(f"SyncNet weights not found: {SYNCNET_WEIGHTS}")

    if not S3FD_WEIGHTS.is_file():
        raise FileNotFoundError(f"S3FD weights not found: {S3FD_WEIGHTS}")

    package_dir = tempfile.mkdtemp(prefix="deepguard_syncnet_")

    try:
        with zipfile.ZipFile(SYNCNET_WHEEL, "r") as archive:
            archive.extractall(package_dir)

        sys.path.insert(0, package_dir)
        syncnet_package_dir = package_dir

        from syncnet_python.syncnet_pipeline import SyncNetPipeline

        config = {
            "s3fd_weights": str(S3FD_WEIGHTS),
            "syncnet_weights": str(SYNCNET_WEIGHTS),
            "frame_rate": 25,
            "audio_sample_rate": 16000,
            "vshift": 15,
            "min_track": 50,
        }

        syncnet_pipeline = SyncNetPipeline(
            cfg=config,
            device=str(DEVICE),
        )

        print("SyncNet pretrained model loaded successfully.")

    except Exception:
        syncnet_pipeline = None
        if package_dir in sys.path:
            sys.path.remove(package_dir)
        shutil.rmtree(package_dir, ignore_errors=True)
        syncnet_package_dir = None
        raise


def cleanup_syncnet_package():
    """Remove the extracted wheel after the API shuts down."""
    global syncnet_package_dir

    if syncnet_package_dir:
        if syncnet_package_dir in sys.path:
            sys.path.remove(syncnet_package_dir)

        shutil.rmtree(syncnet_package_dir, ignore_errors=True)
        syncnet_package_dir = None


@asynccontextmanager
async def lifespan(app: FastAPI):

    load_models()

    try:
        load_syncnet_model()
    except Exception as exc:
        print(f"WARNING: Optional SyncNet unavailable: {exc}")
        syncnet_pipeline = None

    try:
        yield
    finally:
        cleanup_syncnet_package()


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
        and visual_image_model is not None
        and audio_model is not None
        and face_detector is not None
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
        "image_visual_model": (
            "ResNet18 (YuNet face crops)"
            if visual_image_model is not None
            else "not_loaded"
        ),
        "face_detector": (
            "YuNet"
            if face_detector is not None
            else "not_loaded"
        ),

        "audio_model": (
            "AudioCNN"
            if audio_model is not None
            else "not_loaded"
        ),

        "syncnet_model": (
            "SyncNet (advisory only)"
            if syncnet_pipeline is not None
            else "not_loaded"
        ),
        "syncnet_device": str(DEVICE) if syncnet_pipeline is not None else None,
    }




# ============================================================
# SYNCNET AUDIO-VIDEO CORRESPONDENCE (ADVISORY ONLY)
# ============================================================

@app.post("/predict/avsync")
async def predict_avsync(
    file: UploadFile = File(...),
    modality: str = Form("av_sync"),
    media_type: str = Form(...),
    request_id: str = Form(""),
    sha256: str = Form(""),
    expected_model: str = Form("SyncNet"),
):
    if syncnet_pipeline is None:
        raise HTTPException(
            status_code=503,
            detail="Optional SyncNet model is not ready."
        )

    if media_type.lower() != "video":
        raise HTTPException(
            status_code=400,
            detail="SyncNet requires a video upload."
        )

    suffix = Path(file.filename or "").suffix.lower()

    if suffix not in SYNCNET_VIDEO_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported video extension for SyncNet."
        )

    content = await read_upload(file)

    with tempfile.TemporaryDirectory(prefix="deepguard_avsync_") as temp_dir:
        video_path = Path(temp_dir) / ("input" + suffix)
        cache_path = Path(temp_dir) / "syncnet_cache"

        video_path.write_bytes(content)

        try:
            def run_syncnet_inference():
                with inference_lock:
                    with torch.inference_mode():
                        return syncnet_pipeline.inference(
                            str(video_path),
                            cache_dir=str(cache_path),
                        )

            async with syncnet_request_lock:
                (
                    offsets,
                    confidences,
                    distances,
                    max_confidence,
                    min_distance,
                    face_data,
                    has_face,
                ) = await run_in_threadpool(run_syncnet_inference)

            offsets = [int(value) for value in offsets]
            confidences = [float(value) for value in confidences]
            distances = [float(value) for value in distances]

            if not offsets:
                return {
                    "status": "no_track",
                    "provider": "local_syncnet",
                    "model_version": "SyncNet pretrained v2",
                    "sync_offset_ms": None,
                    "sync_offset_frames": None,
                    "confidence": None,
                    "distance": None,
                    "has_face": bool(has_face),
                    "track_count": 0,
                    "advisory_only": True,
                    "interpretation": (
                        "No sustained face track was available for lip-sync analysis. "
                        "Use a clear, front-facing speaking video with the face visible "
                        "for at least 2 seconds."
                    ),
                }

            median_offset = float(np.median(offsets))
            offset_ms = median_offset * (1000.0 / 25.0)

            if median_offset < 0:
                interpretation = "Audio delayed relative to video."
            elif median_offset > 0:
                interpretation = "Audio advanced relative to video."
            else:
                interpretation = "Estimated offset is near zero."

            return {
                "status": "available",
                "provider": "local_syncnet",
                "model_version": "SyncNet pretrained v2",
                "sync_offset_ms": round(offset_ms, 2),
                "sync_offset_frames": round(median_offset, 2),
                "confidence": round(float(max_confidence), 4),
                "distance": round(float(min_distance), 4),
                "has_face": bool(has_face),
                "track_count": len(offsets),
                "advisory_only": True,
                "interpretation": interpretation,
            }

        except HTTPException:
            raise
        except Exception as exc:
            print(f"SyncNet inference error: {exc}")
            raise HTTPException(
                status_code=500,
                detail="SyncNet could not process this video."
            )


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
            detail="File exceeds the 100 MB limit."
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


def predict_visual_face_crop(image: Image.Image):
    if visual_image_model is None:
        raise HTTPException(
            status_code=503,
            detail="Image face-crop model is not ready."
        )

    image = image.convert("RGB")
    tensor = visual_transform(image)
    tensor = tensor.unsqueeze(0).to(DEVICE)

    with inference_lock:
        with torch.inference_mode():
            output = visual_image_model(tensor)
            probabilities = torch.softmax(output, dim=1)

    return probabilities[0][1].item()


def extract_largest_face_crop(image: Image.Image):
    if face_detector is None:
        raise HTTPException(
            status_code=503,
            detail="YuNet face detector is not ready."
        )

    image_array = np.asarray(image.convert("RGB"))
    frame = cv2.cvtColor(image_array, cv2.COLOR_RGB2BGR)
    height, width = frame.shape[:2]

    with inference_lock:
        face_detector.setInputSize((width, height))
        _, faces = face_detector.detect(frame)

    if faces is None or len(faces) == 0:
        raise HTTPException(
            status_code=422,
            detail=(
                "No face was detected. The image model was trained on face crops "
                "and requires a clearly visible face."
            )
        )

    face = max(faces, key=lambda detected: detected[2] * detected[3])
    x, y, face_width, face_height = face[:4]

    center_x = x + face_width / 2
    center_y = y + face_height / 2
    side = max(int(max(face_width, face_height) * 1.5), 32)
    x1 = int(center_x - side / 2)
    y1 = int(center_y - side / 2)
    x2 = x1 + side
    y2 = y1 + side

    crop = np.zeros((side, side, 3), dtype=np.uint8)
    src_x1 = max(0, x1)
    src_y1 = max(0, y1)
    src_x2 = min(width, x2)
    src_y2 = min(height, y2)
    dst_x1 = src_x1 - x1
    dst_y1 = src_y1 - y1
    dst_x2 = dst_x1 + src_x2 - src_x1
    dst_y2 = dst_y1 + src_y2 - src_y1

    crop[dst_y1:dst_y2, dst_x1:dst_x2] = frame[
        src_y1:src_y2, src_x1:src_x2
    ]

    face_confidence = float(face[14]) if len(face) > 14 else 100.0
    face_detection = {
        "id": "face-1",
        "label": "Primary face",
        "confidence": round(face_confidence * 100, 4),
        "box": [
            round(float(x), 2),
            round(float(y), 2),
            round(float(face_width), 2),
            round(float(face_height), 2),
        ],
    }

    crop_rgb = cv2.cvtColor(crop, cv2.COLOR_BGR2RGB)
    return Image.fromarray(crop_rgb), face_detection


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

    face_crop, face_detection = extract_largest_face_crop(image)
    fake_probability = predict_visual_face_crop(face_crop)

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

        "faces_detected": [face_detection],

        "frame_predictions": [

            {

                "frame": 1,

                "timestamp": 0,

                "fake_score": round(fake_score, 4),

                "real_score": round(real_score, 4)
            }
        ],

        "suspicious_timestamps": [],

        "model_version": "resnet18-yunet-face-v1",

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

        return await run_in_threadpool(predict_visual_image, content)

    if media_type == "video":

        return await run_in_threadpool(
            predict_visual_video,
            content,
            suffix,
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

def process_audio_content(content: bytes, suffix: str, media_type: str):
    with tempfile.TemporaryDirectory() as temp_dir:
        input_path = os.path.join(temp_dir, "input" + suffix)
        with open(input_path, "wb") as file:
            file.write(content)

        if media_type == "video":
            audio_path = os.path.join(temp_dir, "extracted_audio.wav")
            extract_audio_from_video(input_path, audio_path)
        else:
            audio_path = input_path

        return predict_audio_file(audio_path)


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

    if media_type == "image":
        raise HTTPException(
            status_code=400,
            detail="Audio endpoint does not support images."
        )

    if media_type not in ("audio", "video"):
        raise HTTPException(
            status_code=400,
            detail="Audio endpoint supports audio and video files."
        )

    return await run_in_threadpool(
        process_audio_content,
        content,
        suffix,
        media_type,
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
