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
    html: `
      <div style="font-family:'Noto Sans',Arial,sans-serif;max-width:460px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;">
        <div style="background:#0B1D33;color:#ffffff;padding:12px 16px;border-radius:12px;margin-bottom:16px;font-weight:700;font-size:15px;">
          APPLY WIZZ <span style="color:#29FE29;">PRINT</span>
        </div>
        <p style="margin:0 0 16px;color:#1E1E1E;font-size:14px;">
          Use this one-time code to verify your <strong>@applywizz.ai</strong> email. Once verified, this phone stays remembered for 30 days.
        </p>
        <div style="background:#EFFBFF;color:#2C76FF;font-size:28px;font-weight:700;letter-spacing:8px;text-align:center;padding:14px;border-radius:12px;font-family:monospace;">
          ${otp}
        </div>
        <p style="margin:16px 0 0;color:#64748b;font-size:12px;">
          Expires in 5 minutes. Ignore this email if you didn't request a print.
        </p>
      </div>
    `,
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

  try {
    await deliverEmail({
      to: job.employee_email,
      subject,
      html: `
        <div style="font-family:'Noto Sans',Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;">
          <div style="background:#0B1D33;color:#ffffff;padding:12px 16px;border-radius:12px;margin-bottom:16px;font-weight:700;font-size:15px;">
            APPLY WIZZ <span style="color:#29FE29;">PRINT</span>
          </div>
          <div style="background:#29FE29;color:#1E1E1E;display:inline-block;padding:4px 10px;border-radius:999px;font-size:12px;font-weight:700;margin-bottom:10px;">
            PRINT READY ✓
          </div>
          <h2 style="margin:0 0 8px;color:#1E1E1E;font-size:18px;">${greeting.headline}</h2>
          <p style="margin:0 0 14px;color:#475569;font-size:14px;">
            ${greeting.message}
          </p>
          <ul style="color:#1E1E1E;font-size:13px;line-height:1.7;padding-left:18px;margin:0 0 16px;">
            <li><strong>File:</strong> ${job.file_name}</li>
            <li><strong>Total Pages Printed:</strong> ${job.total_print_pages} (${job.copies} ${job.copies === 1 ? "copy" : "copies"}, ${job.sides})</li>
            <li><strong>Printer:</strong> ${printerName} (${job.color_mode === "color" ? "Color" : "Black & White"})</li>
          </ul>
          ${appUrl ? `<a href="${appUrl}/history" style="display:inline-block;background:#2C76FF;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:600;font-size:13px;">View My Prints</a>` : ""}
          <p style="margin:14px 0 0;color:#64748b;font-size:12px;">
            Your uploaded file was permanently deleted automatically after printing.
          </p>
        </div>
      `,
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
      html: `
        <div style="font-family:'Noto Sans',Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;">
          <div style="background:#0B1D33;color:#ffffff;padding:12px 16px;border-radius:12px;margin-bottom:16px;font-weight:700;font-size:15px;">
            APPLY WIZZ <span style="color:#FF5C5C;">PRINT</span>
          </div>
          <h2 style="margin:0 0 8px;color:#1E1E1E;font-size:18px;">
            ${isRejected ? "Request declined by Admin" : "Your print job did not complete"}
          </h2>
          <p style="margin:0 0 12px;color:#475569;font-size:14px;">
            <strong>File:</strong> ${job.file_name}<br/>
            <strong>Reason:</strong> ${job.rejection_reason || job.error_message || "Printer offline or out of paper."}
          </p>
          ${appUrl ? `<a href="${appUrl}/history" style="display:inline-block;background:#2C76FF;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:600;font-size:13px;">Check My Prints</a>` : ""}
        </div>
      `,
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
      html: `
        <div style="font-family:'Noto Sans',Arial,sans-serif;max-width:500px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;">
          <h2 style="margin:0 0 8px;color:#1E1E1E;font-size:18px;">Print Approval Needed (&gt; 10 pages)</h2>
          <p style="color:#475569;font-size:14px;margin:0 0 16px;">
            <strong>${job.employee_name || job.employee_email}</strong> (${job.employee_email}) requested a large print job.
          </p>
          <ul style="color:#1E1E1E;font-size:14px;line-height:1.6;padding-left:18px;">
            <li><strong>File:</strong> ${job.file_name}</li>
            <li><strong>Total Output Pages:</strong> ${job.total_print_pages} (${job.selected_page_count} pages × ${job.copies} copies)</li>
            <li><strong>Printer:</strong> ${PRINTER_LABELS[job.target_printer]}</li>
            <li><strong>Mode:</strong> ${job.color_mode === "color" ? "Color" : "Black & White"} (${job.sides})</li>
          </ul>
          <a href="${appUrl}/admin" style="display:inline-block;margin-top:16px;background:#2C76FF;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;font-size:14px;">
            Review in Admin Dashboard
          </a>
        </div>
      `,
    });
  } catch (err) {
    console.error("Failed to send admin approval email:", err);
  }
}
