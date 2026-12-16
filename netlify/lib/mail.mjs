import nodemailer from "nodemailer";

// ---------- Envoi d'e-mails depuis la boîte Gmail de Maison Aria ----------
// Variables Netlify : GMAIL_USER (adresse Gmail) et GMAIL_APP_PASSWORD (mot de passe d'application Google, 16 lettres)

export const mailReady = () => !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);

export async function sendMail({ to, subject, text, html, replyTo, attachments, headers }) {
  const user = process.env.GMAIL_USER;
  const transport = nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass: String(process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "") },
  });
  await transport.sendMail({ from: `"Maison Aria" <${user}>`, to, subject, text, html, attachments, headers, replyTo: replyTo || user });
}

export const escHtml = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
