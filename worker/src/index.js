// 《相遇》報告 Worker
// 遊戲在玩家解鎖進階報告時，把當天的照顧紀錄送到這裡；這裡交給 Gemini 寫成報告的四個段落再傳回去。
// 分數、等級都由遊戲用規則算好，Gemini 只負責寫文字。Gemini 金鑰只存在 Cloudflare 的 secret 裡。

const SYSTEM = `你是《相遇》「領養準備評估報告」的撰寫者。讀者是第一次想養狗、剛在遊戲裡模擬照顧狗狗一天的台灣年輕人。

寫作規則：
1. 只根據使用者訊息裡的 JSON 資料寫。不要編造沒發生的事件、時間、數字或狗狗特質。
2. 分數和等級已由系統算好，不要重新評分，也不要改動任何數字。
3. 不做醫療診斷。提到健康、飲食、用藥時，提醒以獸醫建議為準。
4. 使用繁體中文和台灣用語。語氣溫暖、誠實、具體，不說教，不用表情符號。
5. 稱玩家為「你」，稱狗狗為牠的名字。
6. 只輸出指定格式的 JSON，不要輸出其他文字。

資料欄位的意思（很重要）：
- facts 和 logs 是今天真的發生的事。總評和日記只能把這兩欄裡的事寫成「已經發生」。
- facts 裡次數為 0 的狀況（例如拆家 0 次、尿在地上 0 次）今天沒有發生，絕對不能寫成發生過。獨處時間以 facts 為準，不要誇大。
- decisions 是遊戲裡的突發情境、玩家的選擇和「可能的結果」，這些都還沒真的發生；可以在總評、待辦提到這個選擇可能的影響，日記不要把情境或結果寫成已經發生。
- concerns 是依玩家生活條件推估的風險，今天不一定發生；適合放進待辦和提問，不能寫成今天發生的事。
- 日記裡提到的時間和事件要和 logs 一致。`;

const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '總評，2 到 3 句、60 到 110 字。前面已經有一句介紹飼主類型，這裡不要再提類型，也不要用「你今天」開頭。先肯定做得最好的一項，再點出最需要加強的一項和原因，最後給一個具體的下一步。' },
    diary: { type: 'string', description: '狗狗日記。用狗狗的第一人稱「我」，稱玩家為「你」，100 到 160 字，只用 logs 裡的事寫出 2 到 3 個具體時刻。' },
    todo: {
      type: 'array', minItems: 3, maxItems: 3,
      description: '領養前最需要先處理的 3 件事，優先處理今天真的發生的狀況。',
      items: { type: 'object', properties: { title: { type: 'string', description: '14 字以內' }, how: { type: 'string', description: '具體做法，40 字以內' } }, required: ['title', 'how'] }
    },
    questions: { type: 'array', minItems: 5, maxItems: 5, description: '去收容所見狗時要問的 5 個問題，依這隻狗和玩家的生活挑選，每題 30 字以內。', items: { type: 'string' } }
  },
  required: ['summary', 'diary', 'todo', 'questions']
};

// Gemini 的參數名稱偶爾會改：依序試三種寫法，遇到 400（參數不認得）或格式不對就換下一種
const TRIES = [
  { schema: true, think: true },
  { schema: true, think: false },
  { schema: false, think: false }
];

// 模型清單：寫在前面的先問
const models = env => String(env.MODEL || 'gemini-3.5-flash-lite').split(',').map(x => x.trim()).filter(Boolean);

async function askGemini(env, input, t, model, signal) {
  const cfg = { responseMimeType: 'application/json' };
  if (t.schema) cfg.responseJsonSchema = SCHEMA;
  if (t.think) cfg.thinkingConfig = { thinkingLevel: 'MINIMAL' };
  const body = {
    systemInstruction: { parts: [{ text: SYSTEM + (t.schema ? '' : '\n\n輸出格式（JSON Schema）：\n' + JSON.stringify(SCHEMA)) }] },
    contents: [{ role: 'user', parts: [{ text: '今天的遊戲紀錄：\n' + JSON.stringify(input) }] }],
    generationConfig: cfg
  };
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
    body: JSON.stringify(body),
    signal
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    // 額度用完時，details 會寫是哪一種額度（每分鐘或每天）、上限多少、多久後可以再試
    const d = (data.error && Array.isArray(data.error.details)) ? data.error.details : [];
    const q = d.flatMap(x => x.violations || []).map(x => (x.quotaId || '?') + '=' + (x.quotaValue || '?')).join(', ');
    const wait = (d.find(x => x.retryDelay) || {}).retryDelay;
    throw new Error('gemini ' + r.status + ': ' + (q ? '[' + q + (wait ? '; retry ' + wait : '') + '] ' : '') + String((data.error && data.error.message) || '').slice(0, 300));
  }
  const parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
  const text = parts.filter(p => !p.thought).map(p => p.text || '').join('').trim();
  return JSON.parse(text.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));
}

