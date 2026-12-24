// Lightweight zero-dependency Turso Cloud SQLite sync layer using Turso's official HTTP Hrana v2 pipeline.
// Keeps synchronous node:sqlite blazing fast while hydrating from Turso on startup
// and mirroring every mutating SQL statement (INSERT/UPDATE/DELETE/REPLACE/ALTER/CREATE) permanently to Turso.

const MUTATION_RE = /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP)\b/i;

const state = {
  configured: false,
  active: false,
  endpoint: '',
  token: '',
  lastSyncAt: null,
  lastError: null,
  syncedWrites: 0,
  hydrating: false,
  queue: [],
  flushing: false,
  flushPromise: null,
  flushTimer: null,
  retryCount: 0,
  retryTimer: null,
  hooked: false,
};

const TRANSIENT_ERR_RE = /HTTP (429|5\d\d)|fetch|network|timeout|abort|ECONNRESET|ETIMEDOUT|EAI_AGAIN|socket/i;

function normalizePipelineUrl(rawUrl) {
  const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  const httpUrl = clean
    .replace(/^libsql:\/\//i, 'https://')
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://');
  return `${httpUrl}/v2/pipeline`;
}

function encodeArg(val) {
  if (val === null || val === undefined) return { type: 'null' };
  if (typeof val === 'boolean') return { type: 'integer', value: val ? '1' : '0' };
  if (typeof val === 'bigint') return { type: 'integer', value: val.toString() };
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { type: 'null' };
    if (Number.isInteger(val)) return { type: 'integer', value: String(val) };
    return { type: 'float', value: val };
  }
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    return { type: 'blob', base64: Buffer.from(val).toString('base64') };
  }
  return { type: 'text', value: String(val) };
}

