from typing import Literal, TypedDict
from pydantic import BaseModel, Field


# --- What the AI must return ---

class AuditChecklist(BaseModel):
    items: list[str] = Field(
        min_length=3,
        max_length=5,
        description="3 to 5 specific checks to run against the private documents.",
    )


class Finding(BaseModel):
    check: str = Field(description="The checklist item being evaluated.")
    status: Literal["pass", "fail", "unclear"] = Field(
        description="pass if clearly safe/compliant, fail if risky/violates goal, unclear if missing."
    )
    quote: str = Field(description="Exact supporting quote from the document, or 'Not found'.")
    source: str = Field(description="Filename and page/section where the quote appears.")
    note: str = Field(description="Short plain-English explanation of the risk or gap.")


class AuditReport(BaseModel):
    summary: str
    findings: list[Finding]
    missing_info: list[str] = Field(
        default_factory=list,
        description="Important details that were absent from the documents.",
    )


class GradeResult(BaseModel):
    sufficient: bool = Field(
        description="True if every finding is backed by exact evidence or clearly marked missing."
    )
    missing_focus: str = Field(
        default="",
        description="What the auditor should double-check if sufficient is False.",
    )


# --- Shared LangGraph state (saved to SQLite) ---

class AuditState(TypedDict):
    goal: str
    docs_text: str
    checklist: list[str]
    approved: bool
    draft_report: dict | None
    grade: dict
    retry_count: int
    final_report: dict | None


# --- FastAPI request bodies ---

class StartAuditRequest(BaseModel):
    goal: str = Field(min_length=5)


class ApproveAuditRequest(BaseModel):
    approved: bool = True
    edited_checklist: list[str] | None = None
