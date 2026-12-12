import { sendMail } from './contact.ts';
import type { Env } from './contact.ts';

const approvedPilotDay = '2026-12-13';
const domain = 'carriegabaree.com';
const productionRecipient = 'carrie@carriegabaree.com';
const centralTime = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export async function runContactProbe(
  scheduledTime: number, env: Env,
): Promise<'skipped' | 'accepted-for-delivery' | 'send-failed'> {
  if (env.CONTACT_PROBE_ENABLED !== 'true' || env.ENVIRONMENT !== 'production' ||
      env.PRODUCTION_ENABLED !== 'true' || env.CONTACT_PROBE_PILOT_DAY !== approvedPilotDay ||
      !Number.isFinite(scheduledTime)) return 'skipped';
  // A replayed historical scheduled event cannot send again after the pilot.
  const delay = Date.now() - scheduledTime;
  if (delay < 0 || delay > 10 * 60_000) return 'skipped';
  const parts = Object.fromEntries(centralTime.formatToParts(scheduledTime).map(p => [p.type, p.value]));
  if (parts.hour !== '08' || parts.minute !== '15') return 'skipped';
  const day = [parts.year, parts.month, parts.day].join('-');
  if (day !== approvedPilotDay) return 'skipped';
  // An unexpected environment binding must never send to a different mailbox.
  if (env.CONTACT_TO?.toLowerCase() !== productionRecipient) return 'send-failed';
  const id = `contact-probe-${domain}-${day}`;
  const accepted = await sendMail({
    name: 'Automated delivery test', email: productionRecipient, topic: '',
    message: `Synthetic delivery test only; no reply or action needed. Probe ID: ${id}`,
  }, env, { id, subject: `[TEST] ${domain} contact delivery | ${day}` });
  // Resend's acceptance is NOT inbox receipt; the independent verifier owns that decision.
  return accepted ? 'accepted-for-delivery' : 'send-failed';
}
