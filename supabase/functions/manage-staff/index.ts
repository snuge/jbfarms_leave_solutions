import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_STAFF_PASSWORD = Deno.env.get('DEFAULT_STAFF_PASSWORD') || 'password';
const VALID_ROLES = new Set(['EMPLOYEE', 'SUPERVISOR', 'MANAGER', 'HR_MANAGER', 'HR_OFFICER']);
const VALID_TIERS = new Set([10, 15, 20]);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function normalizeReg(raw: unknown): string {
  return String(raw ?? '').trim().toUpperCase().replace(/\s+/g, '');
}

function isValidReg(reg: string): boolean {
  return /^JB\d{2,6}$/.test(reg);
}

function fallbackAuthEmail(reg: string): string {
  return `${reg.toLowerCase()}@staff.jbfarms.local`;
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
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return json({ ok: false, message: 'Missing authorization token.' }, 401);
    }

    const { data: userRes, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !userRes?.user) {
      return json({ ok: false, message: 'Invalid or expired session.' }, 401);
    }

    const { data: actor, error: actorErr } = await admin
      .from('profiles')
      .select('*')
      .eq('auth_user_id', userRes.user.id)
      .eq('active', true)
      .maybeSingle();

    if (actorErr || !actor) {
      return json({ ok: false, message: 'Active staff profile not found.' }, 403);
    }

    const isOrgAdmin = Boolean(actor.is_gm || actor.role === 'HR_MANAGER' || actor.role === 'HR_OFFICER');
    if (!isOrgAdmin) {
      return json({ ok: false, message: 'HR or General Manager privileges required.' }, 403);
    }

    const body = await req.json();
    const action = String(body?.action || '');
    const year = new Date().getFullYear();

    async function nextRegAndIds() {
      const { data: existing } = await admin.from('profiles').select('id, reg_number, staff_id, auth_email');
      let maxReg = 1000;
      let maxId = 0;
      const usedRegs = new Set<string>();
      const usedAuthEmails = new Set<string>();
      const usedStaffIds = new Set<string>();
      for (const row of existing || []) {
        maxId = Math.max(maxId, Number(row.id) || 0);
        const r = normalizeReg(row.reg_number);
        if (r) {
          usedRegs.add(r);
          const m = /^JB(\d+)$/.exec(r);
          if (m) maxReg = Math.max(maxReg, Number(m[1]));
        }
        if (row.auth_email) usedAuthEmails.add(String(row.auth_email).toLowerCase());
        if (row.staff_id) usedStaffIds.add(String(row.staff_id));
      }
      return {
        nextReg: () => {
          let candidate = `JB${++maxReg}`;
          while (usedRegs.has(candidate)) candidate = `JB${++maxReg}`;
          usedRegs.add(candidate);
          return candidate;
        },
        nextStaffId: () => {
          let n = ++maxId;
          let candidate = `EMP-${String(n).padStart(4, '0')}`;
          while (usedStaffIds.has(candidate)) {
            n++;
            candidate = `EMP-${String(n).padStart(4, '0')}`;
          }
          usedStaffIds.add(candidate);
          return candidate;
        },
        pickAuthEmail: (email: string, reg: string) => {
          const clean = email.trim().toLowerCase();
          if (clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && !usedAuthEmails.has(clean)) {
            usedAuthEmails.add(clean);
            return clean;
          }
          let fb = fallbackAuthEmail(reg);
          let suffix = 1;
          while (usedAuthEmails.has(fb)) {
            fb = `${reg.toLowerCase()}.${suffix++}@staff.jbfarms.local`;
          }
          usedAuthEmails.add(fb);
          return fb;
        },
        usedRegs,
        usedAuthEmails,
        usedStaffIds,
      };
    }

    if (action === 'create') {
      const p = body.payload || {};
      const name = String(p.name || '').trim();
      const email = String(p.email || '').trim().toLowerCase();
      const title = String(p.title || '').trim();
      const dept = String(p.dept || '').trim();
      const role = String(p.role || 'EMPLOYEE');
      const supervisorId = p.supervisorId ? Number(p.supervisorId) : null;
      const gender = ['Female', 'Male', ''].includes(String(p.gender || '')) ? String(p.gender || '') : '';
      const employmentStatus = ['Confirmed', 'Probation', 'Contract', 'Permanent'].includes(String(p.employmentStatus || ''))
        ? String(p.employmentStatus)
        : 'Confirmed';
      const dateJoined = String(p.dateJoined || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
      const annualTier = VALID_TIERS.has(Number(p.annualTier)) ? Number(p.annualTier) : 10;

      if (!name || !title || !dept) {
        return json({ ok: false, message: 'Full name, job title, and department are required.' }, 400);
      }
      if (!VALID_ROLES.has(role)) {
        return json({ ok: false, message: 'Invalid role.' }, 400);
      }

      const seq = await nextRegAndIds();
      let reg = normalizeReg(p.reg_number);
      if (reg) {
        if (!isValidReg(reg)) {
          return json({ ok: false, message: 'Registration number must look like JB1001.' }, 400);
        }
        if (seq.usedRegs.has(reg)) {
          return json({ ok: false, message: `Registration number ${reg} is already in use.` }, 409);
        }
      } else {
        reg = seq.nextReg();
      }

      const staffId = String(p.staffId || '').trim() || seq.nextStaffId();
      const authEmail = seq.pickAuthEmail(email, reg);

      const { data: createdAuth, error: createAuthErr } = await admin.auth.admin.createUser({
        email: authEmail,
        password: DEFAULT_STAFF_PASSWORD,
        email_confirm: true,
        user_metadata: { reg_number: reg, name },
      });
      if (createAuthErr || !createdAuth?.user) {
        return json({ ok: false, message: createAuthErr?.message || 'Could not create auth account.' }, 500);
      }

      const { data: profile, error: insErr } = await admin
        .from('profiles')
        .insert({
          auth_user_id: createdAuth.user.id,
          auth_email: authEmail,
          reg_number: reg,
          staff_id: staffId,
          name,
          email,
          title,
          dept,
          role,
          supervisor_id: supervisorId,
          is_gm: Boolean(p.isGM),
          active: true,
          gender,
          employment_status: employmentStatus,
          date_joined: dateJoined,
          annual_tier: annualTier,
          must_change_password: true,
        })
        .select('*')
        .single();

      if (insErr || !profile) {
        await admin.auth.admin.deleteUser(createdAuth.user.id);
        return json({ ok: false, message: insErr?.message || 'Could not save employee profile.' }, 500);
      }

      const { data: types } = await admin.from('leave_types').select('*').eq('active', true);
      if (types?.length) {
        await admin.from('entitlements').upsert(
          types.map((t) => ({
            user_id: profile.id,
            leave_type_name: t.name,
            year,
            days: t.key === 'annual' || t.name === 'Annual Leave' ? annualTier : t.entitlement,
          })),
          { onConflict: 'user_id,leave_type_name,year' },
        );
      }

      await admin.from('audit_log').insert({
        actor_id: actor.id,
        actor: actor.name,
        action: `Created employee ${name} (${reg})`,
        ref: `profile:${profile.id}`,
        dept,
      });

      return json({ ok: true, id: profile.id, reg_number: reg, message: `Employee created (${reg}).` });
    }

    if (action === 'update') {
      const id = Number(body.id);
      const p = body.payload || {};
      if (!id) return json({ ok: false, message: 'Employee id is required.' }, 400);

      const { data: existing, error: exErr } = await admin.from('profiles').select('*').eq('id', id).maybeSingle();
      if (exErr || !existing) return json({ ok: false, message: 'Employee not found.' }, 404);

      const name = String(p.name ?? existing.name).trim();
      const email = String(p.email ?? existing.email).trim().toLowerCase();
      const title = String(p.title ?? existing.title).trim();
      const dept = String(p.dept ?? existing.dept).trim();
      const role = VALID_ROLES.has(String(p.role)) ? String(p.role) : existing.role;
      const supervisorId = p.supervisorId === '' || p.supervisorId === null ? null : Number(p.supervisorId ?? existing.supervisor_id);
      const gender = ['Female', 'Male', ''].includes(String(p.gender ?? existing.gender)) ? String(p.gender ?? existing.gender) : existing.gender;
      const employmentStatus = ['Confirmed', 'Probation', 'Contract', 'Permanent'].includes(String(p.employmentStatus ?? existing.employment_status))
        ? String(p.employmentStatus ?? existing.employment_status)
        : existing.employment_status;
      const dateJoined = String(p.dateJoined ?? existing.date_joined).slice(0, 10) || existing.date_joined;
      const annualTier = VALID_TIERS.has(Number(p.annualTier)) ? Number(p.annualTier) : existing.annual_tier;
      let reg = existing.reg_number;
      if (p.reg_number) {
        const cleanReg = normalizeReg(p.reg_number);
        if (!isValidReg(cleanReg)) {
          return json({ ok: false, message: 'Registration number must look like JB1001.' }, 400);
        }
        reg = cleanReg;
      }

      const updateFields: Record<string, unknown> = {
        name,
        email,
        title,
        dept,
        role,
        supervisor_id: supervisorId === id ? null : supervisorId,
        gender,
        employment_status: employmentStatus,
        date_joined: dateJoined,
        annual_tier: annualTier,
        reg_number: reg,
      };

      const { error: updErr } = await admin.from('profiles').update(updateFields).eq('id', id);
      if (updErr) {
        return json({ ok: false, message: updErr.message }, 400);
      }

      if (existing.auth_user_id) {
        await admin.auth.admin.updateUserById(existing.auth_user_id, {
          user_metadata: { reg_number: reg, name },
        });
      }

      await admin.from('entitlements').upsert(
        { user_id: id, leave_type_name: 'Annual Leave', year, days: annualTier },
        { onConflict: 'user_id,leave_type_name,year' },
      );

      await admin.from('audit_log').insert({
        actor_id: actor.id,
        actor: actor.name,
        action: `Edited employee ${name}`,
        ref: `profile:${id}`,
        dept,
      });

      return json({ ok: true, message: 'Employee updated.' });
    }

    if (action === 'toggle_active') {
      const id = Number(body.id);
      if (!id) return json({ ok: false, message: 'Employee id is required.' }, 400);
      if (id === actor.id) return json({ ok: false, message: 'You cannot deactivate your own account.' }, 400);

      const { data: target } = await admin.from('profiles').select('*').eq('id', id).maybeSingle();
      if (!target) return json({ ok: false, message: 'Employee not found.' }, 404);

      const nextActive = !target.active;
      const { error: updErr } = await admin.from('profiles').update({ active: nextActive }).eq('id', id);
      if (updErr) return json({ ok: false, message: updErr.message }, 500);

      if (target.auth_user_id) {
        await admin.auth.admin.updateUserById(target.auth_user_id, {
          ban_duration: nextActive ? 'none' : '876000h',
        });
      }

      await admin.from('audit_log').insert({
        actor_id: actor.id,
        actor: actor.name,
        action: `${nextActive ? 'Activated' : 'Deactivated'} employee ${target.name}`,
        ref: `profile:${id}`,
        dept: target.dept,
      });

      return json({ ok: true, active: nextActive, message: `${nextActive ? 'Activated' : 'Deactivated'} ${target.name}.` });
    }

    if (action === 'reset_password') {
      const id = Number(body.id);
      if (!id) return json({ ok: false, message: 'Employee id is required.' }, 400);

      const { data: target } = await admin.from('profiles').select('*').eq('id', id).maybeSingle();
      if (!target || !target.auth_user_id) return json({ ok: false, message: 'Employee auth account not found.' }, 404);

      const { error: pwErr } = await admin.auth.admin.updateUserById(target.auth_user_id, {
        password: DEFAULT_STAFF_PASSWORD,
      });
      if (pwErr) return json({ ok: false, message: pwErr.message }, 500);

      await admin.from('profiles').update({ must_change_password: true }).eq('id', id);
      await admin.from('audit_log').insert({
        actor_id: actor.id,
        actor: actor.name,
        action: `Reset password for ${target.name} (${target.reg_number})`,
        ref: `profile:${id}`,
        dept: target.dept,
      });

      return json({
        ok: true,
        message: `Password reset for ${target.name}. They will be prompted to set a new password on next sign-in.`,
      });
    }

    if (action === 'bulk_import') {
      const rows = Array.isArray(body.rows) ? body.rows : [];
      const createDept = Boolean(body.createDept);

      const { data: existingDepts } = await admin.from('departments').select('name');
      const deptSet = new Set((existingDepts || []).map((d) => d.name));
      const { data: activeTypes } = await admin.from('leave_types').select('*').eq('active', true);
      const seq = await nextRegAndIds();

      let created = 0;
      let updated = 0;
      let skipped = 0;
      const newDepts: string[] = [];
      const rowErrors: string[] = [];

      for (const r of rows) {
        if (r.action === 'skip') {
          skipped++;
          continue;
        }
        if (Array.isArray(r.errors) && r.errors.length) {
          continue;
        }

        const dept = String(r.dept || '').trim();
        if (dept && !deptSet.has(dept)) {
          if (createDept) {
            const { error: dErr } = await admin.from('departments').insert({ name: dept, cc_title: `${dept} Manager` });
            if (!dErr) {
              deptSet.add(dept);
              newDepts.push(dept);
            }
          } else {
            rowErrors.push(`Row ${r.line}: unknown department ${dept}`);
            continue;
          }
        }

        const tier = VALID_TIERS.has(Number(r.tier)) ? Number(r.tier) : 10;

        if (r.action === 'update' && r.matchId) {
          const { error: uErr } = await admin
            .from('profiles')
            .update({
              name: String(r.name || '').trim(),
              email: String(r.email || '').trim().toLowerCase(),
              title: String(r.title || '').trim(),
              dept,
              role: String(r.role || 'EMPLOYEE'),
              supervisor_id: r.supId ? Number(r.supId) : null,
              gender: String(r.gender || ''),
              employment_status: String(r.status || 'Confirmed'),
              date_joined: String(r.joined || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
              annual_tier: tier,
            })
            .eq('id', Number(r.matchId));
          if (uErr) {
            rowErrors.push(`Row ${r.line}: ${uErr.message}`);
            continue;
          }
          await admin.from('entitlements').upsert(
            { user_id: Number(r.matchId), leave_type_name: 'Annual Leave', year, days: tier },
            { onConflict: 'user_id,leave_type_name,year' },
          );
          updated++;
        } else {
          const reg = normalizeReg(r.reg) || seq.nextReg();
          const email = String(r.email || '').trim().toLowerCase();
          const staffId = String(r.staffId || '').trim() || seq.nextStaffId();
          const authEmail = seq.pickAuthEmail(email, reg);

          const { data: ca, error: caErr } = await admin.auth.admin.createUser({
            email: authEmail,
            password: DEFAULT_STAFF_PASSWORD,
            email_confirm: true,
            user_metadata: { reg_number: reg, name: String(r.name || '').trim() },
          });
          if (caErr || !ca?.user) {
            rowErrors.push(`Row ${r.line} (${reg}): ${caErr?.message || 'auth create failed'}`);
            continue;
          }

          const { data: prof, error: pErr } = await admin
            .from('profiles')
            .insert({
              auth_user_id: ca.user.id,
              auth_email: authEmail,
              reg_number: reg,
              staff_id: staffId,
              name: String(r.name || '').trim(),
              email,
              title: String(r.title || '').trim(),
              dept,
              role: String(r.role || 'EMPLOYEE'),
              supervisor_id: r.supId ? Number(r.supId) : null,
              gender: String(r.gender || ''),
              employment_status: String(r.status || 'Confirmed'),
              date_joined: String(r.joined || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
              annual_tier: tier,
              active: true,
              must_change_password: true,
            })
            .select('id')
            .single();

          if (pErr || !prof) {
            await admin.auth.admin.deleteUser(ca.user.id);
            rowErrors.push(`Row ${r.line} (${reg}): ${pErr?.message || 'profile insert failed'}`);
            continue;
          }

          if (activeTypes?.length) {
            await admin.from('entitlements').upsert(
              activeTypes.map((t) => ({
                user_id: prof.id,
                leave_type_name: t.name,
                year,
                days: t.key === 'annual' || t.name === 'Annual Leave' ? tier : t.entitlement,
              })),
              { onConflict: 'user_id,leave_type_name,year' },
            );
          }
          created++;
        }
      }

      const summary = `Bulk import: ${created} created, ${updated} updated, ${skipped} skipped${newDepts.length ? ` (new departments: ${newDepts.join(', ')})` : ''}`;
      await admin.from('audit_log').insert({
        actor_id: actor.id,
        actor: actor.name,
        action: summary,
        ref: 'import',
        dept: actor.dept,
      });

      await admin.from('notifications').insert({
        user_id: actor.id,
        title: 'Import finished',
        body: `${created} created, ${updated} updated, ${skipped} skipped.`,
        at: new Date().toISOString().slice(0, 10),
        read: false,
        link: { view: 'employees' },
        actor: { id: actor.id, name: actor.name, title: actor.title },
      });

      return json({ ok: true, created, updated, skipped, newDepts, errors: rowErrors, message: summary });
    }

    return json({ ok: false, message: `Unknown action: ${action}` }, 400);
  } catch (err) {
    return json({ ok: false, message: err instanceof Error ? err.message : 'Unexpected server error.' }, 500);
  }
});
