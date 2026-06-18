'use strict';
/* ============================================================================
   Thin GHDL simulation backend (PoC, hardened).
   POST /api/simulate { code, lesson } -> runs ghdl -a/-e/-r --vcd on the user's
   VHDL + the hidden lesson testbench, returns the VCD string or structured
   compile/runtime errors. Designed to run as non-root inside a locked-down
   container (see Dockerfile / docker-compose.yml).
   ============================================================================ */
const express = require('express');
const cors = require('cors');
const { spawn } = require('child_process');
const { mkdtemp, writeFile, readFile, rm, copyFile, access, readdir, appendFile, stat } = require('fs/promises');
const os = require('os');
const path = require('path');

const PORT             = Number(process.env.PORT || 8080);
const MAX_CODE_BYTES   = 64 * 1024;          // reject oversized source (per file)
const MAX_FILES        = 8;                   // max files per multi-file request
const MAX_TOTAL_BYTES  = 200 * 1024;         // cap total source across all files
const MAX_VCD_BYTES    = 8 * 1024 * 1024;    // cap VCD returned to client
const MAX_ERR_BYTES    = 256 * 1024;         // cap captured stderr/stdout
const STEP_TIMEOUT_MS  = Number(process.env.STEP_TIMEOUT_MS || 12000); // wall-clock per step
const MAX_CONCURRENT   = Number(process.env.MAX_CONCURRENT || 4);
const STD              = process.env.GHDL_STD || '08';
const LESSONS_DIR      = path.join(__dirname, 'lessons');
const VHD_NAME         = /^[A-Za-z0-9_]+\.vhd$/;   // safe filename: no slashes, no "..", no traversal

/* ---- tiny FIFO concurrency limiter (bounds simultaneous GHDL processes) --- */
let active = 0;
const waiters = [];
const acquire = () => new Promise(res => { active < MAX_CONCURRENT ? (active++, res()) : waiters.push(res); });
const release = () => { active--; const w = waiters.shift(); if (w) { active++; w(); } };

