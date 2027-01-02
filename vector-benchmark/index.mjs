// ─────────────────────────────────────────────────────────────────────────────
//  Индексатор векторного поиска Lemma
//
//  Что делает: берёт задачи из PocketBase → считает эмбеддинги (bge-m3 через
//  Ollama на этом Mac) → сохраняет в локальную data/vec.db → (опц.) заливает
//  на VPS. Индексов два, один запуск обновляет оба:
//    vec_tasks   — «Похожие», дубли, «Параллельные варианты» (тема + условие);
//    vec_search  — поиск по смыслу (ещё и вид формулы словами, подтема, приёмы).
//  Инкрементальный: эмбеддит только задачи, у которых изменился text_hash.
//
//  Запуск (см. README.md):
//    node index.mjs                 инкремент локально, без отправки на VPS
//    node index.mjs --push          инкремент + отправка на VPS   ← обычный режим
//    node index.mjs --full --push   пересчитать ВСЕ задачи заново + отправка
//    node index.mjs --push --dedup  + пересчёт дубль-кластеров (долго, ~5-6 мин)
//    node index.mjs --help          показать справку
//
//  Токен для отправки на VPS — из переменной INDEX_TOKEN или файла .index-token.
// ─────────────────────────────────────────────────────────────────────────────
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';
import { PB_URL, OLLAMA_URL, MODEL, PDF_URL, INDEX_TOKEN } from './lib/config.mjs';
import { buildText } from './2-embed.mjs';
import { buildMeaningText } from '../pocketbase/task-meaning.mjs';

const DIM = 1024;
const VEC_DB = new URL('./data/vec.db', import.meta.url).pathname;
const CLUSTERS_FILE = new URL('./data/dedup-clusters.json', import.meta.url).pathname;
// Пачка пуша: 200 векторов VPS вставлял дольше 30-секундного таймаута ниже —
// клиент считал пачку потерянной и слал повтор, хотя вставка уже прошла (04.09.2026).
const PUSH_BATCH = 50;
const EMBED_BATCH = 16;
const START = Date.now();

const FULL = process.argv.includes('--full');
const PUSH = process.argv.includes('--push');
const FORCE_DEDUP = process.argv.includes('--dedup');
// Залить уже посчитанные кластеры из data/dedup-clusters.json, не считая заново.
// Счёт кластеров — это ~35 минут KNN по всему банку, и обрыв связи на заливке
// (у нас так падал DNS) не должен стоить повторного прогона.
const UPLOAD_CLUSTERS_ONLY = process.argv.includes('--upload-clusters');
const ONLY_SEARCH = process.argv.includes('--search-only');
const GEO = process.argv.includes('--geometry');
const HELP = process.argv.includes('--help') || process.argv.includes('-h');

// ⛔ Геометрия с Mac БОЛЬШЕ НЕ индексируется (v3.9.125): vec_geometry считается
// СЕРВЕРОМ через Timeweb AI Gateway (text-embedding-3-large @1024d) — это даёт
// NL-поиск «/geo/search» с сайта. Пуш bge-m3-векторов отсюда ОТРАВИЛ БЫ индекс
// (смешение моделей). Переиндексация: `npm run index:geo` (= node geo-reindex.mjs,
// дёргает POST /geo/reindex на VPS и ждёт).
if (GEO) {
  console.log('⛔ --geometry больше не поддерживается с Mac: индекс геометрии считает VPS');
  console.log('   (text-embedding-3-large через Timeweb AI Gateway, см. vec-search.js).');
  console.log('   Запуск: npm run index:geo   (триггерит серверную переиндексацию и ждёт)');
  process.exit(1);
}

const INDEXES = [
  { label: '«Похожие» и параллельные варианты', table: 'vec_tasks', meta: 'vec_meta', path: '', text: buildText },
  {
    label: 'поиск по смыслу', table: 'vec_search', meta: 'vec_search_meta', path: '/search',
    text: (task) => buildMeaningText({
      statement: task.statement_md, topic: task.topic_title, subtopics: task.subtopics, solution: task.solution_md,
    }),
  },
].filter(({ table }) => !ONLY_SEARCH || table === 'vec_search');

