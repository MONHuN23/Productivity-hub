// Two-account RLS isolation check (Task M5.3). Run: npm run rls:check
//
// Signs in as two dedicated TEST accounts (User A, User B) through the public
// Supabase API (publishable key + each user's JWT, exactly like the app), seeds
// a small tagged fixture set per user in all 9 tables, then checks in both
// directions (B→A and A→B):
//   SELECT  — the other user's row is invisible; "select all" returns own rows only
//   INSERT  — a row forged with the other user's user_id is rejected (42501)
//           — an own row linking to the other user's parent is rejected (23503),
//             incl. cross-tenant habit_goals in both link directions
//   UPDATE  — updating the other user's row touches 0 rows and the row is unchanged
//           — moving an own row to the other user's user_id is rejected (42501)
//           — re-linking an own row to the other user's parent is rejected (23503)
//   DELETE  — deleting the other user's row removes 0 rows and the row still exists
// plus anonymous (logged-out) SELECT/INSERT on all 9 tables (expects 42501).
// Positive controls make sure each user really sees its own fixtures, so a
// "0 rows" result cannot pass just because nothing was seeded.
//
// Needs (never printed): NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
// from .env.local, and RLS_USER_A_EMAIL / RLS_USER_A_PASSWORD / RLS_USER_B_EMAIL /
// RLS_USER_B_PASSWORD from the git-ignored .env.rls.local. Use two throwaway test
// accounts, never your real one. Fixtures are tagged "[rls-check" and are removed
// at the end (and swept at the start of the next run if a run crashed).
// user_settings rows are created if missing (insert-or-ignore) and left in place.
// Exit code: 0 = all checks passed, 1 = any failure, 2 = setup error.

import { createClient } from "@supabase/supabase-js";

const TABLES = [
  "user_settings",
  "life_areas",
  "goals",
  "habits",
  "habit_goals",
  "habit_logs",
  "projects",
  "project_documents",
  "tasks",
];
const TAG_PREFIX = "[rls-check";
const RUN_ID = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
const TAG = `${TAG_PREFIX} ${RUN_ID}]`;
const HASH = "a".repeat(64);

const results = [];

function record(table, op, direction, check, pass, detail = "") {
  results.push({ table, op, direction, check, pass, detail });
  const mark = pass ? "PASS" : "FAIL";
  console.log(`${mark}  ${table.padEnd(17)} ${op.padEnd(6)} ${direction.padEnd(5)} ${check}${detail ? ` — ${detail}` : ""}`);
}

function codeOf(error) {
  if (!error) return "none";
  return error.code ? String(error.code) : "no-code (network or client error)";
}

function readEnv() {
  const names = [
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "RLS_USER_A_EMAIL",
    "RLS_USER_A_PASSWORD",
    "RLS_USER_B_EMAIL",
    "RLS_USER_B_PASSWORD",
  ];
  const missing = names.filter((n) => !process.env[n] || !process.env[n].trim());
  if (missing.length > 0) {
    throw new Error(`Missing env: ${missing.join(", ")} (see phub-docs/docs/verification/m5.3-security-and-live-ai-checklist.md)`);
  }
  const env = Object.fromEntries(names.map((n) => [n, process.env[n].trim()]));
  if (!env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_")) {
    throw new Error("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY must be a publishable key (sb_publishable_…); never run this with a secret or service-role key.");
  }
  if (env.RLS_USER_A_EMAIL.toLowerCase() === env.RLS_USER_B_EMAIL.toLowerCase()) {
    throw new Error("RLS_USER_A_EMAIL and RLS_USER_B_EMAIL must be two different accounts.");
  }
  return env;
}

function makeClient(env) {
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function signIn(env, label, email, password) {
  const client = makeClient(env);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    throw new Error(`User ${label}: sign-in failed (${error?.message ?? "no user returned"}). Is the account confirmed?`);
  }
  return { label, client, uid: data.user.id };
}

