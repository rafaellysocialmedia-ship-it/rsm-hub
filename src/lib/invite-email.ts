const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Convite da equipe com a marca do RSM (Lote 16). */
export function inviteEmail(opts: { inviter: string; roleLabel: string; link: string; logoUrl: string; clients?: string[] }) {
  const subject = "Você foi convidado para o RSM Hub";
  const clients = (opts.clients ?? []).filter(Boolean);
  const clientsLine = clients.length
    ? `Você vai trabalhar com: ${clients.join(", ")}.`
    : "";
  const text = [
    `Olá!`,
    `${opts.inviter} convidou você para entrar no RSM Hub como ${opts.roleLabel}.`,
    clientsLine,
    `Aceite o convite e crie sua senha: ${opts.link}`,
    `O convite vale por 24 horas. Se você não esperava este e-mail, pode ignorar.`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;600&display=swap" rel="stylesheet"><title>${subject}</title></head>
<body style="margin:0;background:#f5f2f8;font-family:Poppins,Arial,Helvetica,sans-serif;color:#1f1b2d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f2f8;padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td align="center" style="background:#42145D;padding:24px">
<img src="${esc(opts.logoUrl)}" alt="RSM" width="56" height="56" style="display:block;border:0;width:56px;height:56px;border-radius:12px;background:#ffffff">
</td></tr>
<tr><td style="padding:28px 28px 8px;font-size:20px;font-weight:600;color:#42145D">Você foi convidado para o RSM Hub</td></tr>
<tr><td style="padding:0 28px;font-size:15px;line-height:1.6">
<p style="margin:0 0 12px"><strong>${esc(opts.inviter)}</strong> convidou você para entrar no RSM Hub como <strong>${esc(opts.roleLabel)}</strong>.</p>
${clientsLine ? `<p style="margin:0 0 12px">${esc(clientsLine)}</p>` : ""}
<p style="margin:0 0 4px">Ao aceitar, você cria sua senha e já entra com o acesso certo.</p>
</td></tr>
<tr><td align="center" style="padding:20px 28px 8px">
<a href="${esc(opts.link)}" style="display:inline-block;background:#42145D;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:14px 32px;border-radius:12px;font-family:Poppins,Arial,Helvetica,sans-serif">Aceitar convite</a>
</td></tr>
<tr><td style="padding:16px 28px 28px;font-size:12px;line-height:1.5;color:#7a7290">
O convite vale por 24 horas. Se o botão não abrir, copie este endereço no navegador:<br>
<a href="${esc(opts.link)}" style="color:#42145D;word-break:break-all">${esc(opts.link)}</a><br><br>
Se você não esperava este e-mail, pode ignorar.
</td></tr>
</table>
<p style="font-size:11px;color:#9a93ad;margin:16px 0 0">RSM Marketing</p>
</td></tr></table></body></html>`;
  return { subject, html, text };
}