// ── вывод ────────────────────────────────────────────────────────────────────
const log = (s = '') => process.stdout.write(s + '\n');
const same = (s) => process.stdout.write('\r' + s);
const fmtSec = (ms) => `${Math.round(ms / 1000)}с`;
const hr = () => log('─'.repeat(60));

function printHelp() {
  log(`
Индексатор векторного поиска Lemma

Использование:
  node index.mjs [флаги]

Флаги:
  (без флагов)   Инкремент локально — посчитать эмбеддинги только для новых/
                 изменённых задач и сохранить в data/vec.db. На VPS НЕ отправляет.
  --push         Инкремент + отправить новые вектора на VPS. ← обычный режим
                 (то же самое, что \`npm run index\`)
  --search-only  Только индекс поиска по смыслу («Похожие» не трогать).
  --full         Пересчитать эмбеддинги ВСЕХ задач заново (~20 мин на каждый
                 из двух индексов). Сочетается с --push.
  --dedup        Дополнительно пересчитать кластеры дублей для вкладки
                 «Похожие (вектор)». Тяжело (~5-6 мин). То же — \`npm run dedup\`.
  --help, -h     Показать эту справку.

Источники (можно переопределить переменными окружения):
  PocketBase : ${PB_URL}
  Ollama     : ${OLLAMA_URL}  (модель ${MODEL})
  VPS push   : ${PDF_URL}
  Токен      : ${INDEX_TOKEN ? 'найден' : 'НЕ найден (нужен для --push)'}
`);
}

// ── предполётные проверки: чтобы было понятно, ПОЧЕМУ не работает ─────────────
async function ping(url, opts = {}) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), ...opts });
    return res.ok;
  } catch { return false; }
}

async function preflight() {
  log('🔍 Проверяю окружение перед запуском...');

  if (!(await ping(`${OLLAMA_URL}/api/tags`))) {
    log(`   ❌ Ollama недоступна на ${OLLAMA_URL}`);
    log(`      Запусти Ollama (приложение или \`ollama serve\`) и проверь модель:`);
    log(`      ollama pull ${MODEL}`);
    return false;
  }
  log(`   ✓ Ollama отвечает (${OLLAMA_URL})`);

  if (!(await ping(`${PB_URL}/api/health`))) {
    log(`   ❌ PocketBase недоступен на ${PB_URL}`);
    log(`      Проверь интернет / VPN (Lemma на VPS).`);
    return false;
  }
  log(`   ✓ PocketBase отвечает (${PB_URL})`);

  if (PUSH && !INDEX_TOKEN) {
    log(`   ❌ Нет токена для отправки на VPS.`);
    log(`      Создай файл .index-token рядом со скриптом или задай INDEX_TOKEN=...`);
    return false;
  }
  if (PUSH) log(`   ✓ Токен для VPS найден`);
  return true;
}

