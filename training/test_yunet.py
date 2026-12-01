
import os
import cv2
import pandas as pd

# Project paths
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

MANIFEST = os.path.join(ROOT, "training", "metadata_identity_split.csv")
MODEL = os.path.join(
    ROOT, "training", "models",
    "face_detection_yunet_2023mar.onnx"
)

OUTPUT = os.path.join(
    ROOT, "training", "model_output", "yunet_test"
)

os.makedirs(OUTPUT, exist_ok=True)

print("===== LOADING TEST VIDEO =====")

df = pd.read_csv(MANIFEST)
test_df = df[df["split"] == "test"]

if len(test_df) == 0:
    raise RuntimeError("No test videos found in manifest.")

video_path = test_df.iloc[0]["video_path"]

print("Selected video:", video_path)

if not os.path.exists(video_path):
    raise FileNotFoundError(video_path)

print("\n===== LOADING YUNET =====")

detector = cv2.FaceDetectorYN.create(
    MODEL,
    "",
    (320, 320),
    0.8,
    0.3,
    5000
)

print("YuNet loaded successfully.")

print("\n===== READING VIDEO FRAME =====")

cap = cv2.VideoCapture(video_path)

if not cap.isOpened():
    raise RuntimeError("Could not open test video.")

fps = cap.get(cv2.CAP_PROP_FPS)

if fps <= 0:
    fps = 25

cap.set(cv2.CAP_PROP_POS_MSEC, 1000)

success, frame = cap.read()

if not success:
    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
    success, frame = cap.read()

cap.release()

if not success:
    raise RuntimeError("Could not read video frame.")

height, width = frame.shape[:2]

print("Frame dimensions:", width, "x", height)

detector.setInputSize((width, height))

print("\n===== DETECTING FACES =====")

_, faces = detector.detect(frame)

annotated = frame.copy()

cv2.imwrite(
    os.path.join(OUTPUT, "original_frame.jpg"),
    frame
)

if faces is None or len(faces) == 0:
    print("No faces detected.")
    print("Try another video or lower the detection threshold.")
else:
    print("Faces detected:", len(faces))

    # Select the largest detected face
    largest_face = max(
        faces,
        key=lambda face: face[2] * face[3]
    )

    x, y, w, h = largest_face[:4].astype(int)

    print("Largest face bounding box:", x, y, w, h)

    # Draw bounding boxes
    for face in faces:
        fx, fy, fw, fh = face[:4].astype(int)

        cv2.rectangle(
            annotated,
            (fx, fy),
            (fx + fw, fy + fh),
            (0, 255, 0),
            2
        )

    # Add 20% margin around largest face
    margin_x = int(w * 0.20)
    margin_y = int(h * 0.20)

    x1 = max(0, x - margin_x)
    y1 = max(0, y - margin_y)
    x2 = min(width, x + w + margin_x)
    y2 = min(height, y + h + margin_y)

    face_crop = frame[y1:y2, x1:x2]

    if face_crop.size == 0:
        raise RuntimeError("Face crop is empty.")

    face_224 = cv2.resize(
        face_crop,
        (224, 224),
        interpolation=cv2.INTER_AREA
    )

    cv2.imwrite(
        os.path.join(OUTPUT, "detected_faces.jpg"),
        annotated
    )

    cv2.imwrite(
        os.path.join(OUTPUT, "largest_face_crop.jpg"),
        face_crop
    )

    cv2.imwrite(
        os.path.join(OUTPUT, "largest_face_224.jpg"),
        face_224
    )

    print("Face crop saved successfully.")

print("\n===== COMPLETE =====")
print("Output folder:", OUTPUT)
