DeepGuard AI
DeepGuard AI is a multimodal media-analysis application. The current
local setup uses: - Frontend: Vite + React - Backend/API:
Node.js + Express (server.new.ts) - Inference service: FastAPI +
Uvicorn (training/inference_api.py) - Models: ResNet18 visual
model and AudioCNN audio model - Storage/authentication: Firebase
Authentication and Cloud Firestore
Important: The AV-sync model is not currently configured. Visual
and audio predictions are model outputs, not proof that media is
authentic or manipulated. Always validate predictions using known-real
and known-fake test media.





A 1 . Run the complete application (3 PowerShell windows)

Terminal 1 --- Python inference API (port 8001)

cd D:\TY\Deepgaurd_Ai_Project
.\training\.venv\Scripts\python.exe .\training\inference_api.py

Wait for the message indicating that Uvicorn is running on
http://127.0.0.1:8001 and that the models have loaded.


Terminal 2 --- Node.js backend (port 3000)
cd D:\TY\Deepgaurd_Ai_Project
.\node_modules\.bin\tsx.cmd .\server.new.ts

Keep this terminal open. Watch it for API errors while uploading media.
Terminal 3 --- Vite frontend (port 5173)


cd D:\TY\Deepgaurd_Ai_Project
$env:DISABLE_HMR = "true"
.\node_modules\.bin\vite.cmd --host 127.0.0.1 --port 5173 --force







1. Requirements
Install/configure: - Windows 10/11 - Node.js and npm - Python (the
project currently uses its local virtual environment at
training\.venv) - Firebase project configuration required by this
application - NVIDIA GPU/CUDA is optional; the inference service may use
CPU if configured to do so

Open PowerShell in the project folder:     cd D:\TY\Deepgaurd_Ai_Project



2. First-time setup
Install Node dependencies
Run this from the project root:  cd D:\TY\Deepgaurd_Ai_Project
 npm install



If the project has a valid package-lock.json and you want a
reproducible clean install, use npm ci instead of npm install.

Python environment

The current working setup uses:

.\training\.venv\Scripts\python.exe
Check that it exists:
Test-Path .\training\.venv\Scripts\python.exe
If it returns True, use the run command in Section 3. If it returns
False, create a virtual environment:
py -m venv .\training\.venv
Then activate it:
.\training\.venv\Scripts\Activate.ps1
Install Python packages using the requirements file that exists in your
project. Check the available files first:
Get-ChildItem .\training -Filter "*requirements*.txt"
Get-ChildItem . -Filter "*requirements*.txt"
If training\requirements.txt exists:
python -m pip install --upgrade pip
pip install -r .\training\requirements.txt
If the requirements file has a different name or location, use that
exact path instead. Do not guess a requirements filename.
3. Run the complete application (3 PowerShell windows)
Keep all three terminals open while using DeepGuard AI.
Terminal 1 --- Python inference API (port 8001)
cd D:\TY\Deepgaurd_Ai_Project
.\training\.venv\Scripts\python.exe .\training\inference_api.py
Wait for the message indicating that Uvicorn is running on
http://127.0.0.1:8001 and that the models have loaded.
Terminal 2 --- Node.js backend (port 3000)
cd D:\TY\Deepgaurd_Ai_Project
.\node_modules\.bin\tsx.cmd .\server.new.ts
Keep this terminal open. Watch it for API errors while uploading media.
Terminal 3 --- Vite frontend (port 5173)
cd D:\TY\Deepgaurd_Ai_Project
$env:DISABLE_HMR = "true"
.\node_modules\.bin\vite.cmd --host 127.0.0.1 --port 5173 --force
When Vite displays that it is ready, open this address in your browser:

http://127.0.0.1:5173/

The Vite /api proxy should forward API requests to the Node backend at
http://127.0.0.1:3000.
4. Normal usage
1. Open http://127.0.0.1:5173/.
2. Sign in using the configured Firebase Authentication provider.
3. Open Media Analysis.
4. Select a supported video or audio file.
5. Choose whether to include Gemini contextual inspection, if that
   option is enabled/configured.
