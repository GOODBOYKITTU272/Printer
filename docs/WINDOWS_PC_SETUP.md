# Step-by-Step Windows PC Setup Guide (Office Print Station)

**Do you need any USB cable between the Windows PC and the printers?**  
**No.** Both **HP LaserJet M208dw** and **Epson EcoTank L8050** connect wirelessly/over your **`ITS-WIFI`** (`172.16.0.0/22`) network. As long as the Windows PC is on `ITS-WIFI` (or `ITS` LAN) + Internet and can print a test page to both printers over the network, **no wires are needed**.

---

## Step 1: Verify Printers on the Windows PC & Get Names/IPs
1. Connect the Windows PC to **`ITS-WIFI`** and make sure it has Internet access.
2. Open **Windows Settings → Bluetooth & devices → Printers & scanners**.
3. Confirm both **HP LaserJet M208dw** and **Epson L8050** are installed and print a Test Page over Wi-Fi/LAN.
4. Press the **Windows Key**, type `PowerShell`, open it, and run:
   ```powershell
   Get-Printer | Select-Object Name, PortName, PrinterStatus, WorkOffline
   Get-PrinterPort | Select-Object Name, PrinterHostAddress
   ```
   Note down:
   - Exact **HP Printer Name** and **HP IP** (`172.16.x.x`)
   - Exact **Epson Printer Name** and **Epson IP** (`172.16.x.x`)

*(Tip: Reserve static DHCP IPs for both printers in your `ITS-WIFI` router `172.16.3.254` so their IP addresses never change after a power cut.)*

---

## Step 2: Prevent Windows PC from Sleeping
1. Open **Windows Settings → System → Power & battery → Screen and sleep**.
2. Set **When plugged in, put my device to sleep after** to **Never**.

---

## Step 3: Install Python, SumatraPDF & Download Code
1. **Install Python 3.11+:**  
   Download from `https://www.python.org/downloads/windows/`  
   **Important:** Check **"Add python.exe to PATH"** at the bottom of the installer before clicking **Install Now**.
2. **Install SumatraPDF (Silent PDF print engine):**  
   Download the 64-bit installer from `https://www.sumatrapdfreader.org/download-free-pdf-viewer` and install to the default folder (`C:\Program Files\SumatraPDF\SumatraPDF.exe`).
3. **Download the Repo:**  
   Open `https://github.com/GOODBOYKITTU272/Printer` → click **Code → Download ZIP** → extract to `C:\ApplyWizzPrint` (or `git clone https://github.com/GOODBOYKITTU272/Printer.git C:\ApplyWizzPrint`).

---

## Step 4: Install Agent Dependencies
Open **PowerShell** and run:
```powershell
cd C:\ApplyWizzPrint\windows-agent
python -m venv .venv
.\.venv\Scripts\pip install -r requirements.txt
```

---

## Step 5: Configure `windows-agent\.env`
```powershell
copy .env.example .env
notepad .env
```
Fill in your exact values:
```env
PORTAL_URL=https://printer-six-iota.vercel.app
AGENT_API_KEY=<YOUR_AGENT_API_KEY>
AGENT_ID=office-its-win01

HP_PRINTER_NAME=HP LaserJet M208dw
HP_IP=172.16.x.x

EPSON_PRINTER_NAME=EPSON L8050 Series
EPSON_IP=172.16.x.x

SUMATRA_PATH=C:\Program Files\SumatraPDF\SumatraPDF.exe
```

---

## Step 6: Test Printers & Start Agent
```powershell
.\.venv\Scripts\python agent.py --check-printers
.\.venv\Scripts\python agent.py
```
Now open `https://printer-six-iota.vercel.app` on your phone (even on 4G/5G mobile data!) — the top bar should turn green: **`Printers Ready on ITS-WIFI`**.

---

## Step 7: Auto-Start Automatically After Reboots / Power Cuts
1. Press **Ctrl+C** in PowerShell to stop the manual test run.
2. Open a new **PowerShell as Administrator** (`Right-click Start → Terminal (Admin)` or `PowerShell → Run as Administrator`) and run:
   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   cd C:\ApplyWizzPrint\windows-agent
   .\install-service.ps1
   ```
This registers `ApplyWizzPrintAgent` as a background Windows service that starts automatically on boot—even before anyone logs into Windows!
