# DeepGuard AI



DeepGuard AI is a multimodal media-analysis application designed to analyze video and audio files using deep learning models.



## Technology Stack



- **Frontend:** React + Vite

- **Backend:** Node.js + Express (`server.new.ts`)

- **Inference API:** Python FastAPI + Uvicorn

- **Visual Model:** ResNet18

- **Audio Model:** AudioCNN

- **Authentication:** Firebase Authentication

- **Database:** Cloud Firestore



**Important:** Local pretrained SyncNet is enabled for advisory audio-video alignment estimates. It is not a deepfake classifier and is not included in the fake/real verdict. Visual and audio predictions are model outputs, not proof that media is authentic or manipulated. Validate predictions using known-real and known-fake test media.



## 1. Requirements



- Windows 10/11

- Node.js and npm

- Python

- Firebase project configuration

- NVIDIA GPU/CUDA (optional)



## 2. First-Time Setup



Open PowerShell in the project directory:



```powershell

cd D:\TY\Deepgaurd_Ai_Project

```

Create the local environment file from the provided defaults if it does not exist. The defaults connect visual, audio, and AV-sync inference to the local Python API:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Install Node dependencies:



```powershell

npm.cmd ci

```



Create the Python virtual environment if needed, then install its dependencies:

```powershell

if (!(Test-Path .\.venv\Scripts\python.exe)) { python -m venv .venv }
.\.venv\Scripts\python.exe -m pip install -r .\training\requirements.txt

```



## 3. Run DeepGuard AI



The application requires **two PowerShell terminals**. Keep both open while using the application.



### Terminal 1 - Python Inference API



```powershell

cd D:\TY\Deepgaurd_Ai_Project

.\.venv\Scripts\python.exe -m uvicorn training.inference_api:app --host 127.0.0.1 --port 8001

```



Wait for the API to start and the models to load. The startup log should include `SyncNet pretrained model loaded successfully.` SyncNet uses local pretrained weights and requires FFmpeg to be installed and available on `PATH`.



### Terminal 2 - Node.js + React Application



```powershell

cd D:\TY\Deepgaurd_Ai_Project

npm.cmd run dev

```



This starts the Node.js Express server with Vite middleware.



### Open in Browser



Visit:



http://localhost:3000



**Note:** A separate Vite server on port 5173 is not required.



## 4. Normal Usage



1. Open DeepGuard AI in your browser.

2. Sign in using the configured Firebase Authentication provider.

3. Open Media Analysis.

4. Upload a supported video, audio, or face image.

5. Choose whether to include Gemini contextual inspection, if configured.

6. Click Run Verification Pipeline.

7. Review the available analysis results.

8. Open History to review saved records.

9. Generate a PDF report if required.

10. Add Analyst Notes when needed.



Gemini contextual inspection is qualitative assistance for human review. It is not a validated deepfake detector and must not be interpreted as a deepfake probability.



## 5. Useful Checks



### Check Python API health



```powershell

Invoke-RestMethod http://127.0.0.1:8001/health

```



The API should report its status and model readiness.



### Check application response



```powershell

Invoke-WebRequest http://localhost:3000 -UseBasicParsing |

Select-Object StatusCode, StatusDescription

```



Expected HTTP status: 200.



### Check running ports



```powershell

Get-NetTCPConnection -State Listen |

Where-Object { $_.LocalPort -in 3000,8001 } |

Select-Object LocalAddress, LocalPort, OwningProcess

```



## 6. Stop the Application



In both PowerShell terminal windows, press:



```text

Ctrl + C

```



This stops the corresponding server.



## 7. Troubleshooting



### Application does not open



- Confirm the Node.js application is running.

- Check that port 3000 is listening.

- Open `http://localhost:3000` again.



### Media analysis fails



- Confirm the Python inference API is running on port 8001.

- Check the Python terminal for model-loading or inference errors.

- Check the Node terminal for backend errors.

- Verify that the uploaded media format is supported.



### API returns 401 AUTH_REQUIRED



Sign in through the application and retry. Protected analysis routes require Firebase authentication. Do not disable authentication to bypass this response.



### Firebase permission errors



Check the signed-in user's access and review the Firestore Security Rules for the affected collection and document. Do not use broad public read/write rules as a workaround.



### Python model loading errors



- Confirm the virtual environment and required packages are installed.

- Confirm model checkpoint files are present.

- Run the API from the project root.

- Review the full Python traceback.



## 8. Current Model Coverage and Limitations



- **Visual Analysis:** ResNet18 integrated.
- **Still Images:** Uses `training/model_output/best_resnet18_faces.pth` with YuNet face crops. Keep this checkpoint and `training/models/face_detection_yunet_2023mar.onnx` available. Images without a clearly detected face are rejected rather than assigned a fabricated verdict.
- **Video Frames:** Uses `training/model_output/best_resnet18.pth` on sampled 224x224 frames.
- **Audio Analysis:** AudioCNN integrated.

- **AV-sync Analysis:** Local pretrained SyncNet is enabled for advisory lip/audio correspondence and offset estimates. It requires a video with audio and a visible speaking face held in a continuous track; short clips, profile faces, occlusion, or small faces can produce `no_track`.

- **Gemini Inspection:** Optional qualitative assistance, not a validated deepfake detector.



Confidence values are model predictions and require validation and calibration. Test using known-real and known-fake media before drawing conclusions about accuracy. SyncNet is a separate pretrained alignment model, not the project's trained fake/real detector. Its offset and confidence are advisory only, and analysis may take longer than visual/audio inference.



## 9. Important Project Files



| File / Folder | Purpose |

|---|---|

| `server.new.ts` | Node.js / Express server entry point |

| `vite.config.ts` | Vite configuration |

| `src/` | React frontend |

| `src/pages/Detection.tsx` | Media upload and analysis page |

| `training/inference_api.py` | Python FastAPI inference service |

| `training/model_output/` | Model checkpoint files |

| `training/requirements.txt` | Python dependencies |

| `package.json` | Node.js scripts and dependencies |



## 10. Security Reminders



- Never commit `.env` files, private Firebase keys, service-account JSON files, or API secrets to a public repository.

- Do not disable Firebase Authentication or Firestore ownership checks.

- Keep model limitations visible in detailed results and reports.

- Upload and analyze only media you have permission to use.



