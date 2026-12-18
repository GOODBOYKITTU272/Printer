import nodemailer from "nodemailer";
import { Resend } from "resend";
import {
  OPERATIONS_MANAGER_EMAIL,
  OPERATOR_APPROVAL_LIMIT_PAGES,
  PRINTER_LABELS,
} from "@/lib/constants";
import { isLocalMode } from "@/lib/db";
import {
  escapeHtml,
  renderDetailTable,
  renderEmailLayout,
} from "@/lib/email-layout";
import { getTimeBasedPrintMessage } from "@/lib/greetings";
import { recordLocalEmailOutbox, recordLocalOtp } from "@/lib/local-db";
import { getActiveShiftOperator } from "@/lib/reporting-period";
import type { PrinterId, PrintJobRecord } from "@/types/print";

let cachedGraphToken: { token: string; expiresAtMs: number } | null = null;

function hasGraphConfig(): boolean {
  return Boolean(
    process.env.MICROSOFT_TENANT_ID &&
      process.env.MICROSOFT_CLIENT_ID &&
      process.env.MICROSOFT_CLIENT_SECRET
  );
}

async function getMicrosoftGraphToken(): Promise<string> {
  if (
    cachedGraphToken &&
    Date.now() < cachedGraphToken.expiresAtMs - 60_000
  ) {
    return cachedGraphToken.token;
  }

  const tenantId = process.env.MICROSOFT_TENANT_ID!;
  const clientId = process.env.MICROSOFT_CLIENT_ID!;
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET!;

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    scope: "https://graph.microsoft.com/.default",
    grant_type: "client_credentials",
  });

  const res = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params.toString(),
    }
  );

  if (!res.ok) {
    throw new Error(`Microsoft Graph token error (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in?: number;
  };
  const ttlSec = Number(data.expires_in || 3599);
  cachedGraphToken = {
    token: data.access_token,
    expiresAtMs: Date.now() + ttlSec * 1000,
  };
  return data.access_token;
}

async function sendViaMicrosoftGraph(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<void> {
  const sender = process.env.MICROSOFT_SENDER_EMAIL || "noreply@applywizz.ai";
  const token = await getMicrosoftGraphToken();

  const res = await fetch(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(sender)}/sendMail`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          subject: params.subject,
          body: {
            contentType: "HTML",
            content: params.html,
          },
          toRecipients: [
            {
              emailAddress: { address: params.to },
            },
          ],
        },
        saveToSentItems: false,
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `Microsoft Graph sendMail failed (HTTP ${res.status}): ${errText.slice(0, 200)}`
    );
  }
}

function getSmtpTransporter() {
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!user || !pass) return null;

  const host = process.env.SMTP_HOST || "smtp.office365.com";
  const port = Number(process.env.SMTP_PORT || 587);

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    auth: { user, pass },
  });
}

function getResendClient(): Resend | null {
  const key = process.env.RESEND_API_KEY;
  if (!key) return null;
  return new Resend(key);
}

function hasEmailTransport(): boolean {
  return hasGraphConfig() || Boolean(getSmtpTransporter() || getResendClient());
}

function getSenderAddress(): string {
  if (process.env.EMAIL_FROM) return process.env.EMAIL_FROM;
  if (process.env.MICROSOFT_SENDER_EMAIL) {
    return `ApplyWizz Snap <${process.env.MICROSOFT_SENDER_EMAIL}>`;
  }
  if (process.env.SMTP_USER) {
    return `ApplyWizz Snap <${process.env.SMTP_USER}>`;
  }
  return "ApplyWizz Snap <noreply@applywizz.ai>";
}

async function deliverEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<void> {
  if (hasGraphConfig()) {
    await sendViaMicrosoftGraph(params);
    return;
  }

  const from = getSenderAddress();
  const smtp = getSmtpTransporter();
  if (smtp) {
    await smtp.sendMail({
      from,
      to: params.to,
      subject: params.subject,
      html: params.html,
    });
    return;
  }

  const resend = getResendClient();
  if (resend) {
    const { error } = await resend.emails.send({
      from,
      to: params.to,
      subject: params.subject,
      html: params.html,
    });
    if (error) {
      throw new Error(`Resend failed: ${error.message}`);
    }
    return;
  }

  if (process.env.NODE_ENV === "production" && !isLocalMode()) {
    throw new Error(
      "Email transport not configured. Set Microsoft Graph, SMTP, or RESEND_API_KEY."
    );
  }
}

