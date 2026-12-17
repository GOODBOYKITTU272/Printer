import nodemailer from "nodemailer";
import { Resend } from "resend";
import { PRINTER_LABELS } from "@/lib/constants";
import { isLocalMode } from "@/lib/db";
import { getTimeBasedPrintMessage } from "@/lib/greetings";
import { recordLocalEmailOutbox, recordLocalOtp } from "@/lib/local-db";
import type { PrintJobRecord } from "@/types/print";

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
    return `Apply Wizz Print <${process.env.MICROSOFT_SENDER_EMAIL}>`;
  }
  if (process.env.SMTP_USER) {
    return `Apply Wizz Print <${process.env.SMTP_USER}>`;
  }
  return "Apply Wizz Print <noreply@applywizz.ai>";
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderDetailTable(rows: Array<[string, string]>): string {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;overflow:hidden;background:#f8fafc;margin:16px 0 20px;">
      ${rows
        .map(
          ([label, value], idx) => `
            <tr>
              <td style="padding:10px 14px;font-size:12px;font-weight:600;color:#64748b;border-bottom:${idx === rows.length - 1 ? "none" : "1px solid #e2e8f0"};width:38%;vertical-align:top;">
                ${escapeHtml(label)}
              </td>
              <td style="padding:10px 14px;font-size:13px;font-weight:600;color:#0f172a;border-bottom:${idx === rows.length - 1 ? "none" : "1px solid #e2e8f0"};text-align:right;word-break:break-word;">
                ${escapeHtml(value)}
              </td>
            </tr>
          `
        )
        .join("")}
    </table>
  `;
}

function renderEmailLayout(params: {
  badgeLabel: string;
  badgeBg: string;
  badgeColor: string;
  headline: string;
  introHtml: string;
  detailsHtml?: string;
  ctaLabel?: string;
  ctaHref?: string;
  footerNote: string;
}): string {
  return `
    <!doctype html>
    <html>
      <head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light only" />
      </head>
      <body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:'Segoe UI',Arial,Helvetica,sans-serif;-webkit-font-smoothing:antialiased;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:#0B1D33;padding:18px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <span style="display:inline-block;background:#1e3a5f;color:#ffffff;font-weight:800;font-size:13px;padding:5px 8px;border-radius:8px;letter-spacing:-0.3px;margin-right:8px;">
                      A<span style="color:#29FE29;">w</span>
                    </span>
                    <span style="color:#ffffff;font-weight:700;font-size:15px;letter-spacing:0.3px;">
                      APPLY WIZZ <span style="color:#29FE29;">PRINT</span>
                    </span>
                  </td>
                  <td style="text-align:right;vertical-align:middle;">
                    <span style="display:inline-block;background:${params.badgeBg};color:${params.badgeColor};font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;letter-spacing:0.4px;">
                      ${escapeHtml(params.badgeLabel)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 24px 24px;color:#0f172a;">
              <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:#0f172a;">
                ${escapeHtml(params.headline)}
              </h1>
              <div style="margin:0;font-size:14px;line-height:1.6;color:#475569;">
                ${params.introHtml}
              </div>
              ${params.detailsHtml || ""}
              ${
                params.ctaLabel && params.ctaHref
                  ? `<div style="margin-top:6px;">
                      <a href="${escapeHtml(params.ctaHref)}" style="display:inline-block;background:#2C76FF;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700;font-size:13px;">
                        ${escapeHtml(params.ctaLabel)}
                      </a>
                    </div>`
                  : ""
              }
              <hr style="border:none;border-top:1px solid #e2e8f0;margin:22px 0 14px;" />
              <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
                ${escapeHtml(params.footerNote)}
              </p>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}

export async function sendOtpEmail(email: string, otp: string): Promise<void> {
  const subject = `${otp} is your Apply Wizz Print verification code`;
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

  if (isLocalMode()) {
    recordLocalEmailOutbox({
      to: job.employee_email,
      subject,
      kind: "print_ready",
      sentAt: new Date().toISOString(),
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
        ctaHref: appUrl ? `${appUrl}/history` : undefined,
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

  if (isLocalMode()) {
    recordLocalEmailOutbox({
      to: job.employee_email,
      subject,
      kind: "print_issue",
      sentAt: new Date().toISOString(),
    });
  }

  if (!hasEmailTransport()) return;

  try {
    await deliverEmail({
      to: job.employee_email,
      subject,
      html: renderEmailLayout({
        badgeLabel: isRejected ? "DECLINED" : "NEEDS ATTENTION",
        badgeBg: "#fee2e2",
        badgeColor: "#b91c1c",
        headline: isRejected
          ? "Print request declined by Admin"
          : "Your print job did not complete",
        introHtml: isRejected
          ? "An office admin declined this print request. You can review the reason below or submit a smaller batch."
          : "The office printer could not finish your job. Check the reason below and retry once ready.",
        detailsHtml: renderDetailTable([
          ["Document", job.file_name],
          ["Printer", PRINTER_LABELS[job.target_printer]],
          [
            "Reason",
            job.rejection_reason ||
              job.error_message ||
              "Printer offline or out of paper.",
          ],
        ]),
        ctaLabel: appUrl ? "Check My Prints →" : undefined,
        ctaHref: appUrl ? `${appUrl}/history` : undefined,
        footerNote:
          "For your privacy, your uploaded file has been removed from the queue.",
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
  const adminEmail = process.env.ADMIN_ALERT_EMAIL;
  if (isLocalMode()) {
    recordLocalEmailOutbox({
      to: adminEmail || "admin@applywizz.ai",
      subject: `Approval Needed (${job.total_print_pages} pages): ${job.employee_email}`,
      kind: "admin_alert",
      sentAt: new Date().toISOString(),
    });
  }

  if (!adminEmail || !hasEmailTransport()) return;

  try {
    await deliverEmail({
      to: adminEmail,
      subject: `Approval Needed (${job.total_print_pages} pages): ${job.employee_email}`,
      html: renderEmailLayout({
        badgeLabel: "APPROVAL NEEDED",
        badgeBg: "#FFDE59",
        badgeColor: "#0B1D33",
        headline: `Large print request (${job.total_print_pages} pages)`,
        introHtml: `<strong>${escapeHtml(job.employee_name || job.employee_email)}</strong> (${escapeHtml(job.employee_email)}) requested a print job over the 10-page limit.`,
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
        ctaLabel: "Review in Admin Dashboard →",
        ctaHref: `${appUrl}/admin`,
        footerNote:
          "Apply Wizz Print • Large-job approval guardrail (> 10 pages).",
      }),
    });
  } catch (err) {
    console.error("Failed to send admin approval email:", err);
  }
}
