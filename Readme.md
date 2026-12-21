# 🛡️ DeepGuard AI
### A Multimodal Deepfake Detection System Using Audio-Visual Deep Learning

DeepGuard AI is a multimodal media-analysis application designed to analyze video, audio, and face images using deep learning models. It combines visual and audio analysis to help identify potentially manipulated media and provides detailed analysis results through a user-friendly web interface.

---

## 1. Project Overview

DeepGuard AI provides an integrated platform for analyzing multimedia content using dedicated deep learning models.

The application supports:

- Video analysis using visual deep learning.
- Audio analysis using audio classification.
- Face image analysis using face detection and visual classification.
- Advisory audio-video synchronization analysis.
- Optional Gemini-based contextual inspection.
- Analysis history and PDF forensic report generation.
- Secure user authentication and cloud database integration.

**Important:** Local pretrained SyncNet is enabled for advisory audio-video alignment estimates. It is not a deepfake classifier and is not included in the final fake/real verdict. Visual and audio predictions are model outputs, not proof that media is authentic or manipulated. Validate predictions using known-real and known-fake test media.

---

## 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | React + Vite |
| Backend | Node.js + Express |
| Backend Entry Point | `server.new.ts` |
| Inference API | Python FastAPI + Uvicorn |
| Visual Deep Learning Model | ResNet18 |
| Audio Deep Learning Model | AudioCNN |
| Face Detection | YuNet |
| AV Synchronization | Pretrained SyncNet |
| Authentication | Firebase Authentication |
| Database | Cloud Firestore |
| Contextual Inspection | Gemini (Optional) |
| Programming Languages | JavaScript / TypeScript / Python |
| GPU Acceleration | NVIDIA CUDA (Optional) |

---

## 3. System Requirements

Before running the application, ensure that the following software and configurations are available:

- Windows 10 or Windows 11.
- Node.js and npm.
- Python.
- Firebase project configuration.
- FFmpeg installed and available in the system PATH.
- NVIDIA GPU with CUDA support (optional).

---

## 4. First-Time Setup

### Step 1: Open the Project Directory

Open PowerShell in your project directory.

```powershell
cd D:\TY\Deepgaurd_Ai_Project
```

### Step 2: Configure Environment Variables

Create the local environment file from the provided defaults if it does not already exist.

```powershell
if (!(Test-Path .env)) {
    Copy-Item .env.example .env
}
```

The default configuration connects visual, audio, and AV-sync inference to the local Python API.

Configure the required Firebase and other application credentials in `.env` as applicable.

### Step 3: Install Node.js Dependencies

```powershell
npm.cmd ci
```

### Step 4: Create Python Virtual Environment

Create the Python virtual environment if it does not already exist.

```powershell
if (!(Test-Path .\.venv\Scripts\python.exe)) {
    python -m venv .venv
}
```

### Step 5: Install Python Dependencies

```powershell
.\.venv\Scripts\python.exe -m pip install -r .\training\requirements.txt
```

---

## 5. Running DeepGuard AI

The application requires **two separate PowerShell terminals**. Keep both terminals running while using the application.

### Terminal 1 – Python Inference API

Open the first PowerShell terminal.

```powershell
cd D:\TY\Deepgaurd_Ai_Project

.\.venv\Scripts\python.exe -m uvicorn training.inference_api:app --host 127.0.0.1 --port 8001
```

Wait for the Python API to start and the models to load.

The startup log should include:

```text
SyncNet pretrained model loaded successfully.
```

SyncNet uses local pretrained weights and requires FFmpeg to be installed and available on PATH.

### Terminal 2 – Node.js + React Application

Open a second PowerShell terminal.

```powershell
cd D:\TY\Deepgaurd_Ai_Project

npm.cmd run dev
```

This starts the Node.js Express server with Vite middleware.

### Open the Application

Once both services are running, open the following URL in your browser:

**http://localhost:3000**

**Note:** A separate Vite development server on port 5173 is not required.

---

## 6. Application Workflow

The following steps describe the normal application workflow:

1. Open DeepGuard AI in your web browser.
2. Sign in using the configured Firebase Authentication provider.
3. Navigate to the Media Analysis section.
4. Upload a supported video, audio, or face image.
5. Choose whether to include Gemini contextual inspection, if configured.
6. Click **Run Verification Pipeline**.
7. The backend communicates with the Python inference API.
8. Visual and audio models process the corresponding media inputs.
9. SyncNet provides advisory audio-video synchronization information when applicable.
10. Review the available analysis results.
11. Open the History section to review saved records.
12. Generate a PDF report if required.
13. Add Analyst Notes when needed.