6. Click Run Verification Pipeline.
7. Review the Visual, Audio, and any available AV-sync results.
8. Open the detailed results or generate a report if those options are
   available.
Gemini contextual inspection is qualitative assistance for human review.
It is not a validated deepfake detector and must not be interpreted as a
deepfake probability.
5. Useful checks
Run these in a separate PowerShell window.
Check whether the three ports are listening
Get-NetTCPConnection -State Listen -LocalPort 3000,5173,8001 -ErrorAction SilentlyContinue |
Select-Object LocalAddress, LocalPort, OwningProcess
Check which process owns a port
Get-NetTCPConnection -State Listen -LocalPort 5173 |
ForEach-Object {
    Get-CimInstance Win32_Process -Filter "ProcessId=$($_.OwningProcess)" |
    Select-Object ProcessId, Name, CommandLine
}
Change 5173 to 3000 or 8001 to inspect another service.
Check frontend response
curl.exe -I http://127.0.0.1:5173/
Check the Node API route
The analysis endpoint requires a valid Firebase ID token. A request
without a token can return 401 AUTH_REQUIRED; that is expected and
confirms the authentication guard is active. Do not treat it as a
successful media analysis.
curl.exe -i --max-time 15 -X POST http://127.0.0.1:3000/api/detection/analyze
Check the Vite API proxy
curl.exe -i --max-time 15 -X POST http://127.0.0.1:5173/api/detection/analyze
Without a Firebase token, an authenticated route may return 401. A
404 suggests the route/proxy path needs investigation.
6. Stop the application
In each of the three terminal windows, press:
Ctrl + C
This stops that terminal's server process.
7. Troubleshooting
Frontend does not open
- Confirm Terminal 3 says Vite is ready on port 5173.
- Check the port:
Get-NetTCPConnection -State Listen -LocalPort 5173 -ErrorAction SilentlyContinue
- Restart Vite using the Terminal 3 command above.
Media analysis returns 404
- Confirm the Node backend is running on port 3000.
- Confirm vite.config.ts contains this proxy inside server:
proxy: {
  '/api': {
    target: 'http://127.0.0.1:3000',
    changeOrigin: true,
  },
},
- Restart Vite after changing its configuration.
- Check the browser Network tab for the exact request URL, status, and
  response.
API returns 401 AUTH_REQUIRED
Sign in through the application and retry. The analysis endpoint
requires a Firebase ID token. Do not remove authentication to bypass
this response.
Firebase permission errors
Check that the user is signed in and review the Firestore Security Rules
for the exact collection and document path reported by the console. Keep
ownership checks in place; do not use broad public read/write rules as a
workaround.
Python model loading errors
- Confirm the virtual environment exists.
- Run the inference service from the project root using the exact
  command in Terminal 1.
- Read the full Python traceback in Terminal 1.
- Confirm the model checkpoint/config files expected by
  training/inference_api.py are present.
favicon.ico returns 404
A missing favicon is usually cosmetic and does not, by itself, prevent
media analysis.
8. Current model coverage and limitations
- Visual inference: ResNet18 model is integrated.
- Audio inference: AudioCNN model is integrated.
- AV-sync inference: not configured until validated AV-sync weights
  and integration are available.
- Confidence values are model predictions and require
  validation/calibration.
- Test with known-real and known-fake media before drawing conclusions
  about accuracy.
9. Important project files
  File/folder                         Purpose
  server.new.ts                     Node/Express backend entry point
used by the current run command

  vite.config.ts                    Vite configuration, including the
/api proxy

  src/                              React frontend source

  src/pages/Detection.tsx           Media upload and analysis page

  training/inference_api.py         Python FastAPI inference service

  training/.venv/                   Local Python virtual environment
package.json                      Node project dependencies and
scripts
10. Security reminders
- Never commit .env files, Firebase private keys, service-account
  JSON files, or API secrets to a public repository.
- Do not disable Firebase Authentication or Firestore ownership checks
  to make an error disappear.
- Keep model limitations visible in detailed results and reports, even
  if a particular frontend warning banner has been removed.
- Use only media you have permission to upload and analyse.