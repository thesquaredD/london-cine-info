/** Picturehouse palette from mobile/src/ui/tokens.ts; inline styles work without web fonts. */
export const emailTheme = {
  bg: "#171310",
  panel: "#211b17",
  fg: "#faf7ef",
  muted: "#c4b8a8",
  red: "#8b2434",
  brass: "#c3a771",
  line: "#514335",
  paper: "#fffdf5",
  ink: "#151517",
};
export const escapeEmail = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
export const safeEmailUrl = (value: string) =>
  /^https?:\/\//i.test(value) ? escapeEmail(value) : "";

export function emailFrame(title: string, base: string, content: string, footer: string): string {
  const c = emailTheme;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${escapeEmail(title)}</title></head><body style="margin:0;background:${c.bg};color:${c.fg};font:16px/1.55 Arial,Helvetica,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${c.bg}"><tr><td align="center"><table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;table-layout:fixed"><tr><td bgcolor="${c.red}" style="padding:24px 20px;border-bottom:1px solid ${c.brass}"><a href="${safeEmailUrl(base)}" style="color:${c.paper};text-decoration:none"><img src="${safeEmailUrl(`${base}/email-wordmark.png`)}" width="300" alt="Readograph — London cinema listings" style="display:block;width:300px;max-width:100%;height:auto;border:0;font:20px Arial,Helvetica,sans-serif;color:${c.paper}" /></a></td></tr>${content}<tr><td style="padding:20px;font-size:14px;line-height:1.6;color:${c.muted};border-top:1px solid ${c.line};overflow-wrap:anywhere">${footer}</td></tr></table></td></tr></table></body></html>`;
}
