# Private Policy Auditor

An easy-to-use tool that reads your private documents (like contracts, rent agreements, or rulebooks) and checks them for risks, unfair terms, or missing details.

Instead of guessing or making things up, it **pauses for your approval** first and only gives answers backed by **exact quotes** from your files.

---

## How It Works (in 3 Steps)

1. **You tell it what to check:** Drop your file (`.txt`, `.md`, or `.pdf`) into the `docs/` folder, open the webpage, and type a short goal (for example: *"Check for unfair deposit rules and missing pet policies"*).
2. **You approve the checklist:** Before doing the full check, the AI makes a short to-do list of questions and **pauses**. You can edit, add, or remove any question, then click **Approve & Run Audit**.
3. **You get a clear report:** Each item comes back labeled:
   * **PASS** — looks good, backed by a quote.
   * **FAIL** — risk or problem found, backed by a quote.
   * **UNCLEAR** — not mentioned in your document (it says `"Not found"` instead of guessing).

---

## What's Inside

* `docs/` — Put the documents you want checked here (`sample_policy.txt` and `rent_agreement.txt` are included to try).
* `index.html` — The webpage you use in your browser (includes a **Demo Mode** so you can try it without any setup).
* `api.py` — The backend server that connects the webpage to the AI.
* `graph.py` — The step-by-step workflow that plans, pauses for approval, checks the document, and verifies the quotes.
* `schemas.py` — Rules that keep the final report clean and structured.

---

## How to Run It

### Quick preview (no setup needed)
Just double-click **`index.html`** to open it in your browser, leave **Demo Mode** checked, and click **Start Audit**.

### Run with your own documents
1. **Download the project:**
   ```bash
   git clone [https://github.com/abhnvkanth/policy-auditor-api.git](https://github.com/abhnvkanth/policy-auditor-api.git)
   cd policy-auditor-api
   ```

2. **Create a virtual environment & install packages:**
   ```bash
   python -m venv .venv

   # Windows (PowerShell)
   .venv\Scripts\Activate.ps1
   # Mac / Linux
   source .venv/bin/activate

   pip install "fastapi[standard]" langgraph langgraph-checkpoint-sqlite langchain-google-genai pydantic python-dotenv aiosqlite pypdf
   ```

3. **Add your Gemini API key:**
   Create a file named `.env` in the main folder and add:
   ```env
   GOOGLE_API_KEY=your_gemini_api_key
   ```

4. **Start the server:**
   ```bash
   fastapi dev api.py
   ```

5. **Open the webpage:**
   Double-click **`index.html`**, **uncheck Demo Mode**, and run your audit!

*(Your progress is saved automatically in SQLite—even if you stop the server while waiting to approve, you can paste the `run_id` into the webpage later to pick up right where you left off.)*

---

## Built With
* **Python & FastAPI** (backend server)
* **LangGraph** (step-by-step workflow with pause & approve)
* **Google Gemini** (reads documents and drafts checklists)
* **SQLite** (saves your audit state safely)
* **HTML, CSS & JavaScript** (simple single-file webpage)
