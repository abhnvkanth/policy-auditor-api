let currentRunId = null;
let currentChecklist = [];
let currentReport = null;
let demoFiles = ["sample_policy.txt", "rent_agreement.txt"];
const allowedExt = [".txt", ".md", ".pdf"];

// Added: one-click goal presets
const goalPresets = {
  policy: "Check this agreement for unfair terms, auto-renewal traps, refund rules, and missing details.",
  sponsor: "Check this sponsorship letter for event dates, deliverables, sponsor benefits, deadlines, and missing signatures.",
  report: "Check this project report for problem statement, methodology, dataset details, evaluation results, and missing sections."
};

const demoChecklist = [
  "Verify if the agreement contains automatic renewal clauses without clear refund rules.",
  "Check for clauses that allow sharing or selling customer data without permission.",
  "Review liability limits to see if the risk is unfair.",
  "Examine cancellation terms for any non-refundable prepaid fees."
];

const demoReport = {
  findings: [
    {
      check: "Verify if the agreement contains automatic renewal clauses without clear refund rules.",
      status: "fail",
      quote: "Agreement auto-renews annually unless cancelled 60 days prior. No refunds are provided after renewal.",
      source: "sample_policy.txt",
      note: "You must cancel 60 days early, and no refunds are given after renewal."
    },
    {
      check: "Check for clauses that allow sharing or selling customer data without permission.",
      status: "unclear",
      quote: "Not found",
      source: "sample_policy.txt",
      note: "Nothing in the file says whether customer data can be shared or sold."
    },
    {
      check: "Review liability limits to see if the risk is unfair.",
      status: "fail",
      quote: "Vendor liability is capped at fees paid in the prior 1 month. Customer indemnifies vendor for all third-party claims.",
      source: "sample_policy.txt",
      note: "The vendor only covers 1 month of fees, while the customer takes on much bigger risk."
    },
    {
      check: "Examine cancellation terms for any non-refundable prepaid fees.",
      status: "pass",
      quote: "Customer may terminate for convenience with 30 days written notice.",
      source: "sample_policy.txt",
      note: "You are allowed to cancel with 30 days notice."
    }
  ],
  missing_info: [
    "No clear rule on whether customer data can be shared or sold.",
    "No clear rule on partial refunds when cancelling early."
  ]
};

function isDemo() {
  return document.getElementById("demoToggle").checked;
}

function getBaseUrl() {
  return document.getElementById("apiBase").value.trim().replace(/\/+$/, "");
}

// Added: fills the goal box when a preset pill is clicked
function setGoal(presetKey) {
  const goalInput = document.getElementById("goalInput");
  if (goalPresets[presetKey]) {
    goalInput.value = goalPresets[presetKey];
    goalInput.focus();
  }
}

function showBanner(msg, isError = false) {
  const el = document.getElementById("statusBanner");
  el.textContent = msg;
  el.className = "status-banner" + (isError ? " error" : "");
  el.style.display = "block";
}

function hideBanner() {
  document.getElementById("statusBanner").style.display = "none";
}

function setActiveStep(stepNum) {
  for (let i = 1; i <= 3; i++) {
    const s = document.getElementById("step" + i);
    s.classList.remove("active", "done");
    if (i < stepNum) s.classList.add("done");
    else if (i === stepNum) s.classList.add("active");
  }
}

function renderFiles(files) {
  const list = document.getElementById("fileList");
  list.innerHTML = "";
  if (!files.length) {
    const empty = document.createElement("span");
    empty.className = "no-files";
    empty.textContent = "No files loaded yet. Upload a .txt, .md, or .pdf file above.";
    list.appendChild(empty);
    return;
  }

  files.forEach(name => {
    const chip = document.createElement("span");
    chip.className = "file-chip";

    const label = document.createElement("span");
    label.textContent = name;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.textContent = "×";
    delBtn.title = "Remove " + name;
    delBtn.onclick = () => deleteFile(name);

    chip.append(label, delBtn);
    list.appendChild(chip);
  });
}

