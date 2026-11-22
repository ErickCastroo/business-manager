type InvitationEmail = {
  businessName: string;
  href: string;
  requiresRegistration: boolean;
};

function escapeHtml(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function renderInvitationEmail({
  businessName,
  href,
  requiresRegistration,
}: InvitationEmail) {
  const action = requiresRegistration ? 'Crear cuenta y continuar' : 'Aceptar invitación';
  const instructions = requiresRegistration
    ? 'Regístrate con el correo que recibió este mensaje. Después podrás confirmar la invitación.'
    : 'Usa la cuenta que recibió este mensaje para confirmar la invitación.';
  const heading = 'Te invitaron a unirte a';
  const expiry = 'El enlace vence en 48 horas y se puede usar una sola vez.';
  const unexpected = 'Si no esperabas esta invitación, puedes ignorar este correo.';
  const safeBusinessName = escapeHtml(businessName);
  const safeHref = escapeHtml(href);

  return {
    text: [
      'Business Manager',
      `${heading} ${businessName}.`,
      instructions,
      `${action}: ${href}`,
      expiry,
      unexpected,
    ].join('\n\n'),
    html: `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Invitación a Business Manager</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f5f7fb;font-family:Arial,Helvetica,sans-serif">
    <div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${heading} ${safeBusinessName} en Business Manager.</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f5f7fb">
      <tr>
        <td align="center" style="padding:32px 12px">
          <!--[if mso]><table role="presentation" width="560" align="center"><tr><td><![endif]-->
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:560px;border:1px solid #dbe3ef;border-radius:16px;border-collapse:separate;border-spacing:0">
            <tr>
              <td bgcolor="#101a33" style="padding:20px 24px;border-top:4px solid #3b82f6;border-radius:15px 15px 0 0">
                <table role="presentation" cellspacing="0" cellpadding="0">
                  <tr>
                    <td aria-hidden="true" width="36" height="36" align="center" valign="middle" bgcolor="#1d4ed8" style="border-radius:9px;color:#ffffff;font-size:13px;font-weight:bold">BM</td>
                    <td valign="middle" style="padding-left:11px;color:#ffffff;font-size:17px;font-weight:bold">Business Manager</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:30px 24px">
                <p style="margin:0 0 8px;color:#1d4ed8;font-size:15px;font-weight:bold;line-height:22px">${heading}</p>
                <h1 style="margin:0 0 14px;color:#101a33;font-size:31px;line-height:36px;overflow-wrap:anywhere;word-break:break-word">${safeBusinessName}</h1>
                <p style="margin:0 0 24px;color:#475569;font-size:16px;line-height:25px">${instructions}</p>
                <table role="presentation" cellspacing="0" cellpadding="0">
                  <tr>
                    <td align="center" bgcolor="#1d4ed8" style="border-radius:9px;mso-padding-alt:13px 20px">
                      <a href="${safeHref}" style="display:inline-block;padding:13px 20px;color:#ffffff;font-size:16px;font-weight:bold;line-height:22px;text-decoration:none;mso-padding-alt:0">${action}</a>
                    </td>
                  </tr>
                </table>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:26px">
                  <tr>
                    <td bgcolor="#eff6ff" style="padding:12px 15px;border-radius:9px;color:#1e3a8a;font-size:14px;line-height:21px">${expiry}</td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
          <p style="margin:17px 0 0;max-width:560px;color:#526078;font-size:13px;line-height:20px">${unexpected}</p>
          <!--[if mso]></td></tr></table><![endif]-->
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}
