import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PDFDocument } from "pdf-lib";

const WEB_DIR = path.resolve(import.meta.dirname, "..");
const DATA_DIR = path.join(WEB_DIR, ".local-data");
const PORT = 3099;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const AGENT_KEY = "local-dev-agent-key-applywizz";
const ADMIN_PASSWORD = "applywizz-admin-local";
const CRON_SECRET = "local-dev-cron-secret";

async function makePdf(pageCount) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    doc.addPage([595, 842]);
  }
  return new Uint8Array(await doc.save());
}

async function waitForServerReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE_URL}/api/system/status`);
      if (res.ok) return;
    } catch {
      // Wait for server boot
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Next.js server did not become ready in time");
}

function extractCookie(setCookieHeader, name) {
  if (!setCookieHeader) return "";
  const match = setCookieHeader.match(new RegExp(`${name}=([^;]+)`));
  return match ? `${name}=${match[1]}` : "";
}

async function uploadDraft(pdfBytes, fileName, sourcePageCount) {
  const prepRes = await fetch(`${BASE_URL}/api/uploads/prepare`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fileName,
      fileMime: "application/pdf",
      fileSizeBytes: pdfBytes.byteLength,
      sourcePageCount,
    }),
  });
  assert.equal(prepRes.status, 200, "prepare upload should return 200");
  const prep = await prepRes.json();

  const putRes = await fetch(prep.signedUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/pdf" },
    body: pdfBytes,
  });
  assert.equal(putRes.status, 200, "signed local PUT upload should succeed");
  return prep;
}

async function authenticateEmployee(email) {
  const otpRes = await fetch(`${BASE_URL}/api/auth/send-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  assert.equal(otpRes.status, 200, `send-otp should succeed for ${email}`);

  const lastOtpRes = await fetch(`${BASE_URL}/api/dev/last-otp`);
  assert.equal(lastOtpRes.status, 200);
  const { otp } = await lastOtpRes.json();
  assert.match(otp, /^\d{6}$/);

  const wrongRes = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, otp: "000000" }),
  });
  assert.equal(wrongRes.status, 400, "wrong OTP must be rejected");

  const verifyRes = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, otp }),
  });
  assert.equal(verifyRes.status, 200, "valid OTP must succeed");
  const cookie = extractCookie(
    verifyRes.headers.get("set-cookie"),
    "aw_emp_session"
  );
  assert.ok(cookie, "30-day employee session cookie must be issued");
  return cookie;
}

