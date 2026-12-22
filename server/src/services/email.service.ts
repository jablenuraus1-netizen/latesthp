import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({ jsonTransport: true });

export async function sendEmail(to: string, subject: string, text: string) {
  const info = await transporter.sendMail({
    from: 'noreply@evercare-hms.local',
    to,
    subject,
    text,
  });
  console.log('[EMAIL DEV PREVIEW]', { to, subject, preview: info.messageId });
  return info;
}