/* ---- hardened single-step runner ------------------------------------------
   - OS resource limits via `ulimit` (CPU sec, virtual mem, file size, procs)
   - own process group + SIGKILL on wall-clock timeout (kills any children)
   - bounded stdout/stderr capture
---------------------------------------------------------------------------- */
function runStep(cmd, args, cwd) {
  return new Promise(resolve => {
    const ulimits = 'ulimit -t 10 -v 1048576 -f 51200 -u 64 2>/dev/null';
    const cmdline = [cmd, ...args]
      .map(a => `'${String(a).replace(/'/g, `'\\''`)}'`)
      .join(' ');
    const child = spawn('/bin/bash', ['-c', `${ulimits}; exec ${cmdline}`], {
      cwd,
      detached: true,                       // new process group -> group kill
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { PATH: process.env.PATH, GHDL_PREFIX: process.env.GHDL_PREFIX || '' },
    });

    let out = '', err = '', timedOut = false;
    child.stdout.on('data', d => { if (out.length < MAX_ERR_BYTES) out += d; });
    child.stderr.on('data', d => { if (err.length < MAX_ERR_BYTES) err += d; });

    const timer = setTimeout(() => {
      timedOut = true;
      try { process.kill(-child.pid, 'SIGKILL'); } catch (_) {}
    }, STEP_TIMEOUT_MS);

    child.on('close', code => { clearTimeout(timer); resolve({ code, out, err, timedOut }); });
    child.on('error', e => { clearTimeout(timer); resolve({ code: -1, out, err: String(e), timedOut }); });
  });
}

/* ---- parse GHDL diagnostics: "file:line:col: message" --------------------- */
function parseGhdlErrors(text, userFiles) {
  const ufs = Array.isArray(userFiles) ? userFiles : [userFiles];
  const errors = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^([^:\s]+):(\d+):(\d+):\s*(.*)$/);
    if (m) errors.push({ file: m[1], line: +m[2], col: +m[3], msg: m[4], user: ufs.some(uf => m[1].endsWith(uf)) });
    else   errors.push({ msg: line.trim() });
  }
  return errors;
}

/* ---- behavioral grading: detect fired assertions in a SUCCESSFUL run's stderr -
   GHDL prints `<file>:<line>:<col>:@<time>:(assertion <severity>): <report>` for
   each violated assert. With `--assert-level=failure`, `error`/`warning` asserts
   report but do NOT stop the sim, so a self-checking testbench can flag wrong
   behaviour while the waveform still renders. We surface the error/failure ones;
   their `report` strings become the student's feedback. */
function parseAssertions(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/(?:@\s*([0-9.]+\s*[a-zµ]*)\s*:)?\s*\(assertion (error|failure)\)\s*:?\s*(.*)$/i);
    if (m && out.length < 32) out.push({ time: (m[1] || '').trim(), severity: m[2].toLowerCase(), msg: (m[3] || '').trim() });
  }
  return out;
}

async function loadLessonCfg(id) {
  if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error('invalid lesson id'); // path-traversal guard
  const dir = path.join(LESSONS_DIR, id);
  const cfg = JSON.parse(await readFile(path.join(dir, 'lesson.json'), 'utf8'));
  return { dir, cfg };
}

/* ---- request resolution -----------------------------------------------------
   Turn a request body into an ordered file set + top/config. Three shapes:
     A. { files:[{name,content}], lesson|top }  -> multi-file (challenge/playground)
     B. { code, testbench, top }                -> legacy playground (design + custom tb)
     C. { code, lesson }                        -> legacy challenge (design + hidden tb)
   Throws httpErr(status, msg) on bad input. The returned `files` are in compile
   order; `userFiles` are the editable ones (for diagnostic attribution).
---------------------------------------------------------------------------- */
function httpErr(status, error) { const e = new Error(error); e.status = status; e.httpError = error; return e; }

function validateClientFiles(arr) {
  if (!Array.isArray(arr) || arr.length === 0 || arr.length > MAX_FILES) throw httpErr(400, 'invalid file count');
  let total = 0;
  const seen = new Set();
  for (const f of arr) {
    if (!f || typeof f.name !== 'string' || typeof f.content !== 'string') throw httpErr(400, 'invalid file entry');
    if (!VHD_NAME.test(f.name)) throw httpErr(400, `invalid file name: ${f.name}`);
    const key = f.name.toLowerCase();
    if (seen.has(key)) throw httpErr(400, `duplicate file: ${f.name}`);
    seen.add(key);
    const b = Buffer.byteLength(f.content);
    if (b > MAX_CODE_BYTES) throw httpErr(413, `file too large: ${f.name}`);
    total += b;
  }
  if (total > MAX_TOTAL_BYTES) throw httpErr(413, 'total source too large');
}

function checkSize(label, s) { if (Buffer.byteLength(s) > MAX_CODE_BYTES) throw httpErr(413, `${label} too large`); }

async function resolveMultiFile(body) {
  validateClientFiles(body.files);
  const byName = new Map(body.files.map(f => [f.name, f.content]));

  if (body.lesson != null) {
    // Challenge multi-file: the lesson declares the full file set + compile order.
    // Editable files come from the client; reference files come from lesson.json
    // `starter` (server-authoritative); hidden files come from disk and never ship.
    let lesson;
    try { lesson = await loadLessonCfg(body.lesson); }
    catch { throw httpErr(404, 'unknown lesson'); }
    const specs = lesson.cfg.files;
    if (!Array.isArray(specs)) throw httpErr(400, 'lesson requires a single-file request');
    const ordered = [...specs].sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
    const files = [];
    for (const spec of ordered) {
      if (!spec || typeof spec.name !== 'string' || !VHD_NAME.test(spec.name)) throw httpErr(500, 'bad lesson file spec');
      if (spec.editable) {
        const content = byName.get(spec.name);
        if (content == null) throw httpErr(400, `missing editable file: ${spec.name}`);
        files.push({ name: spec.name, content });
      } else {
        if (byName.has(spec.name)) throw httpErr(400, `cannot override server file: ${spec.name}`);
        let content;
        if (spec.hidden) {
          content = await readFile(path.join(lesson.dir, spec.name), 'utf8').catch(() => null);
          if (content == null) throw httpErr(404, 'unknown lesson');
        } else {
          content = typeof spec.starter === 'string' ? spec.starter : null;
          if (content == null) throw httpErr(500, `missing content for ${spec.name}`);
        }
        files.push({ name: spec.name, content });
      }
    }
    return { files, topUnit: lesson.cfg.top, stopTime: lesson.cfg.stopTime || '1us',
             stdVer: lesson.cfg.std || STD, userFiles: ordered.filter(s => s.editable).map(s => s.name) };
  }

  // Playground multi-file: client supplies everything; compile order = array order.
  const top = String(body.top || '').trim();
  if (!/^[A-Za-z]\w*$/.test(top)) throw httpErr(400, 'invalid "top" entity name');
  const files = body.files.map(f => ({ name: f.name, content: f.content }));
  return { files, topUnit: top, stopTime: '2us', stdVer: STD, userFiles: files.map(f => f.name) };
}

function resolvePlaygroundLegacy(body) {
  if (typeof body.code !== 'string') throw httpErr(400, 'missing "code" string');
  checkSize('source', body.code);
  checkSize('testbench', body.testbench);
  const top = String(body.top || '').trim();
  if (!/^[A-Za-z]\w*$/.test(top)) throw httpErr(400, 'invalid "top" entity name');
  return { files: [{ name: 'design.vhd', content: body.code }, { name: 'tb.vhd', content: body.testbench }],
           topUnit: top, stopTime: '2us', stdVer: STD, userFiles: ['design.vhd'] };
}

async function resolveChallengeLegacy(body) {
  if (typeof body.code !== 'string') throw httpErr(400, 'missing "code" string');
  checkSize('source', body.code);
  let lesson;
  try { lesson = await loadLessonCfg(body.lesson || 'lesson1'); }
  catch { throw httpErr(404, 'unknown lesson'); }
  if (Array.isArray(lesson.cfg.files)) throw httpErr(400, 'lesson requires a multi-file request');
  // a challenge step may designate an alternate self-checking testbench for behavioral grading
  let tbName = 'tb.vhd';
  const gStep = Number(body.step);
  if (Number.isInteger(gStep) && lesson.cfg.steps && lesson.cfg.steps[gStep] && typeof lesson.cfg.steps[gStep].gradeTb === 'string') {
    const g = lesson.cfg.steps[gStep].gradeTb;
    if (!VHD_NAME.test(g)) throw httpErr(400, 'invalid gradeTb name');
    tbName = g;
  }
  let tbSource;
  try { tbSource = await readFile(path.join(lesson.dir, tbName), 'utf8'); }
  catch { throw httpErr(404, 'unknown lesson'); }
  return { files: [{ name: 'design.vhd', content: body.code }, { name: 'tb.vhd', content: tbSource }],
           topUnit: lesson.cfg.top, stopTime: lesson.cfg.stopTime || '1us', stdVer: lesson.cfg.std || STD,
           userFiles: ['design.vhd'] };
}

async function resolveRequest(body) {
  if (Array.isArray(body.files)) return await resolveMultiFile(body);
  if (typeof body.testbench === 'string') return resolvePlaygroundLegacy(body);
  return await resolveChallengeLegacy(body);
}

/* ---- private-beta access gate + rate limit + telemetry config -------------- */
const ACCESS_USER     = process.env.ACCESS_USER || 'tester';
const ACCESS_PASS     = process.env.ACCESS_PASS || '';          // gate is OFF unless this is set
const TELEMETRY_FILE  = process.env.TELEMETRY_FILE || '';       // append-only JSONL of anonymous learner events
const FEEDBACK_FILE   = process.env.FEEDBACK_FILE || '';        // optional JSONL archive of in-app bug reports
const DISCORD_WEBHOOK = process.env.DISCORD_WEBHOOK_URL || '';  // optional: forward each report to a Discord/Slack-style webhook
const ALLOWED_ORIGIN  = process.env.ALLOWED_ORIGIN || '';       // comma-separated origins to lock CORS to in prod (empty = open, dev)
const MAX_TELEMETRY_BYTES = 50 * 1024 * 1024;
const RL_WINDOW_MS = 60000, RL_MAX = 40;                        // per-IP cap on /api/simulate
const FB_WINDOW_MS = 60000, FB_MAX = 5;                         // tighter per-IP cap on /api/feedback (anti-spam)
const rlBuckets = new Map();
const fbBuckets = new Map();
const crypto = require('crypto');
function safeEq(a, b) {
  const ab = Buffer.from(String(a)), bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}
function basicAuth(req, res, next) {
  if (!ACCESS_PASS) return next();                              // gate disabled (local dev) unless a password is configured
  if (req.path === '/api/health' || req.path === '/api/feedback') return next();  // keep health (uptime) + bug-report open
  const m = (req.headers.authorization || '').match(/^Basic\s+(.+)$/i);
  if (m) {
    let dec = ''; try { dec = Buffer.from(m[1], 'base64').toString('utf8'); } catch {}
    const i = dec.indexOf(':');
    if (i >= 0 && safeEq(dec.slice(0, i), ACCESS_USER) && safeEq(dec.slice(i + 1), ACCESS_PASS)) return next();
  }
  res.set('WWW-Authenticate', 'Basic realm="VHDLearn (private beta)"').status(401).send('Authentication required.');
}
function rateLimit(req, res, next) {
  const ip = req.ip || 'x', now = Date.now();
  let b = rlBuckets.get(ip);
  if (!b || now - b.start > RL_WINDOW_MS) { b = { start: now, n: 0 }; rlBuckets.set(ip, b); }
  if (rlBuckets.size > 5000) rlBuckets.clear();                 // crude memory bound
  if (++b.n > RL_MAX) return res.status(429).json({ ok: false, error: 'rate limit — too many runs in a short time, please slow down.' });
  next();
}
function feedbackLimit(req, res, next) {        // separate, tighter bucket so bug reports can't be spammed
  const ip = req.ip || 'x', now = Date.now();
  let b = fbBuckets.get(ip);
  if (!b || now - b.start > FB_WINDOW_MS) { b = { start: now, n: 0 }; fbBuckets.set(ip, b); }
  if (fbBuckets.size > 5000) fbBuckets.clear();
  if (++b.n > FB_MAX) return res.status(429).json({ ok: false, error: 'too many reports — please wait a minute before sending another.' });
  next();
}

const app = express();
app.set('trust proxy', true);                  // see the real client IP behind a tunnel/proxy (for rate limiting)
app.use(cors(ALLOWED_ORIGIN ? { origin: ALLOWED_ORIGIN.split(',').map(s => s.trim()) } : {}));  // open in dev; locked to ALLOWED_ORIGIN in prod
app.use(basicAuth);                            // private-beta gate (no-op unless ACCESS_PASS is set)
app.use(express.json({ limit: '256kb' }));
if (process.env.FRONTEND_DIR) app.use(express.static(process.env.FRONTEND_DIR));
app.get('/api/health', (_req, res) => res.json({ ok: true, ghdlStd: STD, maxConcurrent: MAX_CONCURRENT }));

/* GET /api/lessons — the course, built from each lessons/<id>/lesson.json.
   This is the SINGLE SOURCE the frontend renders; the hidden tb.vhd is a
   separate file and is never read here, so it can't leak to the client. */
app.get('/api/lessons', async (_req, res) => {
  try {
    const entries = await readdir(LESSONS_DIR, { withFileTypes: true });
    const lessons = [];
    for (const e of entries) {
      if (!e.isDirectory() || !/^[a-z0-9_-]+$/i.test(e.name)) continue;
      try {
        const cfg = JSON.parse(await readFile(path.join(LESSONS_DIR, e.name, 'lesson.json'), 'utf8'));
        delete cfg.tb;                       // defensive: never ship a testbench, even if one is ever inlined
        if (Array.isArray(cfg.files))        // multi-file lessons: never ship hidden file content
          for (const f of cfg.files) if (f && f.hidden) delete f.starter;
        lessons.push({ id: e.name, ...cfg });
      } catch { /* skip dirs without a valid lesson.json */ }
    }
    lessons.sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || a.id.localeCompare(b.id));
    res.json({ ok: true, lessons });
  } catch (e) {
    res.status(500).json({ ok: false, error: String((e && e.message) || e) });
  }
});

/* POST /api/telemetry — append one anonymous learner event (step views, runs,
   grades, show-solution). Fire-and-forget; never blocks the client. */
app.post('/api/telemetry', (req, res) => {
  const ev = req.body || {};
  res.status(204).end();
  if (!TELEMETRY_FILE || typeof ev.type !== 'string') return;
  const rec = { ts: Date.now(), type: ev.type.slice(0, 40), sid: String(ev.sid || '').slice(0, 40) };
  if (ev.lesson != null) rec.lesson = String(ev.lesson).slice(0, 40);
  if (Number.isFinite(ev.step)) rec.step = ev.step;
  if (Number.isFinite(ev.steps)) rec.steps = ev.steps;
  if (typeof ev.ok === 'boolean') rec.ok = ev.ok;
  if (ev.stage) rec.stage = String(ev.stage).slice(0, 20);
  if (typeof ev.passed === 'boolean') rec.passed = ev.passed;
  (async () => {
    try {
      const s = await stat(TELEMETRY_FILE).catch(() => null);
      if (s && s.size > MAX_TELEMETRY_BYTES) return;            // stop appending if the log grows too big
      await appendFile(TELEMETRY_FILE, JSON.stringify(rec) + '\n');
    } catch {}
  })();
});

/* POST /api/feedback — a user-submitted bug/problem report from the in-app button.
   Always reachable (allowlisted past the gate). Acked immediately, then delivered in
   the background: logged to stdout (captured by the host's logs, durable on Cloud Run),
   optionally forwarded to a webhook, optionally archived to JSONL. */
app.post('/api/feedback', feedbackLimit, (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });                 // honeypot: bots fill this hidden field -> silently drop
  const message = String(b.message || '').trim();
  if (!message) return res.status(400).json({ ok: false, error: 'a message is required' });

  const clip = (v, n) => String(v == null ? '' : v).slice(0, n);
  const rec = {
    ts: new Date().toISOString(),
    message: message.slice(0, 4000),
    email: clip(b.email, 200),
    mode:  clip(b.mode, 20),
    lesson: clip(b.lesson, 40),
    step:  Number.isFinite(b.step) ? b.step : null,
    sim:   clip(typeof b.sim === 'string' ? b.sim : JSON.stringify(b.sim || ''), 1000),
    code:  clip(typeof b.code === 'string' ? b.code : JSON.stringify(b.code || ''), 20000),
    ver:   clip(b.ver, 40),
    sid:   clip(b.sid, 40),
    ua:    clip(req.headers['user-agent'], 300),
    ip:    clip(req.ip, 60),
  };
  res.json({ ok: true });                                       // ack now; deliver below without blocking the client

  console.log('FEEDBACK ' + JSON.stringify(rec));               // durable on Cloud Run (Cloud Logging captures stdout)
  if (FEEDBACK_FILE) appendFile(FEEDBACK_FILE, JSON.stringify(rec) + '\n').catch(() => {});
  if (DISCORD_WEBHOOK) {
    const text = `🐞 **VHDLearn report**\n**msg:** ${rec.message}\n**where:** ${rec.lesson || '-'} step ${rec.step ?? '-'} (${rec.mode || '-'})\n**sim:** ${rec.sim || '-'}\n**email:** ${rec.email || '-'}\n**ua:** ${rec.ua}`;
    fetch(DISCORD_WEBHOOK, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: text.slice(0, 1900) }) }).catch(() => {});  // Discord hard-caps content at 2000
  }
});

/* GET /api/telemetry/stats — rough rollup of the four asked-for metrics. Gated
   with everything else when ACCESS_PASS is set. */
app.get('/api/telemetry/stats', async (_req, res) => {
  if (!TELEMETRY_FILE) return res.json({ ok: false, error: 'telemetry disabled (TELEMETRY_FILE unset)' });
  let text = '';
  try { text = await readFile(TELEMETRY_FILE, 'utf8'); } catch { return res.json({ ok: true, events: 0, note: 'no data yet' }); }
  const evs = text.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  const stepViews = {}, lastStep = {}, grade = {}, showSolution = {};
  const runs = { total: 0, fail: 0, byStage: {} };
  for (const e of evs) {
    if (e.type === 'step_view') {
      const sv = (stepViews[e.lesson] || (stepViews[e.lesson] = {}));
      sv[e.step] = (sv[e.step] || 0) + 1;
      if (e.sid) lastStep[e.sid] = e.lesson + ':' + e.step;     // last step a session was seen on -> "quit on"
    } else if (e.type === 'run') {
      runs.total++; if (e.ok === false) { runs.fail++; runs.byStage[e.stage || '?'] = (runs.byStage[e.stage || '?'] || 0) + 1; }
    } else if (e.type === 'grade') {
      const k = e.lesson + ':' + e.step; const g = (grade[k] || (grade[k] = { pass: 0, fail: 0 })); e.passed ? g.pass++ : g.fail++;
    } else if (e.type === 'show_solution') {
      const k = e.lesson + ':' + e.step; showSolution[k] = (showSolution[k] || 0) + 1;
    }
  }
  const quitOn = {};
  for (const sid in lastStep) quitOn[lastStep[sid]] = (quitOn[lastStep[sid]] || 0) + 1;
  res.json({ ok: true, events: evs.length, sessions: Object.keys(lastStep).length,
    runs: { ...runs, failRate: runs.total ? +(runs.fail / runs.total).toFixed(2) : 0 },
    stepViews, quitOn, grade, showSolution });
});

app.post('/api/simulate', rateLimit, async (req, res) => {
  const body = req.body || {};

  // Resolve one of the three request shapes into an ordered file set + config.
  let files, topUnit, stopTime, stdVer, userFiles;
  try {
    ({ files, topUnit, stopTime, stdVer, userFiles } = await resolveRequest(body));
  } catch (e) {
    if (e && e.status) return res.status(e.status).json({ ok: false, error: e.httpError });
    return res.status(500).json({ ok: false, error: String((e && e.message) || e) });
  }

  await acquire();
  let work;
  try {
    work = await mkdtemp(path.join(os.tmpdir(), 'ghdl-'));
    for (const f of files) await writeFile(path.join(work, f.name), f.content);

    const std = `--std=${stdVer}`;
    const steps = [
      ...files.map(f => ({ stage: 'analyze', args: ['-a', std, f.name] })),   // analyze in dependency order
      { stage: 'elaborate', args: ['-e', std, topUnit] },
      // --assert-level=failure: `error`/`warning` asserts report but don't abort (waveform survives);
      // only `failure` stops (preserves the L9/L10 student-written self-check model).
      { stage: 'simulate',  args: ['-r', std, topUnit, '--vcd=out.vcd', `--stop-time=${stopTime}`, '--assert-level=failure'] },
    ];

    let simErr = '';
    for (const step of steps) {
      const r = await runStep('ghdl', step.args, work);
      if (r.timedOut) {
        return res.json({ ok: false, stage: step.stage, error: 'timeout',
          message: `step "${step.stage}" exceeded ${STEP_TIMEOUT_MS} ms — likely an unbounded process (missing wait/clock).` });
      }
      if (r.code !== 0) {
        const diag = r.err || r.out;
        return res.json({ ok: false, stage: step.stage,
          errors: parseGhdlErrors(diag, userFiles),
          message: step.stage === 'simulate' && !/:\d+:\d+:/.test(diag)
            ? 'simulation aborted (resource limit or fatal assertion).' : undefined,
          raw: diag.slice(0, 8192) });
      }
      if (step.stage === 'simulate') simErr = (r.out || '') + '\n' + (r.err || '');   // GHDL prints assertions to stdout; keep both to detect non-fatal violations
    }

    const vcd = await readFile(path.join(work, 'out.vcd'), 'utf8').catch(() => '');
    if (!vcd) return res.json({ ok: false, stage: 'simulate', error: 'no VCD produced' });
    if (Buffer.byteLength(vcd) > MAX_VCD_BYTES) return res.json({ ok: false, error: 'VCD too large' });
    return res.json({ ok: true, vcd, assertFailures: parseAssertions(simErr) });
  } catch (e) {
    return res.status(500).json({ ok: false, error: String((e && e.message) || e) });
  } finally {
    release();
    if (work) rm(work, { recursive: true, force: true }).catch(() => {});
  }
});

app.listen(PORT, () => {
  console.log(`GHDL simulation backend on :${PORT} (std=${STD}, maxConcurrent=${MAX_CONCURRENT})`);
  console.log(ACCESS_PASS ? 'access gate: ON (Basic Auth)' : '⚠  access gate OFF — site is OPEN. Fine for localhost; set ACCESS_PASS before exposing.');
  if (TELEMETRY_FILE) console.log(`telemetry -> ${TELEMETRY_FILE}`);
  console.log(`feedback: stdout${FEEDBACK_FILE ? ' + file' : ''}${DISCORD_WEBHOOK ? ' + webhook' : ''}; CORS ${ALLOWED_ORIGIN ? 'locked to ' + ALLOWED_ORIGIN : 'OPEN (dev)'}`);
});
