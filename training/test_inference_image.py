import io
import unittest
from unittest.mock import patch

import numpy as np
from fastapi import HTTPException
from PIL import Image

from training import inference_api


class FakeFaceDetector:
    def __init__(self, faces):
        self.faces = faces
        self.input_size = None

    def setInputSize(self, size):
        self.input_size = size

    def detect(self, frame):
        return 1, self.faces


class ImageInferenceTests(unittest.TestCase):
    def setUp(self):
        pixels = np.full((100, 100, 3), 127, dtype=np.uint8)
        image = Image.fromarray(pixels)
        self.image_bytes = io.BytesIO()
        image.save(self.image_bytes, format="PNG")
        self.image_bytes = self.image_bytes.getvalue()

    def test_image_inference_uses_detected_face_crop(self):
        detected_face = np.zeros(15, dtype=np.float32)
        detected_face[:4] = [30, 20, 40, 50]
        detected_face[14] = 0.95
        detector = FakeFaceDetector(np.array([detected_face]))

        with (
            patch.object(inference_api, "face_detector", detector),
            patch.object(inference_api, "visual_image_model", object()),
            patch.object(inference_api, "predict_visual_face_crop", return_value=0.2) as predict,
        ):
            result = inference_api.predict_visual_image(self.image_bytes)

        face_crop = predict.call_args.args[0]
        self.assertEqual(face_crop.size, (75, 75))
        self.assertEqual(inference_api.visual_transform(face_crop).shape[-2:], (224, 224))
        self.assertEqual(result["visual_score"], 20.0)
        self.assertEqual(len(result["faces_detected"]), 1)
        self.assertEqual(result["faces_detected"][0]["box"], [30.0, 20.0, 40.0, 50.0])
        self.assertEqual(detector.input_size, (100, 100))

    def test_image_without_a_face_is_not_given_a_fake_verdict(self):
        with (
            patch.object(inference_api, "face_detector", FakeFaceDetector(None)),
            patch.object(inference_api, "predict_visual_face_crop") as predict,
        ):
            with self.assertRaises(HTTPException) as raised:
                inference_api.predict_visual_image(self.image_bytes)

        self.assertEqual(raised.exception.status_code, 422)
        self.assertIn("No face was detected", raised.exception.detail)
        predict.assert_not_called()


if __name__ == "__main__":
    unittest.main()