async function loadFiles() {
  if (isDemo()) {
    renderFiles(demoFiles);
    return;
  }
  try {
    const res = await fetch(`${getBaseUrl()}/files`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    renderFiles(data.files || []);
  } catch (err) {
    renderFiles([]);
    showBanner("Could not load file list. Make sure your updated api.py is running, or turn on Demo Mode.", true);
  }
}

async function handleFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;
  hideBanner();

  for (const file of files) {
    const dotIndex = file.name.lastIndexOf(".");
    const ext = dotIndex >= 0 ? file.name.slice(dotIndex).toLowerCase() : "";
    if (!allowedExt.includes(ext)) {
      showBanner(`"${file.name}" is not allowed. Please pick a .txt, .md, or .pdf file.`, true);
      continue;
    }

    if (isDemo()) {
      if (!demoFiles.includes(file.name)) demoFiles.push(file.name);
      renderFiles(demoFiles);
      showBanner(`Demo Mode: added "${file.name}" to the preview list.`);
    } else {
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch(`${getBaseUrl()}/files/upload`, {
          method: "POST",
          body: formData
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
        showBanner(`Uploaded "${file.name}".`);
      } catch (err) {
        showBanner(`Could not upload "${file.name}": ${err.message}`, true);
      }
    }
  }

  if (!isDemo()) await loadFiles();
}

async function deleteFile(filename) {
  hideBanner();
  if (isDemo()) {
    demoFiles = demoFiles.filter(f => f !== filename);
    renderFiles(demoFiles);
    showBanner(`Demo Mode: removed "${filename}".`);
    return;
  }

  try {
    const res = await fetch(`${getBaseUrl()}/files/${encodeURIComponent(filename)}`, {
      method: "DELETE"
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    showBanner(`Removed "${filename}".`);
    await loadFiles();
  } catch (err) {
    showBanner(`Could not remove "${filename}": ${err.message}`, true);
  }
}

async function startAudit() {
  const goal = document.getElementById("goalInput").value.trim();
  if (!goal) return showBanner("Please write what you want to check first.", true);

  const btn = document.getElementById("startBtn");
  btn.disabled = true;
  btn.textContent = "Making checklist...";
  hideBanner();

  try {
    if (isDemo()) {
      await new Promise(r => setTimeout(r, 450));
      currentRunId = "demo-" + Math.random().toString(36).slice(2, 10);
      currentChecklist = [...demoChecklist];
      openApprovalPanel(currentRunId, "awaiting_approval", currentChecklist);
      showBanner("Demo Mode: checklist is ready. Edit items or click Approve.");
    } else {
      const res = await fetch(`${getBaseUrl()}/audit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      const data = await res.json();
      currentRunId = data.run_id;
      currentChecklist = data.interrupt?.proposed_checklist || data.checklist || [];
      openApprovalPanel(currentRunId, data.status || "awaiting_approval", currentChecklist);
      showBanner(`Run ${currentRunId} is saved and waiting for your approval.`);
    }
  } catch (err) {
    showBanner(`Could not start audit: ${err.message}. Check that api.py is running, or turn on Demo Mode.`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Start Audit";
  }
}

function openApprovalPanel(runId, status, items) {
  document.getElementById("metaRunId").textContent = runId;
  document.getElementById("metaStatus").textContent = status;
  document.getElementById("panelApprove").classList.remove("hidden");
  document.getElementById("panelReport").classList.add("hidden");
  renderChecklist(items);
  setActiveStep(2);
}

function renderChecklist(items) {
  const container = document.getElementById("checklistEditor");
  container.innerHTML = "";
  items.forEach((text, i) => {
    const row = document.createElement("div");
    row.className = "checklist-item";

    const idx = document.createElement("span");
    idx.className = "idx";
    idx.textContent = `${i + 1}.`;

    const input = document.createElement("input");
    input.type = "text";
    input.value = text;
    input.oninput = (e) => { currentChecklist[i] = e.target.value; };

    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn-icon";
    del.textContent = "×";
    del.title = "Remove item";
    del.onclick = () => {
      currentChecklist.splice(i, 1);
      renderChecklist(currentChecklist);
    };

    row.append(idx, input, del);
    container.appendChild(row);
  });
}

function addChecklistItem() {
  currentChecklist.push("");
  renderChecklist(currentChecklist);
}

async function submitDecision(approved) {
  if (!currentRunId) return;
  const cleaned = currentChecklist.map(s => s.trim()).filter(Boolean);
  if (approved && cleaned.length === 0) {
    return showBanner("Add at least one item before clicking Approve.", true);
  }

  const btn = document.getElementById("approveBtn");
  btn.disabled = true;
  btn.textContent = approved ? "Checking files..." : "Cancelling...";
  hideBanner();

  try {
    if (isDemo()) {
      await new Promise(r => setTimeout(r, 550));
      if (!approved) {
        document.getElementById("panelApprove").classList.add("hidden");
        showBanner(`Run ${currentRunId} cancelled.`);
        setActiveStep(1);
      } else {
        currentReport = demoReport;
        renderReport(currentRunId, "completed", 0, demoReport);
        showBanner("Demo Mode: report is ready.");
      }
    } else {
      const res = await fetch(`${getBaseUrl()}/audit/${encodeURIComponent(currentRunId)}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approved,
          edited_checklist: approved ? cleaned : null
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
      const data = await res.json();
      if (!approved || data.status === "cancelled") {
        document.getElementById("panelApprove").classList.add("hidden");
        showBanner(`Run ${currentRunId} cancelled.`);
        setActiveStep(1);
      } else {
        currentReport = data.report;
        renderReport(currentRunId, data.status || "completed", data.retry_count ?? 0, data.report);
        showBanner(`Run ${currentRunId} finished.`);
      }
    }
  } catch (err) {
    showBanner(`Could not finish audit: ${err.message}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = "Approve & Run Audit";
  }
}

async function loadExistingRun() {
  const id = document.getElementById("resumeRunId").value.trim();
  if (!id) return showBanner("Paste a run_id first.", true);
  if (isDemo()) return showBanner("Turn off Demo Mode to load a real saved run.", true);

  try {
    const res = await fetch(`${getBaseUrl()}/audit/${encodeURIComponent(id)}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    const data = await res.json();
    currentRunId = id;
    if (data.status === "completed" && data.report) {
      currentReport = data.report;
      renderReport(id, data.status, data.retry_count ?? 0, data.report);
      showBanner(`Loaded finished run ${id}.`);
    } else {
      currentChecklist = data.checklist || [];
      openApprovalPanel(id, data.status || "awaiting_approval", currentChecklist);
      showBanner(`Loaded paused run ${id}.`);
    }
  } catch (err) {
    showBanner(`Could not load run: ${err.message}`, true);
  }
}

function renderReport(runId, status, retries, report) {
  document.getElementById("reportRunId").textContent = runId;
  document.getElementById("reportStatus").textContent = status;
  document.getElementById("reportRetries").textContent = retries;

  const container = document.getElementById("findingsContainer");
  container.innerHTML = "";

  let passCount = 0;
  let failCount = 0;
  let unclearCount = 0;

  (report?.findings || []).forEach(f => {
    const card = document.createElement("div");
    card.className = "finding-card";

    const badgeClass = ["pass", "fail", "unclear"].includes(f.status) ? f.status : "unclear";
    if (badgeClass === "pass") passCount++;
    else if (badgeClass === "fail") failCount++;
    else unclearCount++;

    card.innerHTML = `
      <div class="finding-head">
        <h3>${escapeHtml(f.check)}</h3>
        <span class="badge ${badgeClass}">${escapeHtml(f.status)}</span>
      </div>
      <div class="source-tag">Source: ${escapeHtml(f.source || "unknown")}</div>
      <div class="quote-box">“${escapeHtml(f.quote || "Not found")}”</div>
      <p class="note">${escapeHtml(f.note || "")}</p>
    `;
    container.appendChild(card);
  });

  document.getElementById("reportSummary").textContent =
    `${passCount} Pass · ${failCount} Fail · ${unclearCount} Unclear`;

  const missingEl = document.getElementById("missingContainer");
  const missing = report?.missing_info || [];
  if (missing.length) {
    missingEl.innerHTML = `<strong>Missing Details</strong><ul>${missing.map(m => `<li>${escapeHtml(m)}</li>`).join("")}</ul>`;
    missingEl.classList.remove("hidden");
  } else {
    missingEl.classList.add("hidden");
  }

  document.getElementById("panelReport").classList.remove("hidden");
  setActiveStep(3);
}

function downloadJson() {
  if (!currentReport) return;
  const blob = new Blob([JSON.stringify({ run_id: currentRunId, report: currentReport }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `audit-report-${currentRunId}.json`;
  a.click();
}

function resetAll() {
  currentRunId = null;
  currentChecklist = [];
  currentReport = null;
  document.getElementById("panelApprove").classList.add("hidden");
  document.getElementById("panelReport").classList.add("hidden");
  hideBanner();
  setActiveStep(1);
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

// File upload events
const dropZone = document.getElementById("dropZone");
const fileInput = document.getElementById("fileInput");

dropZone.addEventListener("click", (e) => {
  if (e.target !== fileInput) fileInput.click();
});

fileInput.addEventListener("change", () => {
  handleFiles(fileInput.files);
  fileInput.value = "";
});

dropZone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropZone.classList.add("dragover");
});

dropZone.addEventListener("dragleave", () => {
  dropZone.classList.remove("dragover");
});

dropZone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropZone.classList.remove("dragover");
  handleFiles(e.dataTransfer.files);
});

document.getElementById("demoToggle").addEventListener("change", () => {
  hideBanner();
  loadFiles();
});

document.getElementById("apiBase").addEventListener("change", () => {
  if (!isDemo()) loadFiles();
});

loadFiles();
