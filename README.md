# Private Policy Auditor

A stateful, human-in-the-loop document auditing app built with **FastAPI**, **LangGraph**, **SQLite**, **Gemini**, and a dependency-free **Vanilla HTML/CSS/JS** frontend. Upload private `.txt`, `.md`, or `.pdf` files, review and edit the generated checklist before the audit runs, and receive a quoted report with exact file/page citations.

## Features

- **Human-in-the-loop checklist approval:** Audits pause after planning and persist state in SQLite so you can edit, add, or remove checks (or resume a saved `run_id` later).
- **Grounded citations:** Every finding returns `pass`, `fail`, or `unclear` with an exact quote (or `Not found`) and filename (plus page number for PDFs).
- **Auto-date & retry grading loop:** Injects today's date fresh on every run (`date.today()`) for deadline checks and runs a grader node that retries up to 2 times if checks are skipped or vague.
- **Modular web UI:**
  - Drag-and-drop file upload and management (`.txt`, `.md`, `.pdf`)
  - One-click goal presets (**Agreement / Policy**, **Sponsorship Letter**, **Project Report**)
  - Pass / Fail / Unclear summary count
  - **Print / Save as PDF** clean white report layout + **Download JSON Report**
  - Built-in **Demo Mode** to explore the UI without running the backend

## Workflow

```text
START
  └─▶ planner    (reads docs/, builds 3–5 concrete checks using today's date)
        └─▶ approval   (pauses & saves state to SQLite via LangGraph interrupt)
              ├─ rejected ─▶ END
              └─ approved ─▶ auditor (evaluates every check with exact quotes)
                               └─▶ grader (verifies coverage & dates; retries up to 2x)
                                     ├─ insufficient ─▶ auditor
                                     └─ sufficient / max retries ─▶ END
```

## Project Structure

```text
policy-auditor-api/
├── api.py              # FastAPI server & REST endpoints
├── graph.py            # LangGraph state graph, doc loader, and Gemini prompts
├── schemas.py          # Pydantic schemas & AuditState definition
├── frontend/
│   ├── index.html      # 3-step UI markup
│   ├── styles.css      # Blue & cream glassmorphism theme + @media print layout
│   └── app.js          # Uploads, Demo Mode, goal presets, report rendering, API calls
├── docs/               # Local uploaded documents (gitignored)
├── .env                # API keys (gitignored)
└── .gitignore
```

## API Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/files` | List documents currently stored in `docs/` |
| `POST` | `/files/upload` | Upload a `.txt`, `.md`, or `.pdf` file into `docs/` |
| `DELETE` | `/files/{filename}` | Delete a document from `docs/` |
| `POST` | `/audit` | Start a new run (`{"goal": "..."}`) and pause for approval |
| `POST` | `/audit/{run_id}/approve` | Approve/reject and submit `edited_checklist` to finish the run |
| `GET` | `/audit/{run_id}` | Retrieve a paused or completed audit run by ID |

## Quick Start (Windows PowerShell)

1. **Clone the repo and create a virtual environment:**
   ```powershell
   git clone [https://github.com/abhnvkanth/policy-auditor-api.git](https://github.com/abhnvkanth/policy-auditor-api.git)
   cd policy-auditor-api
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```

2. **Install dependencies:**
   ```powershell
   pip install fastapi uvicorn python-multipart python-dotenv pypdf langchain-google-genai langgraph langgraph-checkpoint-sqlite
   ```

3. **Configure your API key:**
   Create a `.env` file in the root folder with your Gemini API key:
   ```env
   GOOGLE_API_KEY=your-api-key-here
   ```
   *(Configured in `graph.py` to use `gemini-3.5-flash-lite`.)*

4. **Start the backend:**
   ```powershell
   uvicorn api:app --reload
   ```
   The API runs at `http://127.0.0.1:8000`.

5. **Open the frontend:**
   Open `frontend/index.html` in your browser.
   - Keep **Demo Mode** checked to preview the workflow with sample data.
   - Uncheck **Demo Mode** to upload your own files and run real audits against the local backend.

## Privacy Note

`.gitignore` excludes `docs/`, `.env`, local SQLite checkpointer files (`*.sqlite*`), and `.venv/`, so uploaded PDFs, secrets, and saved audit histories stay on your machine and are never pushed to GitHub.