**Gemini Contextual Inspection:** Gemini provides qualitative assistance for human review. It is not a validated deepfake detector and must not be interpreted as a deepfake probability.

---

## 7. Useful Health Checks

### 7.1 Check Python API Health

Execute the following command in PowerShell:

```powershell
Invoke-RestMethod http://127.0.0.1:8001/health
```

The API should report its status and model readiness.

### 7.2 Check Application Response

```powershell
Invoke-WebRequest http://localhost:3000 -UseBasicParsing |
Select-Object StatusCode, StatusDescription
```

Expected HTTP status:

```text
200
```

### 7.3 Check Running Ports

```powershell
Get-NetTCPConnection -State Listen |
Where-Object { $_.LocalPort -in 3000,8001 } |
Select-Object LocalAddress, LocalPort, OwningProcess
```

This command checks whether the Node.js application and Python inference API are listening on their expected ports.

---

## 8. Stopping the Application

To stop the application, open both PowerShell terminals and press:

```text
Ctrl + C
```

This stops the corresponding Node.js and Python services.

---

## 9. Troubleshooting

### Application Does Not Open

- Confirm that the Node.js application is running.
- Check whether port 3000 is listening.
- Verify that no other application is occupying port 3000.
- Open `http://localhost:3000` again.

### Media Analysis Fails

- Confirm that the Python inference API is running on port 8001.
- Check the Python terminal for model-loading or inference errors.
- Check the Node.js terminal for backend errors.
- Verify that the uploaded media format is supported.

### API Returns 401 AUTH_REQUIRED

- Sign in through the application.
- Retry the analysis request.
- Protected analysis routes require Firebase authentication.

Do not disable authentication to bypass this response.

### Firebase Permission Errors

- Check the signed-in user's access.
- Review Firestore Security Rules for the affected collection and document.
- Verify the Firebase project configuration.

Do not use broad public read/write rules as a workaround.

### Python Model Loading Errors

- Confirm that the virtual environment is activated or its Python executable is being used correctly.
- Verify that the required Python packages are installed.
- Confirm that model checkpoint files are present.
- Run the API from the project root.
- Review the complete Python traceback.

---

## 10. Model Coverage and Limitations

DeepGuard AI integrates multiple models to support different types of multimedia analysis.

### 10.1 Visual Analysis – ResNet18

ResNet18 is integrated for visual deepfake analysis.

**Still Image Analysis:**

- Uses `training/model_output/best_resnet18_faces.pth`.
- Uses YuNet face detection for face cropping.
- Requires the following face detection model:

```text
training/models/face_detection_yunet_2023mar.onnx
```

Images without a clearly detected face are rejected rather than assigned a fabricated verdict.

**Video Frame Analysis:**

- Uses `training/model_output/best_resnet18.pth`.
- Processes sampled video frames.
- Uses 224 × 224 image inputs.

### 10.2 Audio Analysis – AudioCNN

AudioCNN is integrated to analyze audio features and generate audio-based model predictions.

### 10.3 Audio-Video Synchronization – SyncNet

Local pretrained SyncNet is enabled for advisory lip/audio correspondence and offset estimates.

Requirements and limitations:

- Requires a video containing audio.
- Requires a visible speaking face held in a continuous track.
- Short clips, profile faces, occlusion, or small faces can produce `no_track`.
- Analysis may take longer than visual/audio inference.

**Important:** SyncNet is a separate pretrained alignment model, not the project's trained fake/real detector. Its offset and confidence are advisory only and are excluded from the fake/real classification.

### 10.4 Gemini Contextual Inspection

Gemini inspection is an optional feature that provides qualitative contextual assistance for human review.

It is not a validated deepfake detection model and does not independently establish whether media is real or fake.

### 10.5 Model Limitations

- Confidence values are model predictions and require validation and calibration.
- Model predictions should not be treated as absolute proof of authenticity or manipulation.
- Test the system using known-real and known-fake media before drawing conclusions about accuracy.
- SyncNet alignment estimates must be interpreted separately from visual and audio predictions.

---

## 11. Project Structure

The following table describes the important files and directories used in the project.