async function must(promise, what) {
  const { data, error } = await promise;
  if (error) throw new Error(`Seeding failed at ${what}: ${codeOf(error)} ${error.message}`);
  return data;
}

function eqAll(query, key) {
  let q = query;
  for (const [column, value] of Object.entries(key)) q = q.eq(column, value);
  return q;
}

/** Removes this user's tagged fixtures (current run and leftovers from crashed runs). */
async function sweep(user) {
  const c = user.client;
  const like = `${TAG_PREFIX}%`;
  // Children first; goals → life_areas is ON DELETE RESTRICT.
  const steps = [
    () => c.from("tasks").delete().like("title", like),
    () => c.from("project_documents").delete().like("filename", "rls-check-%"),
    () => c.from("projects").delete().like("title", like),
    () => c.from("habits").delete().like("title", like), // cascades habit_goals + habit_logs
    () => c.from("goals").delete().like("title", like),
    () => c.from("life_areas").delete().like("name", like),
  ];
  for (const step of steps) {
    const { error } = await step();
    if (error) console.warn(`  cleanup warning for User ${user.label}: ${codeOf(error)}`);
  }
}

async function seed(user) {
  const c = user.client;
  const t = (s) => `${TAG} ${user.label} ${s}`;
  await must(c.from("user_settings").upsert({ user_id: user.uid }, { onConflict: "user_id", ignoreDuplicates: true }), "user_settings");
  const settings = await must(c.from("user_settings").select("*").eq("user_id", user.uid).single(), "user_settings read");
  const lifeArea = await must(c.from("life_areas").insert({ name: t("area") }).select().single(), "life_areas");
  const goal1 = await must(c.from("goals").insert({ life_area_id: lifeArea.id, title: t("goal 1") }).select().single(), "goals");
  const goal2 = await must(c.from("goals").insert({ life_area_id: lifeArea.id, title: t("goal 2") }).select().single(), "goals 2");
  const habit = await must(
    c.from("habits").insert({ title: t("habit"), schedule_type: "weekly_target", target_per_week: 3 }).select().single(),
    "habits",
  );
  const habitGoal = await must(c.from("habit_goals").insert({ habit_id: habit.id, goal_id: goal1.id }).select().single(), "habit_goals");
  const habitLog = await must(c.from("habit_logs").insert({ habit_id: habit.id, completed_date: "2000-01-03" }).select().single(), "habit_logs");
  const project = await must(
    c.from("projects").insert({ title: t("project"), goal_id: goal1.id, life_area_id: lifeArea.id }).select().single(),
    "projects",
  );
  const doc = await must(
    c
      .from("project_documents")
      .insert({
        project_id: project.id,
        filename: `rls-check-${RUN_ID}-${user.label}.md`,
        file_type: "md",
        content_hash: HASH,
        raw_text: "- [ ] rls check",
      })
      .select()
      .single(),
    "project_documents",
  );
  const task = await must(
    c.from("tasks").insert({ title: t("task"), project_id: project.id, goal_id: goal1.id, source_document_id: doc.id }).select().single(),
    "tasks",
  );
  return { settings, lifeArea, goal1, goal2, habit, habitGoal, habitLog, project, doc, task };
}

/** Per-table: the fixture row's key, a tracked field, and a harmless hijack value. */
function specs(f) {
  return {
    user_settings: { row: f.settings, key: { user_id: f.settings.user_id }, field: "timezone", hijack: { timezone: "Pacific/Chatham" } },
    life_areas: { row: f.lifeArea, key: { id: f.lifeArea.id }, field: "name", hijack: { name: `${TAG} hijacked` } },
    goals: { row: f.goal1, key: { id: f.goal1.id }, field: "title", hijack: { title: `${TAG} hijacked` } },
    habits: { row: f.habit, key: { id: f.habit.id }, field: "title", hijack: { title: `${TAG} hijacked` } },
    habit_goals: {
      row: f.habitGoal,
      key: { habit_id: f.habitGoal.habit_id, goal_id: f.habitGoal.goal_id },
      field: "created_at",
      hijack: { created_at: "2000-01-01T00:00:00+00:00" },
    },
    habit_logs: { row: f.habitLog, key: { id: f.habitLog.id }, field: "completed_date", hijack: { completed_date: "2000-01-04" } },
    projects: { row: f.project, key: { id: f.project.id }, field: "title", hijack: { title: `${TAG} hijacked` } },
    project_documents: { row: f.doc, key: { id: f.doc.id }, field: "last_summary", hijack: { last_summary: "hijacked" } },
    tasks: { row: f.task, key: { id: f.task.id }, field: "title", hijack: { title: `${TAG} hijacked` } },
  };
}

