from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI, HTTPException
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
from langgraph.types import Command

from graph import build_graph
from schemas import ApproveAuditRequest, StartAuditRequest


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with AsyncSqliteSaver.from_conn_string("audit_state.sqlite") as checkpointer:
        app.state.graph = build_graph(checkpointer)
        yield


app = FastAPI(title="Private Policy Auditor API", lifespan=lifespan)

from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)



def _format_output(run_id: str, result: dict) -> dict:
    interrupts = result.get("__interrupt__")
    if interrupts:
        return {
            "run_id": run_id,
            "status": "awaiting_approval",
            "interrupt": interrupts[0].value,
        }
    if result.get("final_report"):
        return {
            "run_id": run_id,
            "status": "completed",
            "retry_count": result.get("retry_count", 0),
            "report": result["final_report"],
        }
    return {
        "run_id": run_id,
        "status": "cancelled",
        "approved": result.get("approved"),
    }


@app.post("/audit")
async def start_audit(body: StartAuditRequest):
    run_id = str(uuid4())
    config = {"configurable": {"thread_id": run_id}}

    initial_state = {
        "goal": body.goal,
        "docs_text": "",
        "checklist": [],
        "approved": False,
        "draft_report": None,
        "grade": {},
        "retry_count": 0,
        "final_report": None,
    }

    result = await app.state.graph.ainvoke(initial_state, config=config)
    return _format_output(run_id, result)


@app.post("/audit/{run_id}/approve")
async def approve_audit(run_id: str, body: ApproveAuditRequest):
    config = {"configurable": {"thread_id": run_id}}
    snapshot = await app.state.graph.aget_state(config)

    if not snapshot.values:
        raise HTTPException(status_code=404, detail="run_id not found")

    result = await app.state.graph.ainvoke(
        Command(
            resume={
                "approved": body.approved,
                "edited_checklist": body.edited_checklist,
            }
        ),
        config=config,
    )
    return _format_output(run_id, result)


@app.get("/audit/{run_id}")
async def get_audit(run_id: str):
    config = {"configurable": {"thread_id": run_id}}
    snapshot = await app.state.graph.aget_state(config)

    if not snapshot.values:
        raise HTTPException(status_code=404, detail="run_id not found")

    status = (
        "awaiting_approval"
        if snapshot.next
        else ("completed" if snapshot.values.get("final_report") else "cancelled")
    )
    return {
        "run_id": run_id,
        "status": status,
        "next_step": snapshot.next,
        "retry_count": snapshot.values.get("retry_count", 0),
        "checklist": snapshot.values.get("checklist", []),
        "report": snapshot.values.get("final_report"),
    }