// ── сеть: VPS ────────────────────────────────────────────────────────────────
async function post(route, body, timeout) {
  const res = await fetch(`${PDF_URL}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(INDEX_TOKEN ? { 'X-Index-Token': INDEX_TOKEN } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`${route} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}
// Вставка пачки в vec0 небыстрая, прунинг на VPS тяжёлый — ждём терпеливо.
const pushVectors = (index, vectors) => post(`${index.path}/index-vectors`, { vectors }, 120000);
const pruneRemote = (index, ids) => post(`${index.path}/prune-vectors`, { valid_task_ids: ids }, 180000);

async function uploadClusters(clusters) {
  const body = JSON.stringify({ clusters });
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${PDF_URL}/upload-clusters`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(INDEX_TOKEN ? { 'X-Index-Token': INDEX_TOKEN } : {}) },
        body,
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`upload-clusters ${res.status}: ${await res.text()}`);
      return res.json();
    } catch (e) {
      lastErr = e;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  throw lastErr;
}

// ── дедуп-кластеризация на Mac (KNN внутри темы, union-find) ──────────────────
const DEDUP_THRESHOLD = 0.93, DEDUP_K = 10;
function isDiscriminative(ans) {
  const a = (ans || '').replace(/\s+/g, '').replace(',', '.').toLowerCase();
  if (!a || a === 'доказать' || a === 'докажите') return false;
  if (/^[абвгдеж)(,;.\s]+$/.test(a)) return false;
  return true;
}
function computeClusters(db, meta) {
  const ids = db.prepare('SELECT task_id FROM vec_tasks').all().map((r) => r.task_id);
  const parent = new Map();
  const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  for (const id of ids) parent.set(id, id);
  const getVec = db.prepare('SELECT embedding FROM vec_tasks WHERE task_id = ?');
  const knn = db.prepare('SELECT task_id, distance FROM vec_tasks WHERE embedding MATCH ? AND k = ? ORDER BY distance');
  for (const id of ids) {
    const topic = meta.get(id)?.topic || '';
    for (const nb of knn.all(getVec.get(id).embedding, DEDUP_K + 1)) {
      if (nb.task_id === id || (1 - nb.distance) < DEDUP_THRESHOLD) continue;
      if ((meta.get(nb.task_id)?.topic || '') !== topic) continue;
      parent.set(find(id), find(nb.task_id));
    }
  }
  const groups = new Map();
  for (const id of ids) { const r = find(id); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(id); }
  const slim = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const answers = new Set(members.map((m) => (meta.get(m)?.answer || '')).filter(Boolean));
    const allSame = answers.size === 1 && members.every((m) => isDiscriminative(meta.get(m)?.answer));
    slim.push({ type: allSame ? 'exact_dup' : 'param_family', ids: members });
  }
  return slim;
}

// ── эмбеддинги ───────────────────────────────────────────────────────────────
function textHash(s) { return crypto.createHash('sha256').update(s).digest('hex'); }

async function embed(texts) {
  const r = await fetch(`${OLLAMA_URL}/api/embed`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, input: texts, truncate: true }),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw new Error(`Ollama ${r.status}: ${await r.text()}`);
  const { embeddings } = await r.json();
  if (embeddings?.length !== texts.length || embeddings.some((vec) => vec.length !== DIM)) throw new Error('Ollama вернула не те векторы');
  return embeddings;
}

async function* allTasks() {
  const perPage = 500;
  let page = 1, totalPages = 1;
  do {
    // Задания тренировок генераторов (source='trig_generator', до v3.9.296 их
    // создавал «Тест A/B/C/D») в индекс не берём — это не задачи банка. Раз их нет
    // среди allIds, прунинг ниже сам снимает их старые векторы.
    const url = `${PB_URL}/api/collections/tasks/records?perPage=${perPage}&page=${page}`
      + `&filter=${encodeURIComponent('source != "trig_generator"')}`
      + `&expand=topic,subtopic&fields=id,statement_md,solution_md,topic,answer,expand.topic.title,expand.subtopic.name`;
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`PocketBase ${r.status} на странице ${page}`);
    const data = await r.json();
    totalPages = data.totalPages;
    for (const it of data.items) {
      yield {
        id: it.id,
        statement_md: it.statement_md || '',
        solution_md: it.solution_md || '',
        topic_title: it.expand?.topic?.title || '',
        subtopics: [it.expand?.subtopic || []].flat().map(({ name }) => name),
        topic: it.topic || '',
        answer: it.answer || '',
      };
    }
    page++;
  } while (page <= totalPages);
}

function openVecDb() {
  fs.mkdirSync(path.dirname(VEC_DB), { recursive: true });
  const db = new Database(VEC_DB);
  sqliteVec.load(db);
  for (const { table, meta } of INDEXES) {
    if (FULL) db.exec(`DROP TABLE IF EXISTS ${table}; DROP TABLE IF EXISTS ${meta};`);
    // distance_metric=cosine — порог дедупа калиброван по КОСИНУСУ (cos = 1 - distance).
    db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS ${table} USING vec0(task_id TEXT, embedding FLOAT[${DIM}] distance_metric=cosine);`);
    db.exec(`CREATE TABLE IF NOT EXISTS ${meta} (task_id TEXT PRIMARY KEY, model TEXT, dim INTEGER, text_hash TEXT, indexed_at TEXT);`);
    // Что уже на VPS. Без этого посчитанное запуском БЕЗ --push не уехало бы никогда:
    // следующий запуск видел бы прежний text_hash и пропускал задачу.
    if (!db.prepare(`SELECT 1 FROM pragma_table_info('${meta}') WHERE name = 'pushed_hash'`).get()) {
      db.exec(`ALTER TABLE ${meta} ADD COLUMN pushed_hash TEXT; UPDATE ${meta} SET pushed_hash = text_hash;`);
    }
  }
  return db;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Посчитать векторы новых и изменённых задач одного индекса.