export async function sendOtpEmail(email: string, otp: string): Promise<void> {
  const subject = `${otp} is your ApplyWizz Snap verification code`;
  if (isLocalMode()) {
    recordLocalOtp(email, otp);
    recordLocalEmailOutbox({
      to: email,
      subject,
      kind: "otp",
      sentAt: new Date().toISOString(),
    });
  }

  if (!hasEmailTransport()) {
    if (process.env.NODE_ENV === "production" && !isLocalMode()) {
      throw new Error(
        "Email transport not configured. Set Microsoft Graph or SMTP credentials."
      );
    }
    console.info(`[LOCAL OTP] ${email} => ${otp}`);
    return;
  }

  await deliverEmail({
    to: email,
    subject,
    html: renderEmailLayout({
      badgeLabel: "VERIFICATION",
      badgeBg: "#1e3a5f",
      badgeColor: "#93c5fd",
      headline: "Your 6-digit print code",
      introHtml:
        "Enter this one-time code to verify your <strong>@applywizz.ai</strong> email. Once verified, this device stays remembered for 30 days.",
      detailsHtml: `
        <div style="margin:18px 0;background:#EFFBFF;border:1px solid #bae6fd;color:#1d4ed8;font-size:30px;font-weight:800;letter-spacing:10px;text-align:center;padding:16px 12px;border-radius:12px;font-family:'Consolas','Courier New',monospace;">
          ${escapeHtml(otp)}
        </div>
      `,
      footerNote:
        "Expires in 5 minutes. If you didn't request a print at ApplyWizz, you can safely ignore this email.",
    }),
  });
}

export async function sendPrintReadyEmail(
  job: PrintJobRecord,
  appUrl?: string
): Promise<void> {
  const printerName = PRINTER_LABELS[job.target_printer];
  const greeting = getTimeBasedPrintMessage(
    job.employee_name || job.employee_email,
    printerName
  );
  const subject = greeting.subject;

  const ctaHref = appUrl ? `${appUrl}/history` : undefined;
  if (isLocalMode()) {
    recordLocalEmailOutbox({
      to: job.employee_email,
      subject,
      kind: "print_ready",
      sentAt: new Date().toISOString(),
      ctaHref,
    });
  }

  if (!hasEmailTransport()) return;

  const modeLabel = job.color_mode === "color" ? "Color" : "Black & White";
  const sidesLabel = job.sides === "double" ? "Double-sided" : "Single-sided";

  try {
    await deliverEmail({
      to: job.employee_email,
      subject,
      html: renderEmailLayout({
        badgeLabel: "PRINT READY ✓",
        badgeBg: "#29FE29",
        badgeColor: "#0B1D33",
        headline: greeting.headline,
        introHtml: `${escapeHtml(greeting.message)}`,
        detailsHtml: renderDetailTable([
          ["Document", job.file_name],
          ["Printer", printerName],
          ["Settings", `${modeLabel} • ${sidesLabel}`],
          [
            "Pages Printed",
            `${job.total_print_pages} (${job.copies} ${job.copies === 1 ? "copy" : "copies"})`,
          ],
          ["File Privacy", "Deleted automatically ✓"],
        ]),
        ctaLabel: appUrl ? "View My Prints →" : undefined,
        ctaHref,
        footerNote:
          "For your privacy, your uploaded document was permanently deleted from the server immediately after printing.",
      }),
    });
  } catch (err) {
    console.error("Failed to send print ready email:", err);
  }
}

