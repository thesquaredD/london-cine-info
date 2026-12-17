import { SITE_ORIGIN } from "@readograph/core/site";
import { emailFrame, emailTheme, escapeEmail, safeEmailUrl } from "./email-template";

// One email for both sign-in routes: the link for the website, the code for the phone app.
export function signInEmail(link: string, code: string): string {
  return `Readograph — London cinema listings\n\nUse this link to sign in:\n\n${link}\n\nOr open the app and enter this code: ${code.slice(0, 3)} ${code.slice(3)}\n\nBoth expire in 15 minutes. If you did not request this, ignore this email.`;
}

export function signInEmailHtml(link: string, code: string): string {
  const c = emailTheme;
  const base = safeEmailUrl(link) ? new URL(link).origin : SITE_ORIGIN;
  return emailFrame(
    "Sign in to Readograph",
    base,
    `<tr><td style="padding:28px 20px"><h1 style="margin:0 0 12px;font-size:24px;font-weight:500;line-height:1.3">Sign in to Readograph</h1><p style="margin:0 0 20px">Use the link for the website, or enter the code in the phone app.</p><a href="${safeEmailUrl(link)}" style="display:inline-block;background:${c.red};color:${c.paper};border-radius:4px;padding:12px 20px;text-decoration:none;font-size:16px">Sign in to the website &rarr;</a><p style="margin:24px 0 8px;color:${c.muted}">Your code for the app</p><div style="background:${c.paper};color:${c.ink};border-radius:4px;padding:20px 12px;text-align:center;font:40px monospace;letter-spacing:4px;white-space:nowrap">${escapeEmail(`${code.slice(0, 3)} ${code.slice(3)}`)}</div><p style="margin:20px 0 0;color:${c.muted}">The link and code expire in 15 minutes.</p></td></tr>`,
    `<p style="margin:0 0 12px">If you did not request this email, you can ignore it.</p><a href="${safeEmailUrl(`${base}/privacy`)}" style="color:${c.brass}">Privacy</a>`,
  );
}
export async function sendEmail(
  key: string,
  from: string,
  to: string,
  subject: string,
  text: string,
  idempotencyKey: string,
  headers?: Record<string, string>,
  html?: string,
): Promise<void> {
  return sendEmailPayload(
    key,
    {
      from,
      to: [to],
      subject,
      text,
      ...(html ? { html } : {}),
      ...(headers ? { headers } : {}),
    },
    idempotencyKey,
  );
}
export type EmailPayload = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  html?: string;
  headers?: Record<string, string>;
};
export async function sendEmailPayload(
  key: string,
  payload: EmailPayload,
  idempotencyKey: string,
): Promise<void> {
  const result = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  if (!result.ok) {
    const data = (await result.json().catch(() => null)) as { name?: string } | null;
    const codes = [
      "invalid_idempotent_request",
      "concurrent_idempotent_requests",
      "rate_limit_exceeded",
    ];
    const code = codes.includes(data?.name ?? "") ? data!.name! : "unknown";
    throw new EmailDeliveryError(result.status, code);
  }
}

export class EmailDeliveryError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(`Email delivery failed (${status})`);
    this.name = "EmailDeliveryError";
  }
}
