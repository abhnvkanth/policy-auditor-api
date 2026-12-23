# Private Policy Auditor API

![Python](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![LangGraph](https://img.shields.io/badge/LangGraph-Stateful_Workflow-1C3C3C)
![Pydantic](https://img.shields.io/badge/Pydantic-Structured_Output-E92063?logo=pydantic&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-Checkpointing-003B57?logo=sqlite&logoColor=white)

A stateful, human-in-the-loop document auditing API built with **FastAPI**, **LangGraph**, **Pydantic**, and **SQLite**. It audits private local documents (`.txt`, `.md`, and `.pdf`) against a reviewer-approved checklist and returns structured `pass` / `fail` / `unclear` findings backed by exact quotes and file/page citations.

---

## Problem Statement

Teams spend significant time manually reviewing private contracts, handbooks, rulebooks, and vendor agreements for hidden risks, missing clauses, or unfair terms. Confidential files often cannot be pasted into public chatbots, and single-pass AI summaries are unreliable without human oversight and verifiable citations.

**Private Policy Auditor API** turns document review into a controlled, auditable backend workflow: it proposes a checklist first, pauses for human approval before running the audit, saves state to SQLite at every step so crashes never lose work, and enforces strict JSON output schemas with exact source quotes.

---

## Architecture

```mermaid
flowchart LR
    A[POST /audit] --> B[planner_node<br/>Load docs/ & draft checklist]
    B --> C[approval_node<br/>interrupt() & checkpoint to SQLite]
    C -.->|POST /audit/{run_id}/approve| D{Approved?}
    D -- No --> E([Cancelled])
    D -- Yes --> F[auditor_node<br/>Check docs with quotes & sources]
    F --> G[grader_node<br/>Verify evidence completeness]
    G -- "Weak & retries < 2" --> F
    G -- "Sufficient or max retries" --> H([Completed JSON Report])
```

### Key Engineering Features
* **Human-in-the-loop interrupt:** Uses LangGraph's dynamic `interrupt()` inside a pure `approval_node` to halt execution after planning so a human can approve, reject, or edit the checklist before auditing.
* **Crash-safe persistence:** Persists graph state after every node using `AsyncSqliteSaver` (`audit_state.sqlite`), allowing paused runs to survive server restarts and resume via `run_id`.
* **Strict structured outputs:** Enforces predictable response contracts with **Pydantic** (`AuditChecklist`, `Finding`, `AuditReport`, `GradeResult`)—no fragile regex parsing over raw markdown.
* **Bounded self-verification:** A `grader_node` validates that every checklist item is backed by an exact quote or explicitly marked `"Not found"`, looping back to `auditor_node` up to `MAX_RETRIES = 2` to prevent infinite token spend.
* **Private local ingestion:** Reads `.txt`, `.md`, and `.pdf` files straight from `docs/` via `pypdf`, tagging every chunk with its filename (and page number for PDFs) for traceable citations.

---

## Project Structure

```text
policy-auditor-api/
├── docs/
│   └── sample_policy.txt   # Local private documents (.txt, .md, .pdf)
├── api.py                  # FastAPI endpoints & AsyncSqliteSaver lifespan
├── graph.py                # LangGraph nodes, routing, interrupt & document loader
├── schemas.py              # Pydantic output schemas, AuditState & API request models
├── .env                    # API credentials (gitignored)
├── .gitignore
└── README.md
```

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **API Framework** | FastAPI (`fastapi[standard]`), Uvicorn |
| **Workflow Orchestration** | LangGraph (`StateGraph`, `interrupt`, `Command`) |
| **Persistence / Checkpointing** | `langgraph-checkpoint-sqlite` (`AsyncSqliteSaver`), `aiosqlite` |
| **LLM & Validation** | Google Gemini (`gemini-3.5-flash-lite` via `langchain-google-genai`), Pydantic |
| **Document Parsing** | `pypdf` (PDF page extraction), standard UTF-8 reading (`.txt`, `.md`) |

---

## Getting Started

### 1. Clone & set up a virtual environment

```bash
git clone https://github.com/abhnvkanth/policy-auditor-api.git
cd policy-auditor-api

python -m venv .venv

# Windows (PowerShell)
.venv\Scripts\Activate.ps1

# macOS / Linux
source .venv/bin/activate
```

### 2. Install dependencies

```bash
pip install "fastapi[standard]" langgraph langgraph-checkpoint-sqlite langchain-google-genai pydantic python-dotenv aiosqlite pypdf
```

### 3. Configure environment variables

Create a `.env` file in the project root:

```env
GOOGLE_API_KEY=your_gemini_api_key
```

### 4. Add documents & start the server

Drop one or more `.txt`, `.md`, or `.pdf` files into `docs/`, then start FastAPI:

```bash
fastapi dev api.py
```

Open **`http://127.0.0.1:8000/docs`** to interact with the API via Swagger UI.

---

## API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/audit` | Loads `docs/`, drafts a 3–5 item checklist, checkpoints state, and returns `awaiting_approval` with a `run_id`. |
| `POST` | `/audit/{run_id}/approve` | Resumes a paused run. Accepts `approved: bool` and an optional `edited_checklist` array. |
| `GET` | `/audit/{run_id}` | Reads the current checkpointed state (`status`, `next_step`, `retry_count`, `checklist`, `report`). |

### Example Flow

**1. Start an audit — `POST /audit`**
```json
{
  "goal": "Check this vendor agreement for refund traps, data privacy risks, and unfair liability terms"
}
```

**Response (`200 OK`, paused for review):**
```json
{
  "run_id": "fa960297-70cf-49e8-944b-4dc1d216dc51",
  "status": "awaiting_approval",
  "interrupt": {
    "message": "Review and approve (or edit) this audit checklist before running the full check.",
    "proposed_checklist": [
      "Verify if the agreement contains automatic renewal clauses without clear opt-out mechanisms or refund prohibitions.",
      "Check for clauses that permit the vendor to share or monetize confidential data without explicit client consent.",
      "Review the limitation of liability section to ensure the vendor's liability is not unreasonably capped while the client's liability remains unlimited.",
      "Examine the termination terms to confirm whether prepaid fees are entirely non-refundable upon cancellation."
    ]
  }
}
```

**2. Approve & execute — `POST /audit/{run_id}/approve`**
```json
{
  "approved": true
}
```

**Response (`200 OK`, excerpt of structured report):**
```json
{
  "check": "Review the limitation of liability section to ensure the vendor's liability is not unreasonably capped while the client's liability remains unlimited.",
  "status": "fail",
  "quote": "Vendor liability is capped at fees paid in the prior 1 month. Customer indemnifies vendor for all third-party claims.",
  "source": "sample_policy.txt",
  "note": "Vendor liability is strictly limited to one month of fees, whereas the customer faces broad, unlimited indemnification obligations for all third-party claims."
}
```

---

## Verifying Crash Recovery

1. Call `POST /audit` and copy the returned `run_id`.
2. Stop the server (`Ctrl+C`) while `status` is `awaiting_approval`.
3. Restart the server with `fastapi dev api.py`.
4. Call `GET /audit/{run_id}` or `POST /audit/{run_id}/approve` — the workflow reloads directly from `audit_state.sqlite` without losing the generated checklist.

---

## Limitations & Planned Improvements

* **Current limitation:** Loads full text from `docs/` directly into the model context; very large document collections would exceed optimal prompt size.
* **Next upgrades:**
  * Replace full-folder loading with chunked **hybrid retrieval** (vector + keyword search) for large multi-PDF repositories.
  * Add a `POST /docs/upload` endpoint and a minimal web UI for uploading PDFs and editing checklists inline.
  * Add an automated evaluation suite (`pytest`) scoring citation accuracy and refusal behavior on missing clauses.
  * Set `LANGGRAPH_STRICT_MSGPACK=true` in production environments for safer checkpoint deserialization and swap SQLite for PostgreSQL for multi-instance deployments.