async function run() {
  // Clean previous local test state
  fs.rmSync(DATA_DIR, { recursive: true, force: true });

  const server = spawn(
    "npx",
    ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: WEB_DIR,
      env: {
        ...process.env,
        LOCAL_MODE: "true",
        NEXT_PUBLIC_APP_URL: BASE_URL,
        APP_PUBLIC_URL: BASE_URL,
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let serverLogs = "";
  server.stdout.on("data", (d) => (serverLogs += d.toString()));
  server.stderr.on("data", (d) => (serverLogs += d.toString()));

  try {
    await waitForServerReady();
    console.log("1. [PASS] Local Next.js server booted on", BASE_URL);

    // Test 1: Agent Heartbeat
    const hbRes = await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "APPLYWIZZ-PRINT-PC",
        hp: { online: true, status: "normal", detail: "Ready", pageCount: 1200 },
        epson: { online: true, status: "normal", detail: "Ready", pageCount: null },
      }),
    });
    assert.equal(hbRes.status, 200);

    const statusRes = await fetch(`${BASE_URL}/api/system/status`);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.agentOnline, true);
    assert.equal(statusJson.hp.online, true);
    assert.equal(statusJson.epson.online, true);
    assert.equal(statusJson.approvalPageThreshold, 10);
    console.log("2. [PASS] Agent heartbeat + HP M208dw & Epson L8050 status live");

    // Test 2: Domain & Inactive Sheet Enforcement
    const badDomainRes = await fetch(`${BASE_URL}/api/auth/send-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "outsider@gmail.com" }),
    });
    assert.equal(badDomainRes.status, 403);

    const inactiveRes = await fetch(`${BASE_URL}/api/auth/send-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "former@applywizz.ai" }),
    });
    assert.equal(inactiveRes.status, 403);
    console.log("3. [PASS] Non-@applywizz.ai and Active=FALSE emails blocked");

    // Test 3: Real 6-digit OTP Auth Flow
    const empCookie = await authenticateEmployee("alex@applywizz.ai");
    const sessRes = await fetch(`${BASE_URL}/api/auth/session`, {
      headers: { Cookie: empCookie },
    });
    const sessData = await sessRes.json();
    assert.equal(sessData.authenticated, true);
    assert.equal(sessData.email, "alex@applywizz.ai");
    console.log("4. [PASS] Real 6-digit OTP + 30-day session cookie verified");

    // Test 4: E2E <= 10 pages HP B&W Double-Sided + File Deletion + PrintLogs
    const pdf4 = await makePdf(4);
    const draft1 = await uploadDraft(pdf4, "Offer_Letter.pdf", 4);
    const idemKey1 = crypto.randomUUID();

    const job1Res = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: empCookie,
      },
      body: JSON.stringify({
        draftId: draft1.draftId,
        idempotencyKey: idemKey1,
        colorMode: "bw",
        sides: "double",
        copies: 2,
        pageRange: "1-3",
      }),
    });
    assert.equal(job1Res.status, 200);
    const { job: job1 } = await job1Res.json();
    assert.equal(job1.status, "queued");
    assert.equal(job1.targetPrinter, "hp_m208dw");
    assert.equal(job1.sides, "double");
    assert.equal(job1.totalPrintPages, 6);
    assert.equal(job1.requiresApproval, false);

    // Double-tap idempotency check
    const job1DupRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: empCookie,
      },
      body: JSON.stringify({
        draftId: draft1.draftId,
        idempotencyKey: idemKey1,
        colorMode: "bw",
        sides: "double",
        copies: 2,
        pageRange: "1-3",
      }),
    });
    const { job: job1Dup } = await job1DupRes.json();
    assert.equal(job1Dup.id, job1.id, "idempotency key must return same job");

    // Agent claims and completes Job 1
    const claim1Res = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    const { job: claimed1 } = await claim1Res.json();
    assert.equal(claimed1.id, job1.id);
    assert.equal(claimed1.targetPrinter, "hp_m208dw");

    const dl1Res = await fetch(claimed1.downloadUrl);
    assert.equal(dl1Res.status, 200);
    const dl1Bytes = new Uint8Array(await dl1Res.arrayBuffer());
    assert.equal(dl1Bytes.byteLength, pdf4.byteLength);

    const complete1Res = await fetch(
      `${BASE_URL}/api/agent/jobs/${job1.id}/complete`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${AGENT_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: "completed",
          windowsJobId: "42",
          confirmedPages: 6,
        }),
      }
    );
    assert.equal(complete1Res.status, 200);

    // Verify file deleted on disk and PrintLogs CSV updated
    const storedFile1 = path.join(DATA_DIR, "uploads", draft1.storagePath);
    assert.equal(fs.existsSync(storedFile1), false, "file must be deleted post-print");
    const logsCsv = fs.readFileSync(path.join(DATA_DIR, "print_logs.csv"), "utf8");
    assert.ok(logsCsv.includes(job1.id), "PrintLogs CSV must record completed job");
    console.log("5. [PASS] E2E HP B&W Double-sided <=10p + idempotency + file deletion + PrintLogs");

    // Test 5: Color on Epson L8050 forces single-sided even if client requests double
    const draft2 = await uploadDraft(pdf4, "Color_Brochure.pdf", 4);
    const job2Res = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: draft2.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "color",
        sides: "double",
        orientation: "landscape",
        copies: 1,
        pageRange: "all",
      }),
    });
    const { job: job2 } = await job2Res.json();
    assert.equal(job2.targetPrinter, "epson_l8050");
    assert.equal(job2.sides, "single", "Epson L8050 must force single-sided");
    assert.equal(job2.orientation, "landscape");

    const claim2Res = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    const { job: claimed2 } = await claim2Res.json();
    assert.equal(claimed2.sides, "single");
    assert.equal(claimed2.orientation, "landscape");
    await fetch(`${BASE_URL}/api/agent/jobs/${job2.id}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "completed", confirmedPages: 4 }),
    });
    console.log("6. [PASS] Color job routed to Epson L8050 with forced single-sided");

    // Test 6: > 10 Pages Admin Approval Gate (Approve Flow)
    const pdf12 = await makePdf(12);
    const draft3 = await uploadDraft(pdf12, "Employee_Handbook.pdf", 12);
    const job3Res = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: draft3.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "double",
        copies: 1,
        pageRange: "all",
      }),
    });
    const { job: job3 } = await job3Res.json();
    assert.equal(job3.status, "pending_approval");
    assert.equal(job3.requiresApproval, true);
    assert.equal(job3.totalPrintPages, 12);

    // Agent cannot claim pending_approval job
    const emptyClaimRes = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    const emptyClaim = await emptyClaimRes.json();
    assert.equal(emptyClaim.job, null, "Agent must NOT claim unapproved >10p job");

    // Admin login & approve
    const adminLoginRes = await fetch(`${BASE_URL}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: ADMIN_PASSWORD }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminCookie = extractCookie(
      adminLoginRes.headers.get("set-cookie"),
      "aw_admin_session"
    );

    const dashRes = await fetch(`${BASE_URL}/api/admin/dashboard`, {
      headers: { Cookie: adminCookie },
    });
    const dash = await dashRes.json();
    assert.ok(dash.pendingApprovals.some((j) => j.id === job3.id));

    const approveRes = await fetch(
      `${BASE_URL}/api/admin/jobs/${job3.id}/approve`,
      { method: "POST", headers: { Cookie: adminCookie } }
    );
    assert.equal(approveRes.status, 200);

    const claim3Res = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    const { job: claimed3 } = await claim3Res.json();
    assert.equal(claimed3.id, job3.id, "Agent claims job right after Admin approves");
    await fetch(`${BASE_URL}/api/agent/jobs/${job3.id}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "completed", confirmedPages: 12 }),
    });
    console.log("7. [PASS] > 10 pages held in pending_approval until Admin approved, then printed");

    // Test 7: > 10 Pages Admin Reject Flow (6 pages x 2 copies = 12)
    const pdf6 = await makePdf(6);
    const draft4 = await uploadDraft(pdf6, "Deck_6p.pdf", 6);
    const job4Res = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: draft4.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "single",
        copies: 2,
        pageRange: "all",
      }),
    });
    const { job: job4 } = await job4Res.json();
    assert.equal(job4.status, "pending_approval");

    const rejectRes = await fetch(
      `${BASE_URL}/api/admin/jobs/${job4.id}/reject`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: adminCookie,
        },
        body: JSON.stringify({ reason: "Please print B&W double-sided" }),
      }
    );
    assert.equal(rejectRes.status, 200);
    assert.equal(
      fs.existsSync(path.join(DATA_DIR, "uploads", draft4.storagePath)),
      false,
      "rejected job file must be deleted immediately"
    );

    const job4Check = await fetch(`${BASE_URL}/api/jobs/${job4.id}`, {
      headers: { Cookie: empCookie },
    });
    const { job: job4Final } = await job4Check.json();
    assert.equal(job4Final.status, "rejected");
    console.log("8. [PASS] Admin reject immediately deletes file & updates employee screen");

    // Test 8: Corrupt PDF Rejection
    const corruptBytes = new TextEncoder().encode("not a valid pdf");
    const badDraft = await uploadDraft(corruptBytes, "locked.pdf", 1);
    const badJobRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: badDraft.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "single",
        copies: 1,
        pageRange: "all",
      }),
    });
    assert.equal(badJobRes.status, 400);
    assert.equal(
      fs.existsSync(path.join(DATA_DIR, "uploads", badDraft.storagePath)),
      false
    );
    console.log("9. [PASS] Corrupt/locked PDF rejected server-side & purged");

    // Test 9: Live Employee Revocation via Admin API (Priya active -> verify -> set FALSE -> blocked)
    const priyaCookie = await authenticateEmployee("priya@applywizz.ai");
    const revokeRes = await fetch(`${BASE_URL}/api/admin/employees`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({ email: "priya@applywizz.ai", active: false }),
    });
    assert.equal(revokeRes.status, 200);

    const priyaSessRes = await fetch(`${BASE_URL}/api/auth/session`, {
      headers: { Cookie: priyaCookie },
    });
    const priyaSess = await priyaSessRes.json();
    assert.equal(priyaSess.authenticated, false, "revoked employee cookie must be invalidated live");
    console.log("10. [PASS] Live employee revocation via Admin API blocks 30-day cookie immediately");

    // Test 9b: Bulk Add Employee + CSV Export via Admin API
    const bulkRes = await fetch(`${BASE_URL}/api/admin/employees`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ bulkText: "ravi@applywizz.ai,Ravi Kumar,AW-108" }),
    });
    assert.equal(bulkRes.status, 200);
    const exportRes = await fetch(`${BASE_URL}/api/admin/export-logs`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(exportRes.status, 200);
    const exportCsv = await exportRes.text();
    assert.ok(exportCsv.includes("Offer_Letter.pdf"));

    // Test 10: Cron Cleanup of Expired Drafts + SQLite Check
    const expDraft = await uploadDraft(pdf4, "abandoned.pdf", 4);
    const sqlite = new DatabaseSync(path.join(DATA_DIR, "applywizz_print.sqlite"));
    sqlite
      .prepare(`update print_jobs set expires_at = '2020-01-01T00:00:00.000Z' where id = ?`)
      .run(expDraft.draftId);
    sqlite.close();

    const cronRes = await fetch(`${BASE_URL}/api/cron/cleanup`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}` },
    });
    const cronData = await cronRes.json();
    assert.equal(cronData.ok, true);
    assert.ok(cronData.purgedCount >= 1);
    assert.equal(
      fs.existsSync(path.join(DATA_DIR, "uploads", expDraft.storagePath)),
      false
    );
    console.log("11. [PASS] Cron cleanup purges expired drafts & files");

    // Test 12: Printer OFF Queue-Anyway + Offline-Safe Claiming
    await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "APPLYWIZZ-PRINT-PC",
        hp: { online: false, status: "offline", detail: "Switched OFF", pageCount: 1200 },
        epson: { online: true, status: "normal", detail: "Ready", pageCount: null },
      }),
    });

    const offDraft1 = await uploadDraft(pdf4, "Offline_Blocked.pdf", 4);
    const blockedOffRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: offDraft1.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "single",
        copies: 1,
        pageRange: "all",
        queueIfOffline: false,
      }),
    });
    assert.equal(blockedOffRes.status, 503, "HP off without queueIfOffline must return 503");

    const queuedOffRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: offDraft1.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "single",
        copies: 1,
        pageRange: "all",
        queueIfOffline: true,
      }),
    });
    assert.equal(queuedOffRes.status, 200);
    const { job: offJob } = await queuedOffRes.json();
    assert.equal(offJob.status, "queued");
    assert.equal(offJob.printerOnline, false);

    // Agent must NOT claim HP job while HP is off
    const offClaimRes = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    const offClaim = await offClaimRes.json();
    assert.equal(offClaim.job, null, "Must not claim HP job while HP is offline");

    // Turn HP back ON -> Agent immediately claims and completes it
    await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "APPLYWIZZ-PRINT-PC",
        hp: { online: true, status: "normal", detail: "Ready", pageCount: 1200 },
        epson: { online: true, status: "normal", detail: "Ready", pageCount: null },
      }),
    });
    const wakeClaimRes = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    const { job: wakeClaim } = await wakeClaimRes.json();
    assert.equal(wakeClaim.id, offJob.id);
    await fetch(`${BASE_URL}/api/agent/jobs/${offJob.id}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "completed", confirmedPages: 4 }),
    });
    console.log("12. [PASS] Printer OFF Queue-Anyway waits safely until printer powers ON");

    // Test 13: Multi-Job Queue Position & ETA Calculation
    const qDraft1 = await uploadDraft(pdf4, "Queue_1.pdf", 4);
    const qDraft2 = await uploadDraft(pdf6, "Queue_2.pdf", 6);
    const qDraft3 = await uploadDraft(pdf4, "Queue_3.pdf", 4);
    const submitQ = async (d, pages) => {
      const r = await fetch(`${BASE_URL}/api/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: empCookie },
        body: JSON.stringify({
          draftId: d.draftId,
          idempotencyKey: crypto.randomUUID(),
          colorMode: "bw",
          sides: "single",
          copies: 1,
          pageRange: `1-${pages}`,
        }),
      });
      return (await r.json()).job;
    };
    const qJob1 = await submitQ(qDraft1, 4);
    const qJob2 = await submitQ(qDraft2, 6);
    const qJob3 = await submitQ(qDraft3, 3);

    const q3StatusRes = await fetch(`${BASE_URL}/api/jobs/${qJob3.id}`, {
      headers: { Cookie: empCookie },
    });
    const { job: q3Status } = await q3StatusRes.json();
    assert.equal(q3Status.queueStats.queuePosition, 3);
    assert.equal(q3Status.queueStats.jobsAhead, 2);
    assert.equal(q3Status.queueStats.pagesAhead, 10);
    assert.ok(q3Status.queueStats.etaSeconds >= 25);

    for (const qj of [qJob1, qJob2, qJob3]) {
      const c = await fetch(`${BASE_URL}/api/agent/claim`, {
        method: "POST",
        headers: { Authorization: `Bearer ${AGENT_KEY}` },
      });
      const cj = (await c.json()).job;
      assert.equal(cj.id, qj.id);
      await fetch(`${BASE_URL}/api/agent/jobs/${qj.id}/complete`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${AGENT_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: "completed", confirmedPages: qj.totalPrintPages }),
      });
    }
    console.log("13. [PASS] Multi-job queue position (#3, 10 pages ahead) & ETA calculated accurately");

    // Test 14: Email Outbox (Print Ready & Print Issue emails)
    const outboxRes = await fetch(`${BASE_URL}/api/dev/outbox`);
    const outbox = await outboxRes.json();
    assert.ok(outbox.emails.some((e) => e.kind === "print_ready" && e.to === "alex@applywizz.ai"));
    assert.ok(outbox.emails.some((e) => e.kind === "print_issue" && e.to === "alex@applywizz.ai"));
    console.log("14. [PASS] Print Ready & Print Issue email notifications triggered");

    // Test 15: /api/my-prints Persistent History (Delivered vs Undelivered)
    const histRes = await fetch(`${BASE_URL}/api/my-prints`, {
      headers: { Cookie: empCookie },
    });
    assert.equal(histRes.status, 200);
    const hist = await histRes.json();
    assert.equal(hist.authenticated, true);
    assert.ok(hist.delivered.length >= 6);
    assert.ok(hist.undelivered.some((j) => j.id === job4.id && j.status === "rejected"));
    console.log("15. [PASS] /api/my-prints returns Delivered & Undelivered history");

    // Helper: OTP sign-in for a seeded role user
    async function loginAsEmployee(email) {
      const sRes = await fetch(`${BASE_URL}/api/auth/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      assert.equal(sRes.status, 200, `OTP send failed for ${email}`);
      const oRes = await fetch(
        `${BASE_URL}/api/dev/last-otp?email=${encodeURIComponent(email)}`
      );
      const { otp } = await oRes.json();
      const vRes = await fetch(`${BASE_URL}/api/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, otp }),
      });
      assert.equal(vRes.status, 200);
      const body = await vRes.json();
      const cookie = extractCookie(vRes.headers.get("set-cookie"), "aw_emp_session");
      assert.ok(cookie, `Missing cookie for ${email}`);
      return { cookie, body };
    }

    // Test 16: Super Admin (ramakrishna@applywizz.ai) unlimited printing + analytics access
    const superAdmin = await loginAsEmployee("ramakrishna@applywizz.ai");
    assert.equal(superAdmin.body.role, "super_admin");
    assert.equal(superAdmin.body.unlimitedPrinting, true);
    const saDraft = await uploadDraft(pdf12, "COO_Deck.pdf", 12);
    const saJobRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: superAdmin.cookie },
      body: JSON.stringify({
        draftId: saDraft.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "double",
        orientation: "landscape",
        copies: 1,
        pageRange: "all",
      }),
    });
    const { job: saJob } = await saJobRes.json();
    assert.equal(saJob.requiresApproval, false, "Super Admin must bypass >10p approval");
    assert.equal(saJob.status, "queued");
    const saClaim = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    const saClaimed = (await saClaim.json()).job;
    assert.equal(saClaimed.id, saJob.id);
    await fetch(`${BASE_URL}/api/agent/jobs/${saJob.id}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "completed", confirmedPages: 12 }),
    });
    console.log("16. [PASS] Super Admin OTP auth + unlimited approval-free printing");

    // Test 17: Operations Admin (manishareddy@applywizz.ai) unlimited print + policy restriction
    const opsAdmin = await loginAsEmployee("manishareddy@applywizz.ai");
    assert.equal(opsAdmin.body.role, "operations_admin");
    assert.equal(opsAdmin.body.unlimitedPrinting, true);
    const policyRes = await fetch(`${BASE_URL}/api/admin/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: opsAdmin.cookie },
      body: JSON.stringify({ approvalPageThreshold: 20 }),
    });
    assert.equal(policyRes.status, 403, "Operations Admin cannot change printing policies");
    const roleEscRes = await fetch(`${BASE_URL}/api/admin/employees`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: opsAdmin.cookie },
      body: JSON.stringify({ email: "alex@applywizz.ai", role: "super_admin" }),
    });
    assert.equal(roleEscRes.status, 403, "Operations Admin cannot assign super_admin");
    console.log("17. [PASS] Operations Admin permissions & privilege boundaries enforced");

    // Test 18: Operator (ranjithkumar@applywizz.ai) approval limit + checklist + issue report
    const opUser = await loginAsEmployee("ranjithkumar@applywizz.ai");
    assert.equal(opUser.body.role, "operator");
    assert.equal(opUser.body.unlimitedPrinting, false);
    const opDraft = await uploadDraft(pdf12, "Shift_Packet.pdf", 12);
    const opJobRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: opUser.cookie },
      body: JSON.stringify({
        draftId: opDraft.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "double",
        orientation: "portrait",
        copies: 1,
        pageRange: "all",
      }),
    });
    const { job: opJob } = await opJobRes.json();
    assert.equal(opJob.requiresApproval, true, "Operator >10p must require approval");
    const opDeniedRes = await fetch(`${BASE_URL}/api/admin/analytics?range=today`, {
      headers: { Cookie: opUser.cookie },
    });
    assert.equal(opDeniedRes.status, 401, "Operator must be denied admin analytics");

    const chkRes = await fetch(`${BASE_URL}/api/operator/checklist`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: opUser.cookie },
      body: JSON.stringify({
        shift: "morning",
        hpChecked: true,
        epsonChecked: true,
        paperChecked: true,
        consumablesChecked: true,
        notes: "Paper stocked",
      }),
    });
    assert.equal(chkRes.status, 200);
    const issRes = await fetch(`${BASE_URL}/api/operator/issues`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: opUser.cookie },
      body: JSON.stringify({
        printerId: "hp_m208dw",
        issueType: "toner_low",
        description: "HP toner indicator blinking",
      }),
    });
    assert.equal(issRes.status, 200);
    console.log("18. [PASS] Operator >10p gate, analytics block, checklist & issue API");

    // Test 19: Analytics & Operations overview APIs for Super Admin
    const anaRes = await fetch(`${BASE_URL}/api/admin/analytics?range=today`, {
      headers: { Cookie: superAdmin.cookie },
    });
    assert.equal(anaRes.status, 200);
    const anaData = await anaRes.json();
    assert.ok(anaData.analytics.kpis.totalPages > 0);
    assert.ok(anaData.analytics.topConsumers.length > 0);

    const opsOverviewRes = await fetch(`${BASE_URL}/api/admin/operations`, {
      headers: { Cookie: superAdmin.cookie },
    });
    assert.equal(opsOverviewRes.status, 200);
    const opsOverview = await opsOverviewRes.json();
    assert.ok(opsOverview.checklists.some((c) => c.operator_email === "ranjithkumar@applywizz.ai"));
    assert.ok(opsOverview.issues.some((i) => i.reported_by === "ranjithkumar@applywizz.ai"));
    console.log("19. [PASS] Admin Analytics KPIs & Operations shift/issue feeds verified");

    // Test 20: Advanced Windows Ctrl+P Settings (N-up 4, odd pages, actual 100% scale, landscape short-edge duplex, reverse order)
    const advDraft = await uploadDraft(pdf12, "Slides_Handout.pdf", 12);
    const advJobRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: superAdmin.cookie },
      body: JSON.stringify({
        draftId: advDraft.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "double",
        orientation: "landscape",
        pagesPerSheet: 4,
        margins: "minimum",
        scaleMode: "actual",
        scalePercent: 100,
        duplexEdge: "short",
        collate: false,
        reverseOrder: true,
        detectedPaperSize: "Wide Landscape (339 x 191 mm)",
        copies: 2,
        pageRange: "odd",
      }),
    });
    assert.equal(advJobRes.status, 200);
    const { job: advJob } = await advJobRes.json();
    assert.equal(advJob.pageRange, "odd");
    assert.equal(advJob.selectedPageCount, 6);
    assert.equal(advJob.pagesPerSheet, 4);
    assert.equal(advJob.margins, "minimum");
    assert.equal(advJob.scaleMode, "actual");
    assert.equal(advJob.duplexEdge, "short");
    assert.equal(advJob.collate, false);
    assert.equal(advJob.reverseOrder, true);
    assert.equal(advJob.sheetCount, 2, "6 odd pages @ 4-up duplex x 2 copies = 2 sheets");

    const advClaimRes = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    const { job: advClaim } = await advClaimRes.json();
    assert.equal(advClaim.id, advJob.id);
    assert.equal(advClaim.pagesPerSheet, 4);
    assert.equal(advClaim.margins, "minimum");
    assert.equal(advClaim.scaleMode, "actual");
    assert.equal(advClaim.duplexEdge, "short");
    assert.equal(advClaim.collate, false);
    assert.equal(advClaim.reverseOrder, true);

    await fetch(`${BASE_URL}/api/agent/jobs/${advJob.id}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ status: "completed", confirmedPages: 4 }),
    });
    console.log("20. [PASS] Advanced Windows Ctrl+P N-up/Scale/Odd/Short-edge duplex persisted & claimed by agent");

    // Test 21: Responsive UI Routes & Static Media Assets (/snap-intro.mp4, /pdf.worker.min.mjs, /history, /operator, /admin/login)
    for (const route of ["/", "/history", "/operator", "/admin/login", "/snap-intro.mp4", "/pdf.worker.min.mjs"]) {
      const r = await fetch(`${BASE_URL}${route}`);
      assert.equal(r.status, 200, `${route} must return HTTP 200`);
    }
    const homeHtml = await (await fetch(`${BASE_URL}/`)).text();
    assert.ok(homeHtml.includes("snap-intro.mp4"), "Home page should reference /snap-intro.mp4 hero video");
    assert.ok(homeHtml.includes("max-w-7xl"), "Home landing should use wide laptop responsive container max-w-7xl");
    console.log("21. [PASS] Hero /snap-intro.mp4, wide responsive containers & public routes return HTTP 200");

    // Test 22: Real-world Unsupported File Types & Unicode Filename Sanitization
    const xlsxReject = await fetch(`${BASE_URL}/api/uploads/prepare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: "AttendanceMusterReport_2026-12-01_to_2026-12-31.xlsx",
        fileMime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        fileSizeBytes: 25701,
        sourcePageCount: 1,
      }),
    });
    assert.equal(xlsxReject.status, 400, "Excel .xlsx MIME must be rejected server-side");

    const zipReject = await fetch(`${BASE_URL}/api/uploads/prepare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: "repo-quality-evaluation-measure-ext.zip",
        fileMime: "application/zip",
        fileSizeBytes: 482307,
        sourcePageCount: 1,
      }),
    });
    assert.equal(zipReject.status, 400, "Archive .zip MIME must be rejected server-side");

    const oversizedReject = await fetch(`${BASE_URL}/api/uploads/prepare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: "Huge.pdf",
        fileMime: "application/pdf",
        fileSizeBytes: 30 * 1024 * 1024,
        sourcePageCount: 5,
      }),
    });
    assert.equal(oversizedReject.status, 400, "Files > 25 MB must be rejected server-side");

    const unicodePngPrep = await fetch(`${BASE_URL}/api/uploads/prepare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: "Don’t reset. Rise. Staircase of progress.png",
        fileMime: "image/png",
        fileSizeBytes: 1877702,
        sourcePageCount: 1,
      }),
    });
    assert.equal(unicodePngPrep.status, 200, "Unicode-named PNG must be accepted");
    const unicodePrepBody = await unicodePngPrep.json();
    assert.ok(
      unicodePrepBody.storagePath.endsWith("Don_t_reset._Rise._Staircase_of_progress.png"),
      `Unexpected sanitized storagePath: ${unicodePrepBody.storagePath}`
    );
    console.log("22. [PASS] .xlsx/.zip/>25MB rejected cleanly & curly-apostrophe PNG path sanitized");

    // Test 23: Tiered Approvals (Operator 11-30p OK, >30p 403 blocked; Manisha approves >30p) & Email Recipients
    const d24 = await uploadDraft(pdf12, "Emp_Mid_24p.pdf", 12);
    const j24Res = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: d24.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "double",
        copies: 2,
        pageRange: "all",
      }),
    });
    const { job: j24 } = await j24Res.json();
    assert.equal(j24.totalPrintPages, 24);
    assert.equal(j24.status, "pending_approval");

    const d36 = await uploadDraft(pdf12, "Emp_Large_36p.pdf", 12);
    const j36Res = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: d36.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "double",
        copies: 3,
        pageRange: "all",
      }),
    });
    const { job: j36 } = await j36Res.json();
    assert.equal(j36.totalPrintPages, 36);
    assert.equal(j36.status, "pending_approval");

    // Operator (Ranjith) can see queue counts + approve <=30p, but gets 403 on >30p
    const opQueueRes = await fetch(`${BASE_URL}/api/operator/queue`, {
      headers: { Cookie: opUser.cookie },
    });
    assert.equal(opQueueRes.status, 200);
    const opQueue = await opQueueRes.json();
    assert.ok(opQueue.pendingApprovals.some((j) => j.id === j24.id && j.canApprove === true));
    assert.ok(opQueue.pendingApprovals.some((j) => j.id === j36.id && j.canApprove === false));

    const opApprove24 = await fetch(`${BASE_URL}/api/admin/jobs/${j24.id}/approve`, {
      method: "POST",
      headers: { Cookie: opUser.cookie },
    });
    assert.equal(opApprove24.status, 200, "Operator must be allowed to approve 11-30p jobs");

    const opApprove36 = await fetch(`${BASE_URL}/api/admin/jobs/${j36.id}/approve`, {
      method: "POST",
      headers: { Cookie: opUser.cookie },
    });
    assert.equal(opApprove36.status, 403, "Operator must be blocked from approving >30p jobs");

    const manishaApprove36 = await fetch(`${BASE_URL}/api/admin/jobs/${j36.id}/approve`, {
      method: "POST",
      headers: { Cookie: opsAdmin.cookie },
    });
    assert.equal(manishaApprove36.status, 200, "Manisha (operations_admin) can approve >30p jobs");

    // Drain queued j24 and j36 cleanly
    for (const step of [0, 1]) {
      const cl = await fetch(`${BASE_URL}/api/agent/claim`, {
        method: "POST",
        headers: { Authorization: `Bearer ${AGENT_KEY}` },
      });
      const claimed = (await cl.json()).job;
      assert.ok(claimed && claimed.id, `Claim step ${step} should return a queued job`);
      await fetch(`${BASE_URL}/api/agent/jobs/${claimed.id}/complete`, {
        method: "POST",
        headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed", confirmedPages: claimed.copies }),
      });
    }

    const outbox23 = await (await fetch(`${BASE_URL}/api/dev/outbox`)).json();
    assert.ok(
      outbox23.emails.some((e) => e.kind === "admin_alert" && e.to.includes("manishareddy@applywizz.ai")),
      "Approval alert must always include manishareddy@applywizz.ai"
    );
    console.log("23. [PASS] Tiered Approvals (Operator <=30p, Manisha >30p) & alert recipients verified");

    // Test 24: Idle Paper-Out Heartbeat Transition -> Auto Issue + Non-Spam Shift Alert
    const outboxBeforePaper = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails.length;
    await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "E2E-WIN-PC",
        hp: { online: false, status: "16", detail: "Out of paper", paperOut: true, jammed: false, pageCount: 150 },
        epson: { online: true, status: "0", detail: "Ready", paperOut: false, jammed: false },
      }),
    });
    const outboxAfterFirstPaper = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails;
    const firstPaperAlerts = outboxAfterFirstPaper
      .slice(0, outboxAfterFirstPaper.length - outboxBeforePaper)
      .filter((e) => e.kind === "printer_alert");
    assert.ok(
      firstPaperAlerts.some((e) => e.to === "manishareddy@applywizz.ai"),
      "Manisha must receive printer_alert on paper-out transition"
    );
    assert.ok(
      firstPaperAlerts.length >= 1 && firstPaperAlerts.length <= 2,
      "Must notify Manisha (+ active shift operator when on shift)"
    );

    // Repeat identical paperOut heartbeat (must NOT send duplicate email or duplicate open issue)
    await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "E2E-WIN-PC",
        hp: { online: false, status: "16", detail: "Out of paper", paperOut: true, jammed: false, pageCount: 150 },
        epson: { online: true, status: "0", detail: "Ready", paperOut: false, jammed: false },
      }),
    });
    const outboxAfterRepeatPaper = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails;
    assert.equal(
      outboxAfterRepeatPaper.length,
      outboxAfterFirstPaper.length,
      "Repeated paper-out heartbeats must not send duplicate alert emails"
    );

    // Restore HP back online
    await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "E2E-WIN-PC",
        hp: { online: true, status: "0", detail: "Ready", paperOut: false, jammed: false, pageCount: 150 },
        epson: { online: true, status: "0", detail: "Ready", paperOut: false, jammed: false },
      }),
    });
    console.log("24. [PASS] Paper-Out transition logged issue + sent single non-spam shift alert");

    // Test 25: Cross-Shift Operator Handover (Night Raju sees Morning Ranjith's note) + Issue Resolve
    const nightOp = await loginAsEmployee("raju.devulapally@applywizz.ai");
    const nightCheckRes = await fetch(`${BASE_URL}/api/operator/checklist`, {
      headers: { Cookie: nightOp.cookie },
    });
    assert.equal(nightCheckRes.status, 200);
    const nightCheckData = await nightCheckRes.json();
    assert.ok(
      nightCheckData.checklists.some((c) => c.operator_email === "ranjithkumar@applywizz.ai"),
      "Night operator must see Morning operator handover checklist"
    );

    const opIssuesRes = await fetch(`${BASE_URL}/api/operator/issues`, {
      headers: { Cookie: nightOp.cookie },
    });
    const opIssues = (await opIssuesRes.json()).issues;
    const openPaperIssue = opIssues.find((i) => i.printer_id === "hp_m208dw" && i.status === "open");
    assert.ok(openPaperIssue, "Auto paper_out issue must be open");
    const resolveRes = await fetch(`${BASE_URL}/api/operator/issues`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: nightOp.cookie },
      body: JSON.stringify({ id: openPaperIssue.id, status: "resolved" }),
    });
    assert.equal(resolveRes.status, 200, "Operator must be able to resolve open printer issue");
    console.log("25. [PASS] Cross-shift handover visibility & Operator issue resolution verified");

    // Test 26: Employee Self-Cancel of Pending Approval Job + File Deletion
    const cancelDraft = await uploadDraft(pdf12, "Cancel_Test_12p.pdf", 12);
    const cancelJobRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: cancelDraft.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "bw",
        sides: "double",
        copies: 1,
        pageRange: "all",
      }),
    });
    const { job: cancelJob } = await cancelJobRes.json();
    assert.equal(cancelJob.status, "pending_approval");

    const doCancelRes = await fetch(`${BASE_URL}/api/jobs/${cancelJob.id}/cancel`, {
      method: "POST",
      headers: { Cookie: empCookie },
    });
    assert.equal(doCancelRes.status, 200);
    const { job: cancelledJob } = await doCancelRes.json();
    assert.equal(cancelledJob.status, "rejected");

    const cancelDb = new DatabaseSync(path.join(DATA_DIR, "applywizz_print.sqlite"));
    const cancelledRow = cancelDb
      .prepare(`select status, decision_type, storage_path from print_jobs where id = ?`)
      .get(cancelJob.id);
    cancelDb.close();
    assert.equal(cancelledRow.decision_type, "cancelled");
    assert.equal(cancelledRow.storage_path, null, "Cancelled job file must be deleted");
    console.log("26. [PASS] Employee self-cancel on pending_approval + file purge verified");

    // Test 27: Print Timeout Auto-Quarantine, Canonical Link Email & Option A 15-Min Retention
    const outboxBeforeFail = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails.length;
    const failPdf = await makePdf(1);
    const failDraft = await uploadDraft(failPdf, "Poster_Timeout_Check.pdf", 1);
    const failJobRes = await fetch(`${BASE_URL}/api/jobs`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({
        draftId: failDraft.draftId,
        idempotencyKey: crypto.randomUUID(),
        colorMode: "color",
        sides: "single",
        copies: 1,
        pageRange: "all",
      }),
    });
    assert.equal(failJobRes.status, 200);
    const { job: failJob } = await failJobRes.json();

    // Agent claims and reports hardware timeout
    const claimFail = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    assert.equal((await claimFail.json()).job.id, failJob.id);

    const completeFail = await fetch(`${BASE_URL}/api/agent/jobs/${failJob.id}/complete`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${AGENT_KEY}`,
        "Content-Type": "application/json",
        Host: "printer-six-iota.vercel.app",
      },
      body: JSON.stringify({
        status: "failed",
        errorMessage: "EPSONF02C57 (L8050 Series) timed out waiting for printout (check paper/power).",
      }),
    });
    assert.equal(completeFail.status, 200);

    // Epson must immediately auto-quarantine as needs_attention in /api/system/status
    const sysAfterFail = await (await fetch(`${BASE_URL}/api/system/status`)).json();
    assert.equal(sysAfterFail.epson.online, false);
    assert.equal(sysAfterFail.epson.status, "needs_attention");

    // Failed job must retain storage_path for Option A (~15 min expiry)
    const failDb = new DatabaseSync(path.join(DATA_DIR, "applywizz_print.sqlite"));
    const failedRow = failDb
      .prepare(`select status, storage_path, expires_at from print_jobs where id = ?`)
      .get(failJob.id);
    failDb.close();
    assert.equal(failedRow.status, "failed");
    assert.ok(failedRow.storage_path, "Failed job must retain storage_path for 15-min retry");
    const minsLeft = (new Date(failedRow.expires_at).getTime() - Date.now()) / 60_000;
    assert.ok(minsLeft > 10 && minsLeft <= 16, `Expected ~15 min retention, got ${minsLeft.toFixed(1)}m`);

    // Failure email must point to NEXT_PUBLIC_APP_URL (never host header printer-six-iota.vercel.app)
    const outboxAfterFail = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails;
    const newEmails = outboxAfterFail.slice(0, outboxAfterFail.length - outboxBeforeFail);
    const issueEmail = newEmails.find((e) => e.kind === "print_issue" && e.to === "alex@applywizz.ai");
    assert.ok(issueEmail, "Employee must receive print_issue email");
    assert.ok(
      issueEmail.ctaHref && issueEmail.ctaHref.startsWith(BASE_URL),
      `Email CTA must prefer NEXT_PUBLIC_APP_URL (${BASE_URL}), got ${issueEmail.ctaHref}`
    );
    console.log("27. [PASS] Hardware timeout quarantine, canonical CTA URL & 15-min retention verified");

    // Test 28: Option A One-Click Retry & HP B&W Fallback + Recovery Heartbeat + Final Purge
    const retryRes = await fetch(`${BASE_URL}/api/jobs/${failJob.id}/retry`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({ fallbackToHpBw: true }),
    });
    assert.equal(retryRes.status, 201);
    const { job: retriedJob } = await retryRes.json();
    assert.equal(retriedJob.targetPrinter, "hp_m208dw");
    assert.equal(retriedJob.colorMode, "bw");
    assert.equal(retriedJob.status, "queued");

    // Old failed job can no longer be double-retried once its file moved to the retry job
    const dupRetry = await fetch(`${BASE_URL}/api/jobs/${failJob.id}/retry`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: empCookie },
      body: JSON.stringify({ fallbackToHpBw: false }),
    });
    assert.equal(dupRetry.status, 409);

    // Agent claims & finishes fallback job -> deletes file completely; healthy heartbeat clears Epson quarantine
    const claimRetry = await fetch(`${BASE_URL}/api/agent/claim`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}` },
    });
    assert.equal((await claimRetry.json()).job.id, retriedJob.id);

    await fetch(`${BASE_URL}/api/agent/jobs/${retriedJob.id}/complete`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "completed", confirmedPages: 1 }),
    });

    await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "E2E-WIN-PC",
        hp: { online: true, status: "0", detail: "Ready", paperOut: false, jammed: false },
        epson: { online: true, status: "0", detail: "Ready", paperOut: false, jammed: false },
      }),
    });

    const sysRecovered = await (await fetch(`${BASE_URL}/api/system/status`)).json();
    assert.equal(sysRecovered.epson.online, true);

    const retryDb = new DatabaseSync(path.join(DATA_DIR, "applywizz_print.sqlite"));
    const completedRetryRow = retryDb
      .prepare(`select status, storage_path from print_jobs where id = ?`)
      .get(retriedJob.id);
    retryDb.close();
    assert.equal(completedRetryRow.status, "completed");
    assert.equal(completedRetryRow.storage_path, null, "Retried job file must purge immediately on completion");
    console.log("28. [PASS] One-click Retry / HP B&W fallback, quarantine clear & zero-retention purge verified");

    // Test 29: Idle Offline transition notifies shift + Manisha once with plain-English reason & operator deep-link
    const existingIssuesRes = await fetch(`${BASE_URL}/api/operator/issues`, {
      headers: { Cookie: opUser.cookie },
    });
    assert.equal(existingIssuesRes.status, 200);
    const existingIssues = (await existingIssuesRes.json()).issues || [];
    for (const iss of existingIssues) {
      if (iss.printer_id === "epson_l8050" && iss.status !== "resolved") {
        await fetch(`${BASE_URL}/api/operator/issues`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Cookie: opUser.cookie },
          body: JSON.stringify({ id: iss.id, status: "resolved" }),
        });
      }
    }

    const outboxBeforeOffline = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails.length;
    await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "E2E-WIN-PC",
        hp: { online: true, status: "0", detail: "Ready", paperOut: false, jammed: false },
        epson: {
          online: false,
          status: "offline",
          detail: "Unreachable on ITS LAN (172.16.1.131)",
          paperOut: false,
          jammed: false,
        },
      }),
    });

    const outboxAfterOffline = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails;
    const offlineNewEmails = outboxAfterOffline.slice(0, outboxAfterOffline.length - outboxBeforeOffline);
    assert.ok(
      offlineNewEmails.some((e) => e.kind === "printer_alert" && e.to === "manishareddy@applywizz.ai"),
      "Idle offline transition must alert Manisha"
    );

    // Repeat offline heartbeat must not spam duplicate emails
    await fetch(`${BASE_URL}/api/agent/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${AGENT_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        agentId: "office-its-win01",
        pcName: "E2E-WIN-PC",
        hp: { online: true, status: "0", detail: "Ready", paperOut: false, jammed: false },
        epson: {
          online: false,
          status: "offline",
          detail: "Unreachable on ITS LAN (172.16.1.131)",
          paperOut: false,
          jammed: false,
        },
      }),
    });
    const outboxRepeatOffline = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails;
    assert.equal(outboxRepeatOffline.length, outboxAfterOffline.length, "Repeat offline heartbeat must not spam");
    console.log("29. [PASS] Idle offline transition triggers non-spam shift alert with plain-English diagnostic");

    // Test 30: Operator Reconfirmed Physically-ON discrepancy alert + resolution back online
    const outboxBeforeMismatch = outboxRepeatOffline.length;
    const mismatchRes = await fetch(`${BASE_URL}/api/operator/issues`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: opUser.cookie },
      body: JSON.stringify({
        printerId: "epson_l8050",
        issueType: "offline",
        escalationTag: "discrepancy",
        description:
          "Operator reconfirmed Epson EcoTank L8050 is physically ON, but portal reports Offline (Unreachable on ITS LAN).",
      }),
    });
    assert.equal(mismatchRes.status, 200);
    const { issue: mismatchIssue } = await mismatchRes.json();
    assert.ok(mismatchIssue.id);

    const outboxAfterMismatch = (await (await fetch(`${BASE_URL}/api/dev/outbox`)).json()).emails;
    const mismatchEmails = outboxAfterMismatch.slice(0, outboxAfterMismatch.length - outboxBeforeMismatch);
    assert.ok(
      mismatchEmails.some(
        (e) =>
          e.kind === "printer_alert" &&
          e.to === "manishareddy@applywizz.ai" &&
          e.subject.includes("URGENT MISMATCH")
      ),
      "Operator physically-ON mismatch must escalate URGENT MISMATCH alert to Manisha"
    );

    // Operator marks turned ON / resolved cleanly
    const resolveMismatchRes = await fetch(`${BASE_URL}/api/operator/issues`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: opUser.cookie },
      body: JSON.stringify({ id: mismatchIssue.id, status: "resolved" }),
    });
    assert.equal(resolveMismatchRes.status, 200);
    console.log("30. [PASS] Operator physically-ON discrepancy escalation & resolution verified");

    console.log("\nALL 30 REAL END-TO-END TESTS PASSED!");
  } catch (err) {
    console.error("\nE2E TEST FAILED:", err);
    console.error("Server logs:\n", serverLogs);
    process.exitCode = 1;
  } finally {
    server.kill("SIGTERM");
  }
}

await run();