async function compute(db, index, tasks) {
  const known = new Map(db.prepare(`SELECT task_id, text_hash FROM ${index.meta}`).all().map((row) => [row.task_id, row.text_hash]));
  const del = db.prepare(`DELETE FROM ${index.table} WHERE task_id = ?`);
  const delMeta = db.prepare(`DELETE FROM ${index.meta} WHERE task_id = ?`);
  const ins = db.prepare(`INSERT INTO ${index.table}(task_id, embedding) VALUES (?, ?)`);
  const upMeta = db.prepare(`INSERT INTO ${index.meta}(task_id, model, dim, text_hash, indexed_at)
    VALUES (@task_id, @model, @dim, @text_hash, @indexed_at)
    ON CONFLICT(task_id) DO UPDATE SET model=@model, dim=@dim, text_hash=@text_hash, indexed_at=@indexed_at`);

  const queue = tasks.map((task) => ({ id: task.id, text: index.text(task) }))
    .map((item) => ({ ...item, hash: textHash(item.text) }))
    .filter((item) => known.get(item.id) !== item.hash);
  let done = 0;
  let failed = 0;
  const started = Date.now();
  for (let i = 0; i < queue.length; i += EMBED_BATCH) {
    const batch = queue.slice(i, i + EMBED_BATCH);
    let vectors;
    try {
      vectors = await embed(batch.map(({ text }) => text));
    } catch (e) {
      failed += batch.length;
      log(`\n   ⚠ не удалось посчитать ${batch.length} задач (${batch[0].id}…): ${e.message}`);
      continue;
    }
    db.transaction(() => batch.forEach(({ id, hash }, n) => {
      if (known.has(id)) del.run(id); // удаление — полный проход по индексу
      ins.run(id, Buffer.from(Float32Array.from(vectors[n]).buffer));
      upMeta.run({ task_id: id, model: MODEL, dim: DIM, text_hash: hash, indexed_at: new Date().toISOString() });
    }))();
    done += batch.length;
    same(`   посчитано ${done} из ${queue.length}  (${(done / ((Date.now() - started) / 1000)).toFixed(1)} зад/с)   `);
  }
  if (queue.length) log('');

  // Векторы удалённых задач
  const valid = new Set(tasks.map(({ id }) => id));
  const orphans = db.prepare(`SELECT task_id FROM ${index.table}`).all().map((row) => row.task_id).filter((id) => !valid.has(id));
  db.transaction(() => orphans.forEach((id) => { del.run(id); delMeta.run(id); }))();
  log(`   Посчитано ${done}, без изменений ${tasks.length - queue.length}, убрано удалённых ${orphans.length}${failed ? `, с ошибками ${failed}` : ''}.`);
  return { done, failed };
}

// Дослать на VPS всё, чего там ещё нет. Сбой пачки прогон не валит: дошлёт следующий.
async function deliver(db, index, tasks) {
  const unsent = db.prepare(`SELECT v.task_id, v.embedding, m.text_hash, m.model FROM ${index.table} v
    JOIN ${index.meta} m ON m.task_id = v.task_id WHERE m.pushed_hash IS NOT m.text_hash`);
  const sent = db.prepare(`UPDATE ${index.meta} SET pushed_hash = ? WHERE task_id = ?`);
  let pushed = 0;
  let lost = 0;
  const flush = async () => {
    const rows = unsent.all();
    for (let i = 0; i < rows.length; i += PUSH_BATCH) {
      const batch = rows.slice(i, i + PUSH_BATCH);
      const vectors = batch.map(({ task_id, embedding, text_hash, model }) => ({
        task_id, text_hash, model, vec: Array.from(new Float32Array(embedding.buffer, embedding.byteOffset, DIM)),
      }));
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await pushVectors(index, vectors);
          db.transaction(() => batch.forEach(({ task_id, text_hash }) => sent.run(text_hash, task_id)))();
          pushed += batch.length;
          break;
        } catch (e) {
          if (attempt < 3) { await wait(2000 * attempt); continue; }
          lost += batch.length;
          log(`\n   ⚠ не удалось отправить пачку (${batch.length}): ${e.message}`);
        }
      }
      same(`   отправлено ${pushed} из ${rows.length}   `);
    }
    if (rows.length) log('');
  };
  await flush();
  try {
    const remote = await pruneRemote(index, tasks.map(({ id }) => id));
    log(`   Отправлено ${pushed}; на VPS убрано ${remote.pruned}, осталось ${remote.total}`);
    // Самосверка: VPS назвал задачи, которых у него нет, — дослать.
    const missing = remote.missing_on_vps || [];
    if (missing.length && !lost) {
      log(`   ⚠ На VPS не хватает ${missing.length} — досылаю...`);
      db.transaction(() => missing.forEach((id) => sent.run(null, id)))();
      await flush();
    }
  } catch (e) {
    lost ||= 1;
    log(`   ⚠ сверка с VPS прервана: ${e.message} (повторный запуск долечит)`);
  }
  return { pushed, lost };
}

