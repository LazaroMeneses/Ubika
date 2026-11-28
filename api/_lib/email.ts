import crypto from 'node:crypto';
import { decodeJwtPayload } from './http.js';

export type EmailDeliveryMode = 'resend' | 'supabase_otp';

export function getEmailDeliveryMode(): EmailDeliveryMode {
  return process.env.RESEND_API_KEY?.trim() ? 'resend' : 'supabase_otp';
}

export function generateSixDigitCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function hashVerificationCode(userId: string, code: string): string {
  return crypto
    .createHash('sha256')
    .update(`${userId}:${code.trim()}`)
    .digest('hex');
}

export function timingSafeMatch(expectedHex: string, candidateHex: string): boolean {
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(candidateHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function maskEmail(email: string): string {
  const [localPart, domain] = email.split('@');
  if (!localPart || !domain) return email;
  if (localPart.length <= 2) {
    return `${localPart[0] ?? '*'}***@${domain}`;
  }
  return `${localPart.slice(0, 2)}***@${domain}`;
}

/**
 * Verifies that the caller's Supabase-validated JWT carries an `otp` / `magiclink`
 * authentication method (`amr`) issued at or after the deletion request timestamp.
 * Allows a 10-second clock skew margin.
 */
export function checkRecentOtpVerification(jwt: string, requestCreatedAtIso: string): boolean {
  const payload = decodeJwtPayload(jwt);
  if (!payload || !Array.isArray(payload.amr)) return false;

  const requestUnix = Math.floor(Date.parse(requestCreatedAtIso) / 1000);
  if (!Number.isFinite(requestUnix)) return false;

  return payload.amr.some((entry) => {
    const method = (entry.method ?? '').toLowerCase();
    const ts = typeof entry.timestamp === 'number' ? entry.timestamp : 0;
    return (method === 'otp' || method === 'magiclink') && ts >= requestUnix - 10;
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendDeletionVerificationEmailResend(params: {
  to: string;
  fullName: string;
  code: string;
  verifyUrl: string;
  expiresMinutes: number;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('RESEND_API_KEY no está configurada.');
  }

  const from = process.env.EMAIL_FROM?.trim() || 'UBIKA <onboarding@resend.dev>';
  const safeName = escapeHtml(params.fullName || 'Usuario');
  const safeCode = escapeHtml(params.code);
  const safeUrl = escapeHtml(params.verifyUrl);

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; background:#F8FAFC; padding:32px 16px; color:#101827;">
      <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:16px; padding:28px;">
        <p style="margin:0 0 12px; font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#3B82F6;">
          UBIKA · Seguridad de cuenta
        </p>
        <h1 style="margin:0 0 12px; font-size:20px; font-weight:700; color:#101827;">
          Verifica la eliminación de tu cuenta
        </h1>
        <p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#475569;">
          Hola ${safeName}, recibimos una solicitud para <strong>eliminar permanentemente</strong> tu cuenta de UBIKA.
          Para confirmar que realmente eres tú, ingresa el siguiente código de verificación en <em>Configuración → Cuenta y seguridad</em>:
        </p>
        <div style="background:#F8FAFC; border:1px solid #CBD5E1; border-radius:12px; padding:18px; text-align:center; margin:20px 0;">
          <span style="font-family: 'JetBrains Mono', monospace; font-size:28px; font-weight:700; letter-spacing:0.24em; color:#101827;">
            ${safeCode}
          </span>
        </div>
        <p style="margin:0 0 18px; font-size:13px; color:#64748B;">
          Este código expira en <strong>${params.expiresMinutes} minutos</strong>. Si no solicitaste eliminar tu cuenta, ignora este correo y cambia tu contraseña de inmediato.
        </p>
        <a href="${safeUrl}" style="display:inline-block; background:#101827; color:#F8FAFC; text-decoration:none; font-size:13px; font-weight:600; padding:10px 18px; border-radius:8px;">
          Volver a Cuenta y seguridad
        </a>
        <hr style="border:none; border-top:1px solid #E2E8F0; margin:24px 0 12px;" />
        <p style="margin:0; font-size:11px; color:#9CA3AF;">
          UBIKA — Company Memory Platform (nombre provisional pendiente de validación legal y de marca).
        </p>
      </div>
    </div>
  `;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: `Código de verificación (${params.code}) para eliminar tu cuenta en UBIKA`,
      html,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`No se pudo enviar el correo vía Resend (${response.status}): ${errText.slice(0, 200)}`);
  }
}

export async function sendDeletionCompletedEmailResend(params: {
  to: string;
  fullName: string;
  deletedAtIso: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return false;

  const from = process.env.EMAIL_FROM?.trim() || 'UBIKA <onboarding@resend.dev>';
  const safeName = escapeHtml(params.fullName || 'Usuario');
  const safeEmail = escapeHtml(params.to);
  const safeDate = escapeHtml(params.deletedAtIso);

  const html = `
    <div style="font-family: Inter, Arial, sans-serif; background:#F8FAFC; padding:32px 16px; color:#101827;">
      <div style="max-width:520px; margin:0 auto; background:#FFFFFF; border:1px solid #E2E8F0; border-radius:16px; padding:28px;">
        <p style="margin:0 0 12px; font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#19B89A;">
          UBIKA · Confirmación de eliminación
        </p>
        <h1 style="margin:0 0 12px; font-size:20px; font-weight:700; color:#101827;">
          Tu cuenta ha sido eliminada
        </h1>
        <p style="margin:0 0 14px; font-size:14px; line-height:1.6; color:#475569;">
          Hola ${safeName}, te confirmamos que la cuenta asociada a <strong>${safeEmail}</strong> fue eliminada permanentemente de UBIKA el <code>${safeDate}</code> tras verificar tu correo electrónico.
        </p>
        <p style="margin:0; font-size:13px; line-height:1.6; color:#64748B;">
          Tus credenciales de acceso, perfil personal y organizaciones exclusivas han sido removidos. Los documentos y registros compartidos de organizaciones con otros miembros permanecen bajo gobierno de la organización.
        </p>
      </div>
    </div>
  `;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: 'Confirmación: tu cuenta de UBIKA ha sido eliminada',
        html,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
