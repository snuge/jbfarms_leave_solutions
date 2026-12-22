import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

interface OutboxRow {
  id: number;
  to_email: string;
  subject: string;
  body: string;
  status: string;
}

async function deliverRow(
  row: OutboxRow,
  resendKey: string,
  mailFrom: string,
): Promise<{ status: 'sent' | 'dry_run' | 'failed'; provider: string; error: string }> {
  if (!resendKey) {
    return { status: 'dry_run', provider: 'dry-run', error: '' };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: mailFrom,
        to: [row.to_email],
        subject: row.subject,
        text: row.body,
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      return { status: 'failed', provider: 'resend', error: `HTTP ${res.status}: ${text.slice(0, 240)}` };
    }
    return { status: 'sent', provider: 'resend', error: '' };
  } catch (err) {
    return {
      status: 'failed',
      provider: 'resend',
      error: err instanceof Error ? err.message : 'Network error sending email',
    };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS });
  }
  if (req.method !== 'POST') {
    return json({ ok: false, message: 'Method not allowed.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const resendKey = (Deno.env.get('RESEND_API_KEY') || '').trim();
    const mailFrom = (Deno.env.get('MAIL_FROM') || 'JB Farms Leave <leave@jbfarms.ng>').trim();
    const webhookSecret = (Deno.env.get('EMAIL_WEBHOOK_SECRET') || '').trim();

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = await req.json().catch(() => ({}));
    const headerSecret = (req.headers.get('x-webhook-secret') || '').trim();
    const isWebhookCall = Boolean(webhookSecret && headerSecret && headerSecret === webhookSecret);

    if (!isWebhookCall) {
      const authHeader = req.headers.get('Authorization') || '';
      const token = authHeader.replace(/^Bearer\s+/i, '').trim();
      if (!token) {
        return json({ ok: false, message: 'Missing authorization token.' }, 401);
      }
      const { data: userRes, error: authErr } = await admin.auth.getUser(token);
      if (authErr || !userRes?.user) {
        return json({ ok: false, message: 'Invalid or expired session.' }, 401);
      }
      const { data: actor } = await admin
        .from('profiles')
        .select('id, role, is_gm, active')
        .eq('auth_user_id', userRes.user.id)
        .eq('active', true)
        .maybeSingle();

      if (!actor || (!actor.is_gm && actor.role !== 'HR_MANAGER')) {
        return json({ ok: false, message: 'HR Manager or General Manager permission required.' }, 403);
      }
    }

    // Atomically claim queued rows by transitioning status 'queued' -> 'processing'
    // so concurrent DB webhook and manual HR flushes never send duplicate emails.
    let rowsToProcess: OutboxRow[] = [];
    const webhookRecordId = Number(body?.record?.id || 0);
    if (webhookRecordId) {
      const { data } = await admin
        .from('email_outbox')
        .update({ status: 'processing' })
        .eq('id', webhookRecordId)
        .eq('status', 'queued')
        .select('id, to_email, subject, body, status');
      rowsToProcess = (data || []) as OutboxRow[];
    } else {
      // Mode 2: Batch claim up to 25 queued items
      const { data: candidates } = await admin
        .from('email_outbox')
        .select('id')
        .eq('status', 'queued')
        .order('id', { ascending: true })
        .limit(25);
      const ids = ((candidates || []) as Array<{ id: number }>).map((r) => r.id);
      if (ids.length > 0) {
        const { data: claimed } = await admin
          .from('email_outbox')
          .update({ status: 'processing' })
          .in('id', ids)
          .eq('status', 'queued')
          .select('id, to_email, subject, body, status');
        rowsToProcess = (claimed || []) as OutboxRow[];
      }
    }

    let sent = 0;
    let dryRun = 0;
    let failed = 0;

    for (const row of rowsToProcess) {
      const outcome = await deliverRow(row, resendKey, mailFrom);
      await admin
        .from('email_outbox')
        .update({
          status: outcome.status,
          provider: outcome.provider,
          error: outcome.error,
          sent_at: outcome.status === 'sent' || outcome.status === 'dry_run' ? new Date().toISOString() : null,
        })
        .eq('id', row.id);

      if (outcome.status === 'sent') sent++;
      else if (outcome.status === 'dry_run') dryRun++;
      else failed++;
    }

    const mode = resendKey ? 'live (Resend)' : 'dry-run (set RESEND_API_KEY to send real emails)';
    return json({
      ok: true,
      mode,
      processed: rowsToProcess.length,
      sent,
      dryRun,
      failed,
      message:
        rowsToProcess.length === 0
          ? `No queued emails to process (${mode}).`
          : `Processed ${rowsToProcess.length} email(s): ${sent} sent, ${dryRun} dry-run, ${failed} failed.`,
    });
  } catch (err) {
    return json({ ok: false, message: err instanceof Error ? err.message : 'Unexpected email delivery error.' }, 500);
  }
});