// ── главный сценарий ─────────────────────────────────────────────────────────
async function main() {
  if (HELP) { printHelp(); return; }

  hr();
  log('📊 Индексация векторного поиска Lemma');
  log(`   Режим: ${FULL ? 'ПОЛНЫЙ пересчёт всех задач' : 'инкремент (только новые/изменённые)'}`
    + `${PUSH ? ' · с отправкой на VPS' : ' · ТОЛЬКО локально (без VPS)'}${FORCE_DEDUP ? ' · + пересчёт дублей' : ''}`);
  hr();
  if (!(await preflight())) {
    log('\n⛔ Остановлено: окружение не готово (см. выше).');
    process.exitCode = 1;
    return;
  }

  log('\nЗагружаю задачи из PocketBase...');
  const tasks = [];
  for await (const task of allTasks()) tasks.push(task);
  log(`   Задач: ${tasks.length}`);
  if (!tasks.length) throw new Error('банк пуст — так не бывает, индекс не трогаю');

  const db = openVecDb();
  const total = { done: 0, failed: 0, pushed: 0, lost: 0 };
  for (const index of INDEXES) {
    log(`\n▶ Индекс: ${index.label}`);
    const counted = await compute(db, index, tasks);
    const sent = PUSH ? await deliver(db, index, tasks) : { pushed: 0, lost: 0 };
    for (const part of [counted, sent]) for (const key of Object.keys(part)) total[key] += part[key];
  }

  if (PUSH && (UPLOAD_CLUSTERS_ONLY || FORCE_DEDUP)) {
    try {
      if (!UPLOAD_CLUSTERS_ONLY) {
        log('\nПересчитываю кластеры дублей (KNN по всему банку, ~35 мин на 27k задач)...');
        const clusters = computeClusters(db, new Map(tasks.map((task) => [task.id, task])));
        // Сначала на диск, потом на VPS: если заливка упадёт (сеть/DNS), кластеры
        // доставляются повторным запуском с `--upload-clusters`.
        fs.writeFileSync(CLUSTERS_FILE, JSON.stringify(clusters));
        log(`   кластеров: ${clusters.length} → data/dedup-clusters.json`);
      }
      const rc = await uploadClusters(JSON.parse(fs.readFileSync(CLUSTERS_FILE, 'utf8')));
      log(`   ✓ Кластеры залиты: ${rc.exact_dup} точных + ${rc.param_family} параметрических.`);
    } catch (e) {
      total.lost += 1;
      log(`   ⚠ кластеры не залиты: ${e.message}`);
      log('     если они посчитаны — дошлите: node index.mjs --push --upload-clusters');
    }
  }
  db.close();

  const incomplete = total.failed > 0 || total.lost > 0;
  hr();
  log(`${incomplete ? '⚠ Завершено, но НЕ всё' : '✅ Готово'} за ${fmtSec(Date.now() - START)}`);
  log(`   Посчитано векторов: ${total.done}${PUSH ? `  ·  отправлено на VPS: ${total.pushed}` : ''}`);
  if (!PUSH) log('   ⚠ Сайт читает данные с VPS — запустите с флагом --push.');
  if (incomplete) {
    log('   Запустите ещё раз — досчитает и дошлёт недостающее.');
    process.exitCode = 1;
  }
  hr();
}

main().catch((e) => {
  log(`\n❌ Ошибка: ${e.message}`);
  process.exit(1);
});
