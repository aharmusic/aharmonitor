// Beautiful, email-client-safe HTML (table layout, inline CSS, no external images)
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const F = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function emailHtml({ pre = '', accent = '#6c8cff', badge = '', title, intro = '', code, rows, cta, note = '' }) {
  const codeBlock = code ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 6px"><tr><td align="center" style="background:#f4f6ff;border:2px dashed #c4cfff;border-radius:14px;padding:22px 10px">
    <div style="font:700 38px/1 'SF Mono',Menlo,Consolas,monospace;letter-spacing:12px;color:#1b2347;padding-left:12px">${esc(code)}</div>
    <div style="font:13px/1.4 ${F};color:#7a86b3;margin-top:12px">Expires in 10 minutes</div></td></tr></table>` : '';
  const rowsBlock = rows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 4px;border:1px solid #e6eafb;border-radius:12px;border-collapse:separate;overflow:hidden">${rows.map(([k, v], i) =>
    `<tr><td style="padding:11px 16px;font:600 13px ${F};color:#7a86b3;width:34%;${i ? 'border-top:1px solid #e6eafb;' : ''}background:#fafbff">${esc(k)}</td><td style="padding:11px 16px;font:14px ${F};color:#1b2347;${i ? 'border-top:1px solid #e6eafb;' : ''}word-break:break-all">${esc(v)}</td></tr>`).join('')}</table>` : '';
  const ctaBlock = cta ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px auto 4px"><tr><td align="center" bgcolor="${accent}" style="border-radius:12px;background-image:linear-gradient(135deg,${accent},#9b5cff)"><a href="${esc(cta.url)}" style="display:inline-block;padding:14px 30px;font:700 15px ${F};color:#ffffff;text-decoration:none;border-radius:12px">${esc(cta.label)}</a></td></tr></table>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#eef1ff">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(pre)}&#8199;&#847;&#8199;&#847;&#8199;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef1ff"><tr><td align="center" style="padding:32px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td bgcolor="#6c8cff" style="background-image:linear-gradient(135deg,#5b7bff,#9b5cff);border-radius:18px 18px 0 0;padding:22px 28px">
  <table role="presentation" cellpadding="0" cellspacing="0"><tr>
   <td width="42" height="42" align="center" bgcolor="#ffffff" style="background:rgba(255,255,255,.22);border-radius:11px;font:800 22px/42px ${F};color:#ffffff">A</td>
   <td style="padding-left:12px;font:800 20px ${F};color:#ffffff">Ahar <span style="opacity:.85">Monitor</span></td></tr></table></td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:34px 30px 30px;border-radius:0 0 18px 18px;border:1px solid #e1e6fa;border-top:0">
  ${badge ? `<div style="text-align:center;font-size:44px;line-height:1;margin-bottom:14px">${badge}</div>` : ''}
  <h1 style="margin:0 0 10px;text-align:center;font:800 24px/1.25 ${F};color:#1b2347">${esc(title)}</h1>
  <p style="margin:0;text-align:center;font:16px/1.6 ${F};color:#55608c">${esc(intro)}</p>
  ${codeBlock}${rowsBlock}${ctaBlock}
  ${note ? `<p style="margin:26px 0 0;padding-top:18px;border-top:1px solid #eceffc;text-align:center;font:13px/1.6 ${F};color:#8b95bd">${esc(note)}</p>` : ''}
</td></tr>
<tr><td align="center" style="padding:20px 10px 4px;font:12px/1.7 ${F};color:#8b95bd">Ahar Monitor &middot; Website &amp; server monitoring<br>You received this email because of activity on your Ahar Monitor account.</td></tr>
</table></td></tr></table></body></html>`;
}
module.exports = { emailHtml };