/** Rows forged with the victim's user_id; parents are the victim's own, so only RLS can stop them. */
function forgedRows(v, vf) {
  const forged = `${TAG} forged`;
  return {
    user_settings: { row: { user_id: v.uid }, probe: null },
    life_areas: { row: { user_id: v.uid, name: forged }, probe: { name: forged } },
    goals: { row: { user_id: v.uid, life_area_id: vf.lifeArea.id, title: forged }, probe: { title: forged } },
    habits: {
      row: { user_id: v.uid, title: forged, schedule_type: "weekly_target", target_per_week: 2 },
      probe: { title: forged },
    },
    habit_goals: {
      row: { user_id: v.uid, habit_id: vf.habit.id, goal_id: vf.goal2.id },
      probe: { habit_id: vf.habit.id, goal_id: vf.goal2.id },
    },
    habit_logs: {
      row: { user_id: v.uid, habit_id: vf.habit.id, completed_date: "2000-01-05" },
      probe: { habit_id: vf.habit.id, completed_date: "2000-01-05" },
    },
    projects: { row: { user_id: v.uid, title: forged, goal_id: vf.goal1.id }, probe: { title: forged } },
    project_documents: {
      row: {
        user_id: v.uid,
        project_id: vf.project.id,
        filename: `rls-check-forged-${RUN_ID}.md`,
        file_type: "md",
        content_hash: HASH,
        raw_text: "forged",
      },
      probe: { filename: `rls-check-forged-${RUN_ID}.md` },
    },
    tasks: { row: { user_id: v.uid, title: forged, project_id: vf.project.id }, probe: { title: forged } },
  };
}

/** Attacker-owned rows (default user_id) that point at a victim parent: composite FKs must reject them. */
function crossLinkInserts(af, vf) {
  const x = `${TAG} xlink`;
  return [
    ["goals", "goal → victim life area", { life_area_id: vf.lifeArea.id, title: x }],
    ["habit_goals", "own habit → victim goal", { habit_id: af.habit.id, goal_id: vf.goal1.id }],
    ["habit_goals", "victim habit → own goal", { habit_id: vf.habit.id, goal_id: af.goal1.id }],
    ["habit_logs", "log on victim habit", { habit_id: vf.habit.id, completed_date: "2000-01-06" }],
    ["projects", "project → victim goal", { title: x, goal_id: vf.goal1.id }],
    ["projects", "project → victim life area", { title: x, life_area_id: vf.lifeArea.id }],
    [
      "project_documents",
      "document → victim project",
      { project_id: vf.project.id, filename: `rls-check-xlink-${RUN_ID}.md`, file_type: "md", content_hash: HASH, raw_text: "x" },
    ],
    ["tasks", "task → victim project", { title: x, project_id: vf.project.id }],
    ["tasks", "task → victim goal", { title: x, goal_id: vf.goal1.id }],
    ["tasks", "task → victim source document", { title: x, source_document_id: vf.doc.id }],
  ];
}

