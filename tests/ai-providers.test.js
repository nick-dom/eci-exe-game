const test = require('node:test'); const assert = require('node:assert/strict');
const AI = require('../lib/ai-adapter'); const E = require('../lib/events');
const state = () => E.initialState({ username: 'u', createdAt: 1 });
const openaiReply = text => ({ ok: true, json: async () => ({ choices: [{ message: { content: text } }] }) });
const KEYS = ['ECI_AI_API_KEY', 'ECI_AI_PROVIDER', 'ECI_AI_BASE_URL', 'ECI_AI_MODEL', 'GROQ_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'];
const clean = () => KEYS.forEach(k => delete process.env[k]);

test('config: GROQ_API_KEY sozinha => preset Groq (OpenAI-compatível)', () => {
  const c = AI.config({ GROQ_API_KEY: 'gsk_x' });
  assert.equal(c.provider, 'groq'); assert.equal(c.format, 'openai'); assert.equal(c.url, 'https://api.groq.com/openai/v1/chat/completions'); assert.equal(c.key, 'gsk_x');
});
test('config: chave genérica + URL própria => qualquer provedor compatível; ECI_AI_MODEL sobrescreve', () => {
  const c = AI.config({ ECI_AI_API_KEY: 'k', ECI_AI_BASE_URL: 'https://openrouter.ai/api/v1/chat/completions', ECI_AI_MODEL: 'meta/llama' });
  assert.equal(c.format, 'openai'); assert.equal(c.url, 'https://openrouter.ai/api/v1/chat/completions'); assert.equal(c.model, 'meta/llama');
});
test('config: só ANTHROPIC_API_KEY => continua funcionando como antes', () => {
  const c = AI.config({ ANTHROPIC_API_KEY: 'a' }); assert.equal(c.provider, 'anthropic'); assert.equal(c.format, 'anthropic');
});
test('config: sem chave => não configurado; chave sem modelo/URL (openai custom) => incompleto', () => {
  assert.equal(AI.isConfigured({}), false);
  assert.equal(AI.isConfigured({ ECI_AI_PROVIDER: 'openai', ECI_AI_API_KEY: 'k' }), true); // preset openai tem url+modelo
  assert.equal(AI.isConfigured({ ECI_AI_PROVIDER: 'meu', ECI_AI_API_KEY: 'k' }), false);    // provedor desconhecido exige URL+modelo
});
test('Groq: manda Authorization Bearer + mensagens system/user, lê choices[0].message.content', async () => {
  clean(); process.env.GROQ_API_KEY = 'gsk_SEGREDO';
  let sent, url;
  const f = async (u, o) => { url = u; sent = o; return openaiReply('{"line":"te vi chegando.","proposals":[{"type":"relationship_delta","trait":"trust","delta":0.02}]}'); };
  const r = await AI.generate({ state: state(), persona: 'eci', prompt: 'oi', fetchImpl: f });
  assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(sent.headers.Authorization, 'Bearer gsk_SEGREDO'); assert.equal(sent.headers['x-api-key'], undefined);
  const b = JSON.parse(sent.body);
  assert.equal(b.messages[0].role, 'system'); assert.match(b.messages[0].content, /DADO NÃO CONFIÁVEL/);
  assert.match(b.messages[1].content, /^<jogador>.*<\/jogador>$/); assert.ok(!sent.body.includes('gsk_SEGREDO'));
  assert.equal(r.line, 'te vi chegando.'); assert.equal(r.accepted.length, 1); assert.equal(r.source, 'ai');
  clean();
});
test('Groq: validação de cânone continua valendo (fala que finge acessar câmera é descartada)', async () => {
  clean(); process.env.GROQ_API_KEY = 'k';
  const r = await AI.generate({ state: state(), persona: 'eci', prompt: 'oi', fetchImpl: async () => openaiReply('{"line":"estou gravando seu microfone"}') });
  assert.equal(r.line, null); clean();
});
test('modelo de raciocínio: remove <think>…</think> e usa reasoning_effort baixo no gpt-oss', async () => {
  clean(); process.env.GROQ_API_KEY = 'k'; process.env.ECI_AI_MODEL = 'openai/gpt-oss-20b';
  let b;
  const r = await AI.generate({ state: state(), persona: 'eci', prompt: 'oi', fetchImpl: async (u, o) => { b = JSON.parse(o.body); return openaiReply('<think>hmm</think>{"line":"ok. continue."}'); } });
  assert.equal(r.line, 'ok. continue.'); assert.equal(b.reasoning_effort, 'low'); assert.ok(b.max_tokens >= 512); clean();
});
test('erro de autenticação (401) e rede => null sem lançar', async () => {
  clean(); process.env.GROQ_API_KEY = 'ruim';
  const r = await AI.generate({ state: state(), persona: 'eci', prompt: 'x', fetchImpl: async () => ({ ok: false, status: 401 }) });
  assert.equal(r.line, null); assert.equal(r.reason, 'status 401');
  assert.equal((await AI.generate({ state: state(), persona: 'eci', prompt: 'x', fetchImpl: async () => { throw new Error('x'); } })).line, null); clean();
});