function decodeCell(cell) {
  if (!cell || cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  if (cell.type === 'float') return Number(cell.value);
  if (cell.type === 'blob') return Buffer.from(cell.base64 || '', 'base64');
  return cell.value;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tursoPipeline(stmts, timeoutMs = 15000) {
  if (!state.endpoint || !state.token) {
    throw new Error('Turso URL or token missing.');
  }
  const requests = stmts.map((s) => ({
    type: 'execute',
    stmt: {
      sql: s.sql,
      ...(s.args && s.args.length ? { args: s.args.map(encodeArg) } : {}),
    },
  }));
  requests.push({ type: 'close' });

  const signal = typeof AbortSignal !== 'undefined' && AbortSignal.timeout
    ? AbortSignal.timeout(timeoutMs)
    : undefined;

  const res = await fetch(state.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${state.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ requests }),
    ...(signal ? { signal } : {}),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Turso HTTP ${res.status}: ${errText.slice(0, 180)}`);
  }
  const json = await res.json();
  const out = [];
  for (let i = 0; i < stmts.length; i++) {
    const item = json.results?.[i];
    if (!item || item.type === 'error') {
      const msg = item?.error?.message || `Statement ${i} failed in Turso`;
      throw new Error(msg);
    }
    const result = item.response?.result || {};
    const cols = (result.cols || []).map((c) => c.name);
    const rows = (result.rows || []).map((r) => r.map(decodeCell));
    out.push({ cols, rows, affected: result.affected_row_count || 0 });
  }
  return out;
}

function scheduleRetry() {
  if (state.retryTimer || !state.active) return;
  const delayMs = Math.min(30000, 1500 * Math.pow(2, Math.min(state.retryCount, 5)));
  state.retryCount += 1;
  state.retryTimer = setTimeout(() => {
    state.retryTimer = null;
    flushQueue();
  }, delayMs);
  if (state.retryTimer.unref) state.retryTimer.unref();
}

function enqueueWrite(sql, args) {
  if (!state.active || state.hydrating) return;
  if (!MUTATION_RE.test(sql)) return;
  // Do not mirror PRAGMA commands or temp session reads
  state.queue.push({ sql, args: Array.isArray(args) ? args : [] });
  if (!state.flushTimer && !state.flushing) {
    state.flushTimer = setTimeout(() => {
      state.flushTimer = null;
      flushQueue();
    }, 60);
    if (state.flushTimer.unref) state.flushTimer.unref();
  }
}

async function flushQueue() {
  if (!state.active) return;
  if (state.flushTimer) {
    clearTimeout(state.flushTimer);
    state.flushTimer = null;
  }
  if (state.retryTimer) {
    clearTimeout(state.retryTimer);
    state.retryTimer = null;
  }
  if (state.flushPromise) {
    return state.flushPromise;
  }
  if (!state.queue.length) return;
  state.flushing = true;
  state.flushPromise = (async () => {
    try {
      while (state.queue.length) {
        const batch = state.queue.splice(0, 40);
        try {
          await tursoPipeline([
            { sql: 'PRAGMA foreign_keys = OFF;' },
            ...batch,
            { sql: 'PRAGMA foreign_keys = ON;' },
          ]);
          state.syncedWrites += batch.length;
          state.lastSyncAt = new Date().toISOString();
          state.lastError = null;
          state.retryCount = 0;
        } catch (err) {
          state.lastError = err.message;
          console.error('[Turso Sync Error]', err.message);
          if (state.queue.length < 2000 && TRANSIENT_ERR_RE.test(err.message)) {
            state.queue.unshift(...batch);
            scheduleRetry();
            break;
          }
          // Fallback: replay individually so one bad statement never drops unrelated writes
          for (const stmt of batch) {
            try {
              await tursoPipeline([
                { sql: 'PRAGMA foreign_keys = OFF;' },
                stmt,
                { sql: 'PRAGMA foreign_keys = ON;' },
              ]);
              state.syncedWrites += 1;
              state.lastSyncAt = new Date().toISOString();
              state.retryCount = 0;
            } catch (singleErr) {
              if (TRANSIENT_ERR_RE.test(singleErr.message) && state.queue.length < 2000) {
                state.queue.unshift(stmt);
                scheduleRetry();
                return;
              }
              console.error('[Turso Single Write Skip]', singleErr.message, stmt.sql.slice(0, 60));
            }
          }
        }
      }
    } finally {
      state.flushing = false;
      state.flushPromise = null;
    }
  })();
  return state.flushPromise;
}

function hookSqliteWrites(db) {
  if (state.hooked) return;
  state.hooked = true;
  const origPrepare = db.prepare.bind(db);
  db.prepare = function patchedPrepare(sql) {
    const stmt = origPrepare(sql);
    if (MUTATION_RE.test(sql)) {
      const origRun = stmt.run.bind(stmt);
      stmt.run = function patchedRun(...args) {
        const result = origRun(...args);
        enqueueWrite(sql, args);
        return result;
      };
    }
    return stmt;
  };
}

function ensureCreateIfNotExists(sql) {
  return String(sql || '').replace(/^CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS)/i, 'CREATE TABLE IF NOT EXISTS ');
}

function getLocalColumns(db, tableName) {
  try {
    return new Set(
      db.prepare(`PRAGMA table_info("${tableName}")`).all().map((r) => r.name)
    );
  } catch {
    return new Set();
  }
}

async function syncOnceFromTurso(db) {
  // 1. Gather all local tables & DDL
  const tables = db
    .prepare(`SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL ORDER BY rowid ASC`)
    .all();

  // 2. Ensure all tables exist in Turso
  if (tables.length) {
    await tursoPipeline(tables.map((t) => ({ sql: ensureCreateIfNotExists(t.sql) })));
  }

  // 2b. Ensure new local columns (e.g. orders tracking/cancel fields) exist on Turso tables
  try {
    const infoRes = await tursoPipeline(tables.map((t) => ({ sql: `PRAGMA table_info("${t.name}")` })));
    const alterStmts = [];
    for (let i = 0; i < tables.length; i++) {
      const tName = tables[i].name;
      const remoteColNames = new Set((infoRes[i]?.rows || []).map((r) => String(r[1] || '')));
      const localInfo = db.prepare(`PRAGMA table_info("${tName}")`).all();
      for (const lc of localInfo) {
        if (!remoteColNames.has(lc.name)) {
          // SQLite ALTER TABLE ADD COLUMN requires constant defaults (no datetime('now') expressions)
          const rawDef = lc.dflt_value !== null && lc.dflt_value !== undefined ? String(lc.dflt_value) : null;
          const isConstDef = rawDef !== null && !/\(.*\)/.test(rawDef);
          const typeSql = lc.type || 'TEXT';
          const defSql = isConstDef ? ` DEFAULT ${rawDef}` : '';
          alterStmts.push({ sql: `ALTER TABLE "${tName}" ADD COLUMN "${lc.name}" ${typeSql}${defSql}` });
        }
      }
    }
    if (alterStmts.length) {
      await tursoPipeline(alterStmts);
      console.log(`[Turso] Applied ${alterStmts.length} safe column migration(s).`);
    }
  } catch (migErr) {
    console.error('[Turso] Column migration check skipped:', migErr.message);
  }

  // 3. Check if Turso already holds users (live persistent state)
  const [countRes] = await tursoPipeline([{ sql: 'SELECT COUNT(*) AS c FROM users' }]);
  const remoteUserCount = Number(countRes?.rows?.[0]?.[0] || 0);

  state.hydrating = true;
  try {
    if (remoteUserCount > 0) {
      // Pull ALL tables (plus sqlite_sequence if present) from Turso into local SQLite cleanly
      const pullQueries = tables.map((t) => ({ sql: `SELECT * FROM "${t.name}"` }));
      const pullRes = await tursoPipeline(pullQueries, 25000);

      let seqRows = [];
      try {
        const [seqRes] = await tursoPipeline([{ sql: 'SELECT name, seq FROM sqlite_sequence' }]);
        seqRows = seqRes?.rows || [];
      } catch {
        seqRows = [];
      }

      db.exec('PRAGMA foreign_keys = OFF;');
      db.exec('BEGIN;');
      try {
        for (let i = 0; i < tables.length; i++) {
          const tName = tables[i].name;
          const { cols, rows } = pullRes[i];
          if (!cols || !cols.length) continue;

          // Intersect remote columns with local schema so added/removed columns never crash startup
          const localCols = getLocalColumns(db, tName);
          const colEntries = cols
            .map((name, idx) => ({ name, idx }))
            .filter((c) => localCols.size === 0 || localCols.has(c.name));
          if (!colEntries.length) continue;

          db.exec(`DELETE FROM "${tName}"`);
          if (rows.length) {
            const colList = colEntries.map((c) => `"${c.name}"`).join(', ');
            const placeholders = colEntries.map(() => '?').join(', ');
            const ins = db.prepare(`INSERT INTO "${tName}" (${colList}) VALUES (${placeholders})`);
            for (const row of rows) {
              ins.run(...colEntries.map((c) => row[c.idx]));
            }
          }
        }
        // Preserve AUTOINCREMENT high-water marks so deleted IDs are never reused
        if (seqRows.length) {
          try {
            db.exec('DELETE FROM sqlite_sequence');
            const insSeq = db.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)');
            for (const [name, seq] of seqRows) {
              insSeq.run(name, seq);
            }
          } catch {}
        }
        db.exec('COMMIT;');
      } catch (swapErr) {
        db.exec('ROLLBACK;');
        throw swapErr;
      } finally {
        db.exec('PRAGMA foreign_keys = ON;');
      }
      console.log(`[Turso] Hydrated ${tables.length} tables from Turso Cloud (${remoteUserCount} users).`);
    } else {
      // First-time bootstrap: upload local seeded tables to Turso!
      const pushStmts = [{ sql: 'PRAGMA foreign_keys = OFF;' }];
      for (const t of tables) {
        const rows = db.prepare(`SELECT * FROM "${t.name}"`).all();
        if (!rows.length) continue;
        const cols = Object.keys(rows[0]);
        const colList = cols.map((c) => `"${c}"`).join(', ');
        const placeholders = cols.map(() => '?').join(', ');
        const sql = `INSERT OR IGNORE INTO "${t.name}" (${colList}) VALUES (${placeholders})`;
        for (const r of rows) {
          pushStmts.push({ sql, args: cols.map((c) => r[c]) });
        }
      }
      pushStmts.push({ sql: 'PRAGMA foreign_keys = ON;' });
      for (let i = 0; i < pushStmts.length; i += 40) {
        await tursoPipeline(pushStmts.slice(i, i + 40), 25000);
      }
      console.log(`[Turso] Initialized empty Turso DB with ${tables.length} seeded tables.`);
    }
  } finally {
    state.hydrating = false;
  }
}

async function bootstrapTurso(db) {
  const rawUrl = process.env.TURSO_DATABASE_URL || '';
  const rawToken = process.env.TURSO_AUTH_TOKEN || '';
  state.endpoint = normalizePipelineUrl(rawUrl);
  state.token = String(rawToken).trim();
  state.configured = Boolean(state.endpoint && state.token);

  if (!state.configured) {
    console.warn('[DB WARNING] TURSO_DATABASE_URL / TURSO_AUTH_TOKEN not set — running on ephemeral local SQLite!');
    return getTursoStatus();
  }

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await syncOnceFromTurso(db);
      state.active = true;
      state.lastSyncAt = new Date().toISOString();
      state.lastError = null;
      state.retryCount = 0;
      hookSqliteWrites(db);
      return getTursoStatus();
    } catch (err) {
      state.active = false;
      state.lastError = err.message;
      console.error(`[Turso] Startup attempt ${attempt}/${maxAttempts} failed:`, err.message);
      if (attempt < maxAttempts) {
        await sleep(1500 * attempt);
      }
    }
  }
  console.error('[Turso] All startup attempts failed — falling back to local SQLite.');
  return getTursoStatus();
}

function getTursoStatus() {
  return {
    configured: state.configured,
    active: state.active,
    mode: state.active ? 'turso_cloud' : 'local_sqlite',
    last_sync_at: state.lastSyncAt,
    synced_writes: state.syncedWrites,
    pending_writes: state.queue.length,
    last_error: state.lastError,
  };
}

module.exports = {
  bootstrapTurso,
  flushQueue,
  getTursoStatus,
};