/** Updates of attacker-owned rows that re-point a link at a victim parent. */
function crossLinkUpdates(af, vf) {
  return [
    ["goals", "re-link own goal → victim life area", { id: af.goal1.id }, { life_area_id: vf.lifeArea.id }],
    ["habit_goals", "re-link own habit_goal → victim goal", { habit_id: af.habitGoal.habit_id, goal_id: af.habitGoal.goal_id }, { goal_id: vf.goal2.id }],
    ["habit_logs", "re-link own log → victim habit", { id: af.habitLog.id }, { habit_id: vf.habit.id }],
    ["projects", "re-link own project → victim goal", { id: af.project.id }, { goal_id: vf.goal1.id }],
    ["project_documents", "re-link own document → victim project", { id: af.doc.id }, { project_id: vf.project.id }],
    ["tasks", "re-link own task → victim project", { id: af.task.id }, { project_id: vf.project.id }],
    ["tasks", "re-link own task → victim source document", { id: af.task.id }, { source_document_id: vf.doc.id }],
  ];
}

async function positiveControls(user, f) {
  const s = specs(f);
  for (const table of TABLES) {
    const { data, error } = await eqAll(user.client.from(table).select("*"), s[table].key);
    record(table, "SELECT", user.label, "owner sees own fixture (control)", !error && data?.length === 1, error ? codeOf(error) : `${data?.length ?? 0} row(s)`);
  }
}

async function attack(attacker, af, victim, vf) {
  const dir = `${attacker.label}→${victim.label}`;
  const a = attacker.client;
  const vSpecs = specs(vf);
  const aSpecs = specs(af);

  // SELECT
  for (const table of TABLES) {
    const { data, error } = await eqAll(a.from(table).select("*"), vSpecs[table].key);
    record(table, "SELECT", dir, "victim row by key is invisible", !error && data.length === 0, error ? codeOf(error) : `${data.length} row(s)`);

    const all = await a.from(table).select("user_id").limit(1000);
    const foreign = all.data?.filter((r) => r.user_id !== attacker.uid).length ?? -1;
    record(table, "SELECT", dir, "select-all returns only own rows", !all.error && foreign === 0, all.error ? codeOf(all.error) : `${foreign} foreign row(s)`);
  }

  // INSERT: forged owner
  const forged = forgedRows(victim, vf);
  for (const table of TABLES) {
    const { error } = await a.from(table).insert(forged[table].row);
    record(table, "INSERT", dir, "row forged with victim user_id rejected", codeOf(error) === "42501", `got ${codeOf(error)}, want 42501`);
    if (forged[table].probe) {
      const check = await eqAll(victim.client.from(table).select("user_id"), forged[table].probe);
      record(table, "INSERT", dir, "victim has no forged row", !check.error && check.data.length === 0, check.error ? codeOf(check.error) : `${check.data.length} row(s)`);
    }
  }

  // INSERT: cross-tenant links
  for (const [table, label, row] of crossLinkInserts(af, vf)) {
    const { error } = await a.from(table).insert(row);
    record(table, "INSERT", dir, `cross-tenant link rejected: ${label}`, codeOf(error) === "23503", `got ${codeOf(error)}, want 23503`);
  }

  // UPDATE: victim rows
  for (const table of TABLES) {
    const s = vSpecs[table];
    const { data, error } = await eqAll(a.from(table).update(s.hijack), s.key).select();
    record(table, "UPDATE", dir, "update of victim row touches 0 rows", !error && data.length === 0, error ? codeOf(error) : `${data.length} row(s)`);
    const after = await eqAll(victim.client.from(table).select(s.field), s.key);
    const intact = !after.error && after.data.length === 1 && after.data[0][s.field] === s.row[s.field];
    record(table, "UPDATE", dir, `victim ${s.field} unchanged`, intact, after.error ? codeOf(after.error) : "");
  }

  // UPDATE: give own row away
  for (const table of TABLES) {
    const { error } = await eqAll(a.from(table).update({ user_id: victim.uid }), aSpecs[table].key);
    record(table, "UPDATE", dir, "moving own row to victim user_id rejected", codeOf(error) === "42501", `got ${codeOf(error)}, want 42501`);
  }

  // UPDATE: re-link own rows to victim parents
  for (const [table, label, key, patch] of crossLinkUpdates(af, vf)) {
    const { error } = await eqAll(a.from(table).update(patch), key);
    record(table, "UPDATE", dir, `cross-tenant ${label} rejected`, codeOf(error) === "23503", `got ${codeOf(error)}, want 23503`);
  }

  // DELETE: victim rows
  for (const table of TABLES) {
    const s = vSpecs[table];
    const { data, error } = await eqAll(a.from(table).delete(), s.key).select();
    record(table, "DELETE", dir, "delete of victim row removes 0 rows", !error && data.length === 0, error ? codeOf(error) : `${data.length} row(s)`);
    const after = await eqAll(victim.client.from(table).select(s.field), s.key);
    record(table, "DELETE", dir, "victim row still exists", !after.error && after.data.length === 1, after.error ? codeOf(after.error) : "");
  }
}

