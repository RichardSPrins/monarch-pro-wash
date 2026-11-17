/**
 * Report delivery through Resend.
 *
 * WHY RESEND AND NOT THE send_email BINDING ALREADY IN wrangler.jsonc.
 * That binding is Cloudflare Email Routing's send path, which can only deliver
 * to addresses verified on the zone. It is fine for the lead notification that
 * goes to the inquiries inbox, and useless for mail to a customer. This sends
 * to arbitrary recipients, so it needs a real transactional sender.
 *
 * The owner is BCC'd on every send, which is the only record that the message
 * actually left: Resend's id is stored on the assessment, but a copy in his own
 * inbox is what he will actually look at.
 */
import { EMAIL_FROM } from "./config";
import type { EmailBody } from "./view";

const RESEND_URL = "https://api.resend.com/emails";

export interface SendResult {
  ok: boolean;
  id?: string;
  error?: string;
}

export async function sendReportEmail(
  apiKey: string,
  to: string,
  replyTo: string,
  body: EmailBody,
): Promise<SendResult> {
  const payload: Record<string, unknown> = {
    from: EMAIL_FROM,
    to: [to],
    subject: body.subject,
    html: body.html,
    text: body.text,
  };
  // Reply-to is config, never hardcoded, and the BCC follows it: the inbox that
  // takes replies is the inbox that should hold the copy.
  if (replyTo) {
    payload.reply_to = replyTo;
    payload.bcc = [replyTo];
  }

  let res: Response;
  try {
    res = await fetch(RESEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (err) {
    return { ok: false, error: (err as Error)?.message ?? "network error" };
  }

  const text = await res.text();
  if (!res.ok) {
    let message = `Resend returned ${res.status}.`;
    try {
      const parsed = JSON.parse(text) as { message?: string; error?: string };
      message = parsed.message ?? parsed.error ?? message;
    } catch {
      /* keep the status line */
    }
    return { ok: false, error: message };
  }

  try {
    return { ok: true, id: (JSON.parse(text) as { id?: string }).id };
  } catch {
    return { ok: true };
  }
}