export async function sendPrintIssueEmail(
  job: PrintJobRecord,
  appUrl?: string
): Promise<void> {
  const isRejected = job.status === "rejected";
  const subject = isRejected
    ? `Print request declined: ${job.file_name}`
    : `Print needs attention: ${job.file_name}`;
  const ctaHref = appUrl ? `${appUrl}/history` : undefined;

  if (isLocalMode()) {
    recordLocalEmailOutbox({
      to: job.employee_email,
      subject,
      kind: "print_issue",
      sentAt: new Date().toISOString(),
      ctaHref,
    });
  }

  if (!hasEmailTransport()) return;

  try {
    await deliverEmail({
      to: job.employee_email,
      subject,
      html: renderEmailLayout({
        badgeLabel: isRejected ? "DECLINED" : "NEEDS ATTENTION",
        badgeBg: "#DC2626",
        badgeColor: "#FFFFFF",
        headline: isRejected
          ? "Print request declined by Admin"
          : "Your print job did not complete",
        introHtml: isRejected
          ? "An office admin declined this print request. You can review the reason below or submit a smaller batch."
          : "The office printer could not finish your job. Review the reason below and click Retry (or switch to HP B&amp;W) within 15 minutes.",
        detailsHtml: renderDetailTable(
          [
            ["Document", job.file_name],
            ["Printer", PRINTER_LABELS[job.target_printer]],
            [
              "Reason",
              job.rejection_reason ||
                job.error_message ||
                "Printer offline or out of paper.",
            ],
          ],
          { highlightLastRowAsError: true }
        ),
        ctaLabel: appUrl
          ? isRejected
            ? "Check My Prints →"
            : "Retry from My Prints →"
          : undefined,
        ctaHref,
        footerNote: isRejected
          ? "For your privacy, your uploaded file was deleted immediately."
          : "For quick recovery, your file stays available for 15 minutes to retry from My Prints, then is permanently deleted.",
      }),
    });
  } catch (err) {
    console.error("Failed to send print issue email:", err);
  }
}

export async function sendAdminApprovalAlert(
  job: PrintJobRecord,
  appUrl: string
): Promise<void> {
  const recipients = new Set<string>([OPERATIONS_MANAGER_EMAIL]);
  const activeShift = getActiveShiftOperator();
  if (
    job.total_print_pages <= OPERATOR_APPROVAL_LIMIT_PAGES &&
    activeShift.email
  ) {
    recipients.add(activeShift.email.toLowerCase());
  }

  const subject = `Approval Needed (${job.total_print_pages} pages): ${job.employee_email}`;
  const isOverOperatorLimit =
    job.total_print_pages > OPERATOR_APPROVAL_LIMIT_PAGES;

  for (const recipient of recipients) {
    if (isLocalMode()) {
      recordLocalEmailOutbox({
        to: recipient,
        subject,
        kind: "admin_alert",
        sentAt: new Date().toISOString(),
      });
    }

    if (!hasEmailTransport()) continue;

    const isOperatorRecipient = recipient !== OPERATIONS_MANAGER_EMAIL;
    const ctaHref = isOperatorRecipient
      ? `${appUrl}/operator`
      : `${appUrl}/admin/approvals`;
    const ctaLabel = isOperatorRecipient
      ? "Review in Operator Console →"
      : "Review in Admin Dashboard →";

    try {
      await deliverEmail({
        to: recipient,
        subject,
        html: renderEmailLayout({
          badgeLabel: isOverOperatorLimit
            ? "MANISHA APPROVAL (>30P)"
            : "APPROVAL NEEDED",
          badgeBg: "#FFDE59",
          badgeColor: "#0B1D33",
          headline: `Large print request (${job.total_print_pages} pages)`,
          introHtml: `<strong>${escapeHtml(job.employee_name || job.employee_email)}</strong> (${escapeHtml(job.employee_email)}) requested a print job above the 10-page instant limit.`,
          detailsHtml: renderDetailTable([
            ["Document", job.file_name],
            [
              "Total Output",
              `${job.total_print_pages} pages (${job.selected_page_count} × ${job.copies})`,
            ],
            ["Printer", PRINTER_LABELS[job.target_printer]],
            [
              "Mode",
              `${job.color_mode === "color" ? "Color" : "Black & White"} • ${job.sides}`,
            ],
          ]),
          ctaLabel,
          ctaHref,
          footerNote: isOverOperatorLimit
            ? "ApplyWizz Snap • Above 30 pages requires Operations Admin / Leadership approval."
            : "ApplyWizz Snap • 11–30 page request can be approved by Shift Operator or Manisha.",
        }),
      });
    } catch (err) {
      console.error(`Failed to send approval alert to ${recipient}:`, err);
    }
  }
}