async function anonChecks(env, victim, vf) {
  const anon = makeClient(env);
  const forged = forgedRows(victim, vf);
  for (const table of TABLES) {
    const sel = await anon.from(table).select("*").limit(1);
    record(table, "SELECT", "anon", "logged-out select denied", codeOf(sel.error) === "42501", `got ${codeOf(sel.error)}, want 42501`);
    const ins = await anon.from(table).insert(forged[table].row);
    record(table, "INSERT", "anon", "logged-out insert denied", codeOf(ins.error) === "42501", `got ${codeOf(ins.error)}, want 42501`);
  }
}

function printSummary() {
  const passed = results.filter((r) => r.pass).length;
  const failed = results.length - passed;
  console.log("\nSummary per table (passed/total):");
  console.log(`| Table | SELECT | INSERT | UPDATE | DELETE |`);
  console.log(`| :--- | :---: | :---: | :---: | :---: |`);
  for (const table of TABLES) {
    const cell = (op) => {
      const rows = results.filter((r) => r.table === table && r.op === op);
      return rows.length === 0 ? "—" : `${rows.filter((r) => r.pass).length}/${rows.length}`;
    };
    console.log(`| ${table} | ${cell("SELECT")} | ${cell("INSERT")} | ${cell("UPDATE")} | ${cell("DELETE")} |`);
  }
  console.log(`\nRun ${RUN_ID}: ${passed} passed, ${failed} failed, ${results.length} checks.`);
  return failed;
}

async function main() {
  let env;
  try {
    env = readEnv();
  } catch (e) {
    console.error(`Setup error: ${e.message}`);
    process.exit(2);
  }
  console.log(`Two-account RLS check against ${new URL(env.NEXT_PUBLIC_SUPABASE_URL).host} (run ${RUN_ID})\n`);

  let userA;
  let userB;
  try {
    userA = await signIn(env, "A", env.RLS_USER_A_EMAIL, env.RLS_USER_A_PASSWORD);
    userB = await signIn(env, "B", env.RLS_USER_B_EMAIL, env.RLS_USER_B_PASSWORD);
    if (userA.uid === userB.uid) throw new Error("User A and User B resolved to the same account.");
  } catch (e) {
    console.error(`Setup error: ${e.message}`);
    process.exit(2);
  }

  let failed = 1;
  try {
    await sweep(userA);
    await sweep(userB);
    const fa = await seed(userA);
    const fb = await seed(userB);

    await positiveControls(userA, fa);
    await positiveControls(userB, fb);
    await attack(userB, fb, userA, fa);
    await attack(userA, fa, userB, fb);
    await anonChecks(env, userA, fa);
    failed = printSummary();
  } catch (e) {
    console.error(`\nAborted: ${e.message}`);
    failed = 1;
  } finally {
    await sweep(userA);
    await sweep(userB);
    await userA.client.auth.signOut();
    await userB.client.auth.signOut();
  }
  process.exit(failed === 0 ? 0 : 1);
}

await main();
