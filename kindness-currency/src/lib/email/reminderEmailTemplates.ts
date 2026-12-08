// The two reminder emails, as inline-styled table HTML (email clients ignore most CSS) plus a plain-text
// twin. Pure functions: no sending here, so the wording can be tested and changed in one place.
// Names are sender-supplied free text, so every name is HTML-escaped before it reaches the markup, and
// the subject is forced onto one line so it can never carry extra headers.

export type ReminderEmailContent = { subject: string; html: string; text: string }
export type ReminderEmailInput = { recipientName: string; senderName: string; giftUrl: string }

/** The gift page link: always /give/[id] with no query parameters. */
export function giftUrlFor(origin: string, setId: string): string {
  return `${origin}/give/${setId}`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

function layout(args: { preheader: string; heading: string; paragraphs: string[]; giftUrl: string }): string {
  const paragraphs = args.paragraphs
    .map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#2C2C2C;">${p}</p>`)
    .join('')

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#FFF8F0;">
    <span style="display:none;max-height:0;overflow:hidden;opacity:0;">${args.preheader}</span>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF8F0;">
      <tr>
        <td align="center" style="padding:28px 16px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:20px;overflow:hidden;font-family:Helvetica,Arial,sans-serif;">
            <tr>
              <td style="background:#1A1A2E;padding:22px 28px;text-align:center;color:#ffffff;">
                <div style="font-size:12px;letter-spacing:0.16em;text-transform:uppercase;opacity:0.8;">Kindness Currency</div>
                <div style="margin-top:8px;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-style:italic;font-weight:bold;">${args.heading}</div>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                ${paragraphs}
                <p style="margin:22px 0;text-align:center;">
                  <a href="${args.giftUrl}" style="display:inline-block;background:#C2185B;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:14px 28px;border-radius:999px;">Open your gift ♥</a>
                </p>
                <p style="margin:0;font-size:12.5px;line-height:1.5;color:#2C2C2C;opacity:0.7;">Button not working? Copy this link into your browser:<br><a href="${args.giftUrl}" style="color:#C2185B;word-break:break-all;">${args.giftUrl}</a></p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px 22px;text-align:center;font-size:11px;color:#2C2C2C;opacity:0.6;">Made with Kindness Currency</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
}

/** The gentle nudge on the recipient's chosen cadence (every 2 weeks, monthly or quarterly). */
export function buildCadenceReminderEmail({ recipientName, senderName, giftUrl }: ReminderEmailInput): ReminderEmailContent {
  const to = escapeHtml(recipientName)
  const from = escapeHtml(senderName)
  return {
    subject: oneLine(`${senderName}'s coupons are still waiting for you`),
    html: layout({
      preheader: `${from} made you something special.`,
      heading: 'Your coupons are still waiting',
      paragraphs: [
        `Hi ${to},`,
        `${from} made you something special on Kindness Currency, and it is still waiting for you. No pressure, just a gentle nudge for when you are ready.`,
      ],
      giftUrl,
    }),
    text: [
      `Hi ${recipientName},`,
      '',
      `${senderName} made you something special on Kindness Currency, and it is still waiting for you. No pressure, just a gentle nudge for when you are ready.`,
      '',
      `Open your gift: ${giftUrl}`,
      '',
      'Made with Kindness Currency',
    ].join('\n'),
  }
}

/** The one-off email at the slot the recipient picked when they banked the gift. */
export function buildBankedReminderEmail({ recipientName, senderName, giftUrl }: ReminderEmailInput): ReminderEmailContent {
  const to = escapeHtml(recipientName)
  const from = escapeHtml(senderName)
  return {
    subject: oneLine(`Your gift from ${senderName} is ready when you are`),
    html: layout({
      preheader: `The time you picked has come.`,
      heading: 'The time you picked has come',
      paragraphs: [
        `Hi ${to},`,
        `You saved ${from}'s coupons for later, and now is the moment you chose. Open your gift whenever you are ready.`,
      ],
      giftUrl,
    }),
    text: [
      `Hi ${recipientName},`,
      '',
      `You saved ${senderName}'s coupons for later, and now is the moment you chose. Open your gift whenever you are ready.`,
      '',
      `Open your gift: ${giftUrl}`,
      '',
      'Made with Kindness Currency',
    ].join('\n'),
  }
}