export async function sendPrinterAlertEmail(params: {
  printerLabel: string;
  printerId?: PrinterId | "general";
  issueType: string;
  detail: string;
  appUrl: string;
  reportedBy?: string;
  escalationTag?: "standard" | "discrepancy";
}): Promise<void> {
  const isDiscrepancy = params.escalationTag === "discrepancy";
  const recipients = new Set<string>([OPERATIONS_MANAGER_EMAIL]);
  const activeShift = getActiveShiftOperator();
  if (!isDiscrepancy && activeShift.email) {
    recipients.add(activeShift.email.toLowerCase());
  }

  const subject = isDiscrepancy
    ? `[URGENT MISMATCH] Printer is ON physically but Portal shows Offline: ${params.printerLabel}`
    : `Printer Attention Needed: ${params.printerLabel} (${params.issueType.replace("_", " ")})`;

  const printerParam = params.printerId ? encodeURIComponent(params.printerId) : "";

  for (const recipient of recipients) {
    const isOperatorRecipient = recipient !== OPERATIONS_MANAGER_EMAIL;
    const operatorQuery = printerParam
      ? `checkPrinter=${printerParam}&email=${encodeURIComponent(recipient)}`
      : `email=${encodeURIComponent(recipient)}`;
    const ctaHref = isOperatorRecipient
      ? `${params.appUrl}/operator?${operatorQuery}&response=off_turned_on`
      : `${params.appUrl}/admin/operations`;
    const secondaryCtaHref =
      isOperatorRecipient && printerParam
        ? `${params.appUrl}/operator?${operatorQuery}&response=physically_on`
        : undefined;

    if (isLocalMode()) {
      recordLocalEmailOutbox({
        to: recipient,
        subject,
        kind: "printer_alert",
        sentAt: new Date().toISOString(),
        ctaHref,
      });
    }

    if (!hasEmailTransport()) continue;

    try {
      await deliverEmail({
        to: recipient,
        subject,
        html: renderEmailLayout({
          badgeLabel: isDiscrepancy ? "PHYSICAL MISMATCH" : "PRINTER ALERT",
          badgeBg: isDiscrepancy ? "#B45309" : "#DC2626",
          badgeColor: "#FFFFFF",
          headline: isDiscrepancy
            ? `${params.printerLabel} shows Offline on portal, but Operator confirmed it is ON`
            : `${params.printerLabel} needs attention`,
          introHtml: isDiscrepancy
            ? "The active shift assistant verified the printer is physically ON, yet ApplyWizz Snap still sees it offline. Please coordinate IT check on DESKTOP-3MHL200 / office Wi-Fi."
            : isOperatorRecipient
              ? `<strong>${escapeHtml(params.printerLabel)}</strong> appears <strong>Offline / not ready</strong>. Check the machine right now: if it is switched OFF, turn it ON; or tap below directly into your account to confirm what you see.`
              : `Please check the office printer right away so queued employee prints do not stall.${activeShift.label ? ` (${escapeHtml(activeShift.label)} notified for active shift.)` : ""}`,
          detailsHtml: renderDetailTable(
            [
              ["Printer", params.printerLabel],
              ["Issue", params.issueType.replace("_", " ")],
              ["Plain-English Reason", params.detail],
              [
                "Reported By",
                params.reportedBy || "Automated Printer Sensor",
              ],
            ],
            { highlightLastRowAsError: isDiscrepancy }
          ),
          ctaLabel: isOperatorRecipient
            ? "Yes, It Was OFF — Turned ON →"
            : "Open Operations Feed →",
          ctaHref,
          secondaryCtaLabel: secondaryCtaHref
            ? "No, It IS ON Physically →"
            : undefined,
          secondaryCtaHref,
          footerNote:
            "ApplyWizz Snap • Automatic shift alert & operator feedback loop for paper-out, offline, jams, or physical mismatches.",
        }),
      });
    } catch (err) {
      console.error(`Failed to send printer alert to ${recipient}:`, err);
    }
  }
}
