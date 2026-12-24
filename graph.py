from datetime import date
from pathlib import Path
from dotenv import load_dotenv
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt
from pypdf import PdfReader

from schemas import AuditChecklist, AuditReport, AuditState, GradeResult

load_dotenv()

MAX_RETRIES = 2
DOCS_DIR = Path("docs")

llm = ChatGoogleGenerativeAI(model="gemini-3.5-flash-lite")


def get_today() -> str:
    """Returns today's date formatted for prompts (always fresh per run)."""
    return date.today().strftime("%B %d, %Y")


def load_local_docs() -> str:
    """Reads all .txt, .md, and .pdf files inside docs/ with filenames and page numbers."""
    chunks: list[str] = []

    if not DOCS_DIR.exists():
        return "No documents found in docs/."

    for path in sorted(DOCS_DIR.iterdir()):
        if path.suffix.lower() in {".txt", ".md"}:
            text = path.read_text(encoding="utf-8", errors="ignore").strip()
            if text:
                chunks.append(f"=== FILE: {path.name} ===\n{text}")
        elif path.suffix.lower() == ".pdf":
            reader = PdfReader(path)
            for idx, page in enumerate(reader.pages, start=1):
                text = (page.extract_text() or "").strip()
                if text:
                    chunks.append(f"=== FILE: {path.name} (Page {idx}) ===\n{text}")

    return "\n\n".join(chunks) if chunks else "No readable text found in docs/."


def planner_node(state: AuditState) -> dict:
    today = get_today()
    docs_text = state.get("docs_text") or load_local_docs()
    structured_llm = llm.with_structured_output(AuditChecklist)
    result = structured_llm.invoke(
        f"Today's date: {today}\n"
        f"Audit goal: {state['goal']}\n\n"
        "Create a checklist of 3 to 5 specific, concrete things to verify in the user's private documents. "
        "Combine closely related items if needed, but do not drop any requirement mentioned in the goal "
        "(such as signatures, dates, deadlines, deliverables, or refund rules). "
        "Use today's date when framing any date or deadline checks."
    )
    return {"docs_text": docs_text, "checklist": result.items}


def approval_node(state: AuditState) -> dict:
    # Pauses execution, saves state to SQLite, and waits for human approval.
    decision = interrupt(
        {
            "message": "Review and approve (or edit) this audit checklist before running the full check.",
            "proposed_checklist": state["checklist"],
        }
    )

    approved = decision.get("approved", False)
    updated_checklist = decision.get("edited_checklist") or state["checklist"]
    return {"approved": approved, "checklist": updated_checklist}


def route_after_approval(state: AuditState) -> str:
    return "auditor" if state.get("approved") else END


def auditor_node(state: AuditState) -> dict:
    today = get_today()
    checklist_text = "\n".join(f"- {item}" for item in state["checklist"])
    extra_focus = ""
    if state.get("retry_count", 0) > 0 and (state.get("grade") or {}).get("missing_focus"):
        extra_focus = (
            f"\n\nPrevious draft missed something. Double-check this specifically: "
            f"{state['grade']['missing_focus']}"
        )

    structured_llm = llm.with_structured_output(AuditReport)
    report = structured_llm.invoke(
        f"Today's date: {today}\n"
        f"Audit goal: {state['goal']}\n\n"
        f"Checklist:\n{checklist_text}{extra_focus}\n\n"
        "Audit the documents below strictly using today's date for any deadline, expiry, "
        "or upcoming/past date checks.\n"
        "Rules:\n"
        "1. Create one finding for every single checklist item—do not skip or merge items.\n"
        "2. Mark status as 'pass', 'fail', or 'unclear'. If a required element is absent or blank "
        "(for example, a missing signature, blank date, or omitted clause), mark it 'fail' "
        "and quote 'Not found'. If the text is genuinely ambiguous, mark it 'unclear'.\n"
        "3. Quote the exact text and cite the exact filename (and page number if PDF). "
        "Never invent anything that is not in the text.\n"
        "4. List every missing, blank, or unaddressed item inside missing_info as well.\n\n"
        f"DOCUMENTS:\n{state['docs_text']}"
    )
    return {"draft_report": report.model_dump()}


def grader_node(state: AuditState) -> dict:
    today = get_today()
    structured_llm = llm.with_structured_output(GradeResult)
    grade = structured_llm.invoke(
        f"Today's date: {today}\n"
        f"Audit goal: {state['goal']}\n\n"
        f"Checklist: {state['checklist']}\n\n"
        f"Draft report: {state['draft_report']}\n\n"
        "Strictly verify the draft report against these criteria:\n"
        "1. Every single checklist item has its own finding (nothing skipped or merged).\n"
        "2. Each finding has either an exact quote from the documents or 'Not found'.\n"
        "3. Missing or blank elements (such as missing signatures, absent dates, or omitted clauses) "
        "are clearly flagged as 'fail' or 'unclear' and recorded in missing_info—not silently ignored "
        "or falsely marked 'pass'.\n"
        "4. Any judgment about whether a date has passed or is upcoming matches today's date.\n\n"
        "If any rule fails or anything feels vague, set sufficient=False and explain exactly "
        "what the auditor must re-check in missing_focus."
    )
    if grade.sufficient or state.get("retry_count", 0) >= MAX_RETRIES:
        return {
            "grade": grade.model_dump(),
            "final_report": state["draft_report"],
        }
    return {
        "grade": grade.model_dump(),
        "retry_count": state.get("retry_count", 0) + 1,
    }


def route_after_grade(state: AuditState) -> str:
    if state.get("final_report"):
        return END
    return "auditor"


def build_graph(checkpointer):
    builder = StateGraph(AuditState)

    builder.add_node("planner", planner_node)
    builder.add_node("approval", approval_node)
    builder.add_node("auditor", auditor_node)
    builder.add_node("grader", grader_node)

    builder.add_edge(START, "planner")
    builder.add_edge("planner", "approval")
    builder.add_conditional_edges(
        "approval", route_after_approval, {"auditor": "auditor", END: END}
    )
    builder.add_edge("auditor", "grader")
    builder.add_conditional_edges(
        "grader", route_after_grade, {"auditor": "auditor", END: END}
    )

    return builder.compile(checkpointer=checkpointer)