function clean(o) {
  const s = (x, n) => (typeof x === 'string' ? x.trim().slice(0, n) : '');
  const out = {
    summary: s(o && o.summary, 240),
    diary: s(o && o.diary, 360),
    todo: (Array.isArray(o && o.todo) ? o.todo : []).slice(0, 3).map(t => ({ title: s(t && t.title, 30), how: s(t && t.how, 90) })).filter(t => t.title && t.how),
    questions: (Array.isArray(o && o.questions) ? o.questions : []).slice(0, 5).map(q => s(q, 60)).filter(Boolean)
  };
  if (!out.summary || !out.diary || out.todo.length < 3 || out.questions.length < 3) throw new Error('incomplete');
  return out;
}

// 問一個模型：依序試三種參數寫法，400（參數不認得）或格式不對就換下一種；其他錯誤交給 write 換模型
async function tryModel(env, input, model, signal) {
  let last;
  for (let i = 0; i < TRIES.length; i++) {
    try { return { report: clean(await askGemini(env, input, TRIES[i], model, signal)), via: i, model }; }
    catch (e) {
      last = e;
      const m = String((e && e.message) || e);
      if (!(/^gemini 400/.test(m) || e instanceof SyntaxError || m === 'incomplete')) throw e;
    }
  }
  throw last;
}

// 錯誤訊息只留重點；額度用完（429）時留下是哪一種額度、上限多少、多久後可以再試
function brief(e) {
  const m = String((e && e.message) || e);
  const q = m.match(/^gemini \d+: \[[^\]]*\]/);
  return q ? q[0] : m.slice(0, 80);
}

// 遊戲最多等 24 秒，所以這裡 21 秒內一定回覆。
// Gemini 有時會卡住很久才回錯誤，所以不能一個一個等：
// 先問第一個模型；失敗就馬上換下一個，2.5 秒還沒寫好也先同時問下一個。誰先寫好就用誰，其他的取消。
// 全部都失敗時，隔 1.2 秒再輪一次。
const BUDGET = 21000, HEDGE = 2500;
function write(env, input, list) {
  const queue = list.concat(list), errs = [], ctrls = [], t0 = Date.now();
  let next = 0, running = 0, done = false, hedge, stop;
  return new Promise((resolve, reject) => {
    const finish = (fn, v) => {
      if (done) return;
      done = true; clearInterval(hedge); clearTimeout(stop); ctrls.forEach(c => c.abort()); fn(v);
    };
    const fail = () => finish(reject, new Error(errs.join(' | ') || 'no-model'));
    const launch = () => {
      if (done || next >= queue.length || Date.now() - t0 > BUDGET - 5000) return false;
      const model = queue[next++], ac = new AbortController();
      ctrls.push(ac); running++;
      tryModel(env, input, model, ac.signal).then(
        out => finish(resolve, Object.assign(out, { ms: Date.now() - t0, skipped: errs })),
        e => {
          running--;
          if (done) return;
          errs.push(model + ' → ' + brief(e) + ' @' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
          const again = () => { if (!launch() && running === 0) fail(); };
          if (next >= list.length) setTimeout(again, 1200); else again();
        }
      );
      return true;
    };
    launch();
    hedge = setInterval(launch, HEDGE);
    stop = setTimeout(() => { errs.push('timeout @' + BUDGET / 1000 + 's'); fail(); }, BUDGET);
  });
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean);
    const ok = allowed.includes(origin);
    const cors = ok
      ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
      : { Vary: 'Origin' };
    const json = (obj, status) => new Response(JSON.stringify(obj), { status: status || 200, headers: Object.assign({}, cors, { 'Content-Type': 'application/json; charset=utf-8' }) });

    if (req.method === 'OPTIONS') return new Response(null, { status: ok ? 204 : 403, headers: cors });
    // 用瀏覽器打開 Worker 網址可以檢查設定：key 為 true 代表金鑰已放好（不會顯示金鑰本身）
    if (req.method === 'GET') {
      // 網址後面加 ?models 可以列出這把金鑰能用的模型名稱
      if (new URL(req.url).searchParams.has('models') && env.GEMINI_API_KEY) {
        const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: { 'x-goog-api-key': env.GEMINI_API_KEY } });
        const d = await r.json().catch(() => ({}));
        return json({ ok: r.ok, models: (d.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace('models/', '')) });
      }
      return json({ ok: true, service: 'xiangyu-report', models: models(env), key: !!env.GEMINI_API_KEY });
    }
    if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
    if (!ok) return json({ ok: false, error: 'origin' }, 403);
    if (!env.GEMINI_API_KEY) return json({ ok: false, error: 'no-key' }, 500);

    const raw = await req.text();
    if (raw.length > 16000) return json({ ok: false, error: 'too-large' }, 413);
    let input;
    try { input = JSON.parse(raw); } catch (e) { return json({ ok: false, error: 'bad-json' }, 400); }
    if (!input || !input.dog || !input.dog.name) return json({ ok: false, error: 'missing-dog' }, 400);

    // 測試用：網址加 ?model=名稱 只問清單裡的那一個模型
    const only = new URL(req.url).searchParams.get('model');
    const list = only && models(env).includes(only) ? [only] : models(env);
    try {
      const out = await write(env, input, list);
      return json({ ok: true, model: out.model, via: out.via, ms: out.ms, skipped: out.skipped, report: out.report });
    } catch (e) {
      return json({ ok: false, error: String((e && e.message) || e).slice(0, 300) }, 502);
    }
  }
};