| File / Folder | Purpose |
|---|---|
| `server.new.ts` | Node.js / Express server entry point |
| `vite.config.ts` | Vite configuration |
| `src/` | React frontend source code |
| `src/pages/Detection.tsx` | Media upload and analysis page |
| `training/` | Python inference and model-related files |
| `training/inference_api.py` | Python FastAPI inference service |
| `training/model_output/` | Trained model checkpoint files |
| `training/models/` | Supporting model resources |
| `training/requirements.txt` | Python dependencies |
| `package.json` | Node.js dependencies and scripts |
| `.env.example` | Example environment configuration |
| `.env` | Local environment configuration (not committed) |
| `docs/images/` | Project documentation images |

---

## 12. System Architecture

DeepGuard AI follows a modular, multimodal client-server architecture. The frontend, backend, inference API, deep learning models, and cloud services work together to provide multimedia analysis.

### 12.1 System Architecture Diagram

The following diagram illustrates the complete architecture and communication flow of DeepGuard AI.

<p align="center">
  <img
    src="docs/images/system-architecture.png"
    alt="DeepGuard AI - Complete System Architecture Diagram"
    width="100%"
  />

</p>
<p align="center">
  <img
    src="docs/images/system-architecture1.png"
    alt="DeepGuard AI - Short System Architecture Diagram"
    width="100%"
  />
  
</p>

<p align="center">
  <b>Figure 1: DeepGuard AI System Architecture</b>
</p>

### 12.2 Architecture Components

**1. User Layer**

Users interact with the application by uploading video, audio, or face image files for analysis.

**2. Frontend Layer – React + Vite**

The frontend provides the user interface and allows users to:

- Upload multimedia files.
- Start the verification pipeline.
- View analysis results.
- Access analysis history.
- Generate and review reports.

**3. Backend Layer – Node.js + Express**

The backend manages application requests and coordinates communication between the frontend, Firebase services, and the Python inference API.

Its responsibilities include:

- API request handling.
- Authentication integration.
- Inference API communication.
- Application business logic.
- Database operations.

**4. Python Inference API – FastAPI + Uvicorn**

The Python inference service handles media processing and executes the integrated deep learning models.

**5. Deep Learning Model Layer**

- **ResNet18:** Performs visual analysis of sampled video frames and detected face images.
- **AudioCNN:** Performs audio-based analysis.
- **SyncNet:** Estimates audio-video correspondence and synchronization offsets for advisory purposes only.

**6. Cloud Services Layer**

- **Firebase Authentication:** Handles user authentication.
- **Cloud Firestore:** Stores application data and analysis-related records.

**7. Output Layer**

The application presents the available analysis results through the frontend and supports history tracking and PDF report generation.

### 12.3 System Architecture Workflow

1. The user uploads multimedia content through the React frontend.
2. The frontend sends the analysis request to the Node.js backend.
3. The backend handles authentication and coordinates the analysis request.
4. The Python FastAPI service receives the media-processing request.
5. ResNet18 processes visual inputs and AudioCNN processes audio inputs.
6. SyncNet separately estimates audio-video alignment when applicable.
7. The backend coordinates the available analysis results.
8. Relevant application records are stored in Cloud Firestore.
9. The frontend displays the analysis results to the user.
10. Users can review their history and generate PDF reports.

**Architecture Note:** SyncNet is not included in the final fake/real classification. Visual and audio predictions must be validated independently before drawing conclusions about media authenticity.

---

## 13. Security Considerations

DeepGuard AI follows important security practices to protect application data and user access.

- Never commit `.env` files, private Firebase keys, service-account JSON files, or API secrets to a public repository.
- Do not disable Firebase Authentication.
- Maintain Firestore ownership checks and appropriate security rules.
- Keep model limitations visible in detailed analysis results and reports.
- Upload and analyze only media that you have permission to use.
- Avoid using broad public read/write database permissions.
- Keep application credentials and sensitive configuration information secure.

---

## 14. Conclusion

DeepGuard AI combines visual and audio deep learning with a modular web architecture to support multimodal media analysis.

By integrating ResNet18, AudioCNN, pretrained SyncNet, React, Node.js, Python FastAPI, Firebase Authentication, and Cloud Firestore, the system provides a unified platform for analyzing multimedia content and reviewing model-generated predictions.

The application is designed to support media verification and human review while clearly communicating the limitations of its AI-based predictions.

---

<p align="center">
  <b>🛡️ DeepGuard AI – Detect Deepfakes Before They Deceive You</b>
</p>

<p align="center">
  <i>A Multimodal Deepfake Detection System Using Audio-Visual Deep Learning</i>
</p>