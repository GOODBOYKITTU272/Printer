export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Render structured print details table with optional soft-red highlight on the last row (Reason).
 */
export function renderDetailTable(
  rows: Array<[string, string]>,
  options?: { highlightLastRowAsError?: boolean }
): string {
  const highlightLast = Boolean(options?.highlightLastRowAsError);
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #cbd5e1;border-radius:12px;border-collapse:separate;overflow:hidden;background:#f8fafc;margin:16px 0 20px;">
      ${rows
        .map(([label, value], idx) => {
          const isLast = idx === rows.length - 1;
          const isErrorRow = highlightLast && isLast;
          const rowBg = isErrorRow ? "background:#FEF2F2;" : "background:#f8fafc;";
          const labelStyle = isErrorRow
            ? "color:#991B1B;border-left:4px solid #EF4444;"
            : "color:#475569;";
          const valueStyle = isErrorRow ? "color:#991B1B;" : "color:#0f172a;";
          const borderBottom = isLast ? "none" : "1px solid #e2e8f0";

          return `
            <tr style="${rowBg}">
              <td style="padding:11px 14px;font-size:12px;font-weight:700;${labelStyle}${rowBg}border-bottom:${borderBottom};width:36%;vertical-align:top;">
                ${escapeHtml(label)}
              </td>
              <td style="padding:11px 14px;font-size:13px;font-weight:600;${valueStyle}${rowBg}border-bottom:${borderBottom};text-align:right;word-break:break-word;">
                ${escapeHtml(value)}
              </td>
            </tr>
          `;
        })
        .join("")}
    </table>
  `;
}

/**
 * Render ApplyWizz Snap branded HTML email card matching the #0B1220 web palette
 * with high-contrast Outlook Dark Mode-safe badges and clean borders.
 */
export function renderEmailLayout(params: {
  badgeLabel: string;
  badgeBg: string;
  badgeColor: string;
  headline: string;
  introHtml: string;
  detailsHtml?: string;
  ctaLabel?: string;
  ctaHref?: string;
  secondaryCtaLabel?: string;
  secondaryCtaHref?: string;
  footerNote: string;
}): string {
  return `
    <!doctype html>
    <html>
      <head>
        <meta name="color-scheme" content="light only" />
        <meta name="supported-color-schemes" content="light only" />
      </head>
      <body style="margin:0;padding:24px 12px;background:#e2e8f0;font-family:'Segoe UI',Arial,Helvetica,sans-serif;-webkit-font-smoothing:antialiased;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #cbd5e1;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:#0B1220;padding:18px 24px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <span style="display:inline-block;background:#132945;border:1px solid #284B7A;color:#ffffff;font-weight:800;font-size:13px;padding:5px 8px;border-radius:8px;letter-spacing:-0.3px;margin-right:8px;">
                      A<span style="color:#34D399;">w</span>
                    </span>
                    <span style="color:#ffffff;font-weight:700;font-size:15px;letter-spacing:0.2px;">
                      ApplyWizz <span style="color:#34D399;">SNAP</span>
                    </span>
                  </td>
                  <td style="text-align:right;vertical-align:middle;">
                    <span style="display:inline-block;background:${params.badgeBg};color:${params.badgeColor};font-size:11px;font-weight:800;padding:5px 11px;border-radius:999px;letter-spacing:0.4px;border:1px solid rgba(255,255,255,0.2);">
                      ${escapeHtml(params.badgeLabel)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 24px 24px;background:#ffffff;color:#0f172a;">
              <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;font-weight:700;color:#0f172a;">
                ${escapeHtml(params.headline)}
              </h1>
              <div style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
                ${params.introHtml}
              </div>
              ${params.detailsHtml || ""}
              ${
                params.ctaLabel && params.ctaHref
                  ? `<div style="margin-top:6px;">
                      <a href="${escapeHtml(params.ctaHref)}" style="display:inline-block;background:#2563EB;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:700;font-size:13px;margin-right:8px;margin-bottom:8px;">
                        ${escapeHtml(params.ctaLabel)}
                      </a>${
                        params.secondaryCtaLabel && params.secondaryCtaHref
                          ? `<a href="${escapeHtml(params.secondaryCtaHref)}" style="display:inline-block;background:#f8fafc;border:1px solid #cbd5e1;color:#0f172a;text-decoration:none;padding:11px 18px;border-radius:10px;font-weight:700;font-size:13px;margin-bottom:8px;">
                        ${escapeHtml(params.secondaryCtaLabel)}
                      </a>`
                          : ""
                      }
                    </div>`
                  : ""
              }
              <hr style="border:none;border-top:1px solid #e2e8f0;margin:22px 0 14px;" />
              <p style="margin:0;font-size:12px;line-height:1.5;color:#475569;">
                ${escapeHtml(params.footerNote)}
              </p>
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}
