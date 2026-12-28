// The only code that talks to an AI. Each caller is given one person's connection, and never falls back to anyone else's.
import { spawn, execFile } from 'node:child_process'; import { promisify } from 'node:util'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'
export class AiUnavailable extends Error { constructor(reason) { super(reason); this.reason = reason } }
export const NAMES = { chatgpt: 'ChatGPT', gemini: 'Gemini', openrouter: 'OpenRouter', claude: 'Claude' }, DRAWS = ['chatgpt', 'gemini', 'openrouter']
export const BASE = { gemini: 'https://generativelanguage.googleapis.com/v1beta', openrouter: 'https://openrouter.ai/api/v1' }
const TYPE = { '.png': 'image/png', '.jpg': 'image/jpeg' }, run = promisify(execFile), no = r => new AiUnavailable(r)
const WONT = n => `${n} would not make this picture. Try a different photo of yourself, fully clothed and facing the camera.`

// Programs started for each profile, so deleting a profile can stop them first.
const running = new Map(), halts = new Map(), halt = lane => halts.get(lane) || halts.set(lane, new AbortController()).get(lane), shut = lane => { if (halt(lane).signal.aborted) throw no('That profile is being deleted.') }
function start(lane, cmd, args, o) { shut(lane); const p = spawn(cmd, args, { ...o, detached: true }), set = running.get(lane) || running.set(lane, new Set()).get(lane), one = { p, done: new Promise(r => { p.once('close', r); p.once('error', r) }) }; set.add(one); one.done.then(() => set.delete(one)); p.stdin?.on('error', () => {}); return p }
export const kill = p => { try { process.kill(-p.pid, 'SIGKILL') } catch {} }
/** Stops this profile's AI work and lets nothing new begin, until openLane. */
export async function stopAll(lane) { halt(lane).abort(); const l = [...running.get(lane) || []]; for (const { p } of l) kill(p); await Promise.all(l.map(x => x.done)) }
export const openLane = lane => { if (halts.get(lane)?.signal.aborted) halts.delete(lane) }, killEverything = () => { for (const set of running.values()) for (const { p } of set) kill(p) }
function collect(p, input, timeout) {
  return new Promise(res => {
    let out = '', err = '', late = false; const t = setTimeout(() => { late = true; kill(p) }, timeout)
    p.stdout.on('data', d => { if (out.length < 4e6) out += d }); p.stderr.on('data', d => { if (err.length < 4000) err += d })
    p.on('error', () => { clearTimeout(t); res({ missing: true }) }); p.on('close', code => { clearTimeout(t); res({ code, out, err, late }) }); p.stdin.end(input)
  })
}
const lines = s => s.split('\n').flatMap(l => { try { return [JSON.parse(l)] } catch { return [] } })
const talk = m => m.map(x => `${x.role === 'user' ? 'Person' : 'You'}: ${x.text}`).join('\n\n')

// ---- ChatGPT, through OpenAI's own Codex program and the plan that person signs in to.
const CODEX = [process.execPath, fileURLToPath(new URL('../node_modules/@openai/codex/bin/codex.js', import.meta.url))]
const env = (drop, more = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !drop.test(k))), ...more }), codexEnv = home => env(/^(CODEX|OPENAI)/, { CODEX_HOME: home })
const STORE = ['-c', 'cli_auth_credentials_store="file"']
// It answers and draws. It gets no shell, files, browser, apps, web search or memory.
const OFF = 'shell_tool unified_exec view_image apps plugins remote_plugin hooks browser_use browser_use_external in_app_browser computer_use memories multi_agent goals tool_suggest shell_snapshot skill_mcp_dependency_install'.split(' ')
async function codex({ home, lane, cmd = CODEX }, { prompt, images = [], schema, out }, timeout) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'closet-ai-')); let thread
  try {
    const a = [...cmd.slice(1), 'exec', ...images.flatMap(i => ['-i', i]), ...[...OFF, ...(out ? [] : ['image_generation', 'code_mode_host'])].flatMap(f => ['--disable', f]), '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '-s', 'read-only', '--json', '-c', 'web_search="disabled"', '-c', 'model_reasoning_effort="low"', '-c', 'project_doc_max_bytes=0', ...STORE]
    if (schema) { const f = path.join(tmp, 'schema.json'); fs.writeFileSync(f, JSON.stringify(schema)); a.push('--output-schema', f) }
    const r = await collect(start(lane, cmd[0], [...a, '-'], { cwd: tmp, env: codexEnv(home) }), prompt, timeout), ev = lines(r.out || ''), text = ev.filter(e => e.item?.type === 'agent_message' && e.type === 'item.completed').at(-1)?.item.text || ''
    thread = ev.find(e => e.type === 'thread.started')?.thread_id; if (!/^[\w-]{20,60}$/.test(thread || '')) thread = null
    if (r.missing) throw no('The ChatGPT connector is not installed. Run ./install.sh again.')
    if (r.late) throw no(out ? 'ChatGPT took too long to make the picture. Try again.' : 'ChatGPT took too long to answer.')
    const bad = `${ev.filter(e => e.type === 'error' || e.type === 'turn.failed').map(e => e.message || e.error?.message).join(' ')} ${r.code ? r.err : ''}`
    if (r.code || !ev.some(e => e.type === 'turn.completed')) throw no(/usage limit|rate.?limit|429|quota/i.test(bad) ? 'Your ChatGPT plan has reached its limit for now.' : /not logged in|log ?in|sign ?in|401|unauthor|refresh token/i.test(bad) ? 'Your ChatGPT sign-in has ended. Connect it again in You.' : 'ChatGPT could not be reached.')
    if (!out) return text
    const dir = thread && path.join(home, 'generated_images', thread), pics = dir && fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.(png|jpe?g|webp)$/i.test(f)).map(f => path.join(dir, f)).sort((x, y) => fs.statSync(y).mtimeMs - fs.statSync(x).mtimeMs) : []
    if (!pics.length) throw no(/limit|quota/i.test(text) ? 'Your ChatGPT plan has reached its picture limit for now.' : /can.?t|cannot|unable|policy|safety/i.test(text) ? WONT('ChatGPT') : 'ChatGPT could not make the picture. Try again.')
    fs.copyFileSync(pics[0], out)
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); if (out && thread) fs.rmSync(path.join(home, 'generated_images', thread), { recursive: true, force: true }) }
}
export const macCodexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex')
export const codexReady = (home, { cmd = CODEX } = {}) => new Promise(res => { if (!fs.existsSync(home)) return res(false); execFile(cmd[0], [...cmd.slice(1), 'login', 'status'], { env: codexEnv(home), timeout: 15000 }, (e, o, r) => res(!e && /ChatGPT/i.test(`${o}${r}`))) })
/** Starts OpenAI's own sign-in. The person types the code on OpenAI's page; this app never sees their password. */
export function codexLogin({ home, lane, cmd = CODEX }) {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 }); const p = start(lane, cmd[0], [...cmd.slice(1), 'login', ...STORE, '--device-auth'], { cwd: home, env: codexEnv(home), stdio: ['ignore', 'pipe', 'pipe'] }); let seen = ''
  const s = { state: 'starting', stop: () => { if (s.state !== 'done') s.state = 'stopped'; kill(p) } }, t = setTimeout(() => { if (s.state !== 'done') s.state = 'expired'; kill(p) }, 15 * 60e3); t.unref()
  const look = d => { seen = (seen + d).slice(-6000); const x = seen.replace(/\x1b\[[0-9;]*m/g, ''), u = x.match(/https:\/\/auth\.openai\.com\/[\w/.?=&-]+/), c = x.match(/^\s*([A-Z0-9]{4}-[A-Z0-9]{4,6})\s*$/m); if (u && c && s.state === 'starting') Object.assign(s, { state: 'waiting', url: u[0], code: c[1] }) }
  p.stdout.on('data', look); p.stderr.on('data', look)
  s.finished = new Promise(res => { const end = code => { clearTimeout(t); if (['starting', 'waiting'].includes(s.state)) s.state = code === 0 ? 'done' : 'failed'; res(s.state) }; p.on('close', end); p.on('error', () => end(1)) }); return s
}
export const codexLogout = (home, { cmd = CODEX } = {}) => new Promise(res => execFile(cmd[0], [...cmd.slice(1), 'logout', ...STORE], { env: codexEnv(home), timeout: 15000 }, () => res()))

// ---- Claude, through Anthropic's own Claude Code program and the plan it is signed in to on this Mac.
const CLAUDE = () => [['.npm-global/bin/claude', '.local/bin/claude', '.claude/local/claude'].map(p => path.join(os.homedir(), p)).concat('/opt/homebrew/bin/claude', '/usr/local/bin/claude').find(fs.existsSync) || 'claude'], claudeEnv = () => env(/^(CLAUDE|ANTHROPIC)/)
async function claude({ lane, cmd = CLAUDE() }, { instructions, messages, schema }, timeout) {
  const last = messages.at(-1), past = talk(messages.slice(0, -1)), content = [...(last.images || []).map(f => ({ type: 'image', source: { type: 'base64', media_type: TYPE[path.extname(f)], data: fs.readFileSync(f).toString('base64') } })), { type: 'text', text: past ? `${past}\n\nPerson: ${last.text}` : last.text }]
  const r = await collect(start(lane, cmd[0], [...cmd.slice(1), '-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', 'sonnet', '--tools', '', '--no-session-persistence', '--setting-sources', '', '--strict-mcp-config', '--disable-slash-commands', '--system-prompt', instructions, '--json-schema', JSON.stringify(schema)], { cwd: os.tmpdir(), env: claudeEnv() }), JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n', timeout)
  if (r.missing) throw no('Claude is not installed on this Mac.'); if (r.late) throw no('Claude took too long to answer.')
  const e = lines(r.out).findLast(x => x.type === 'result'); if (e && !e.is_error && e.structured_output) return e.structured_output
  const why = `${e?.result || ''} ${r.err}`; throw no(/log ?in|auth|credential|401/i.test(why) ? 'Claude is not signed in on this Mac.' : /limit|429/i.test(why) ? 'Your Claude plan has reached its limit for now.' : 'Claude could not answer.')
}
export const claudeReady = ({ cmd = CLAUDE() } = {}) => new Promise(res => execFile(cmd[0], [...cmd.slice(1), 'auth', 'status'], { env: claudeEnv(), timeout: 15000 }, (_, out) => { try { res(JSON.parse(out).loggedIn === true) } catch { res(false) } }))

// ---- Gemini and OpenRouter, with that person's own key.
async function http(who, key, p, body, timeout = 90000, lane) {
  shut(lane)
  let r, j; const n = NAMES[who]
  try { r = await fetch(BASE[who] + p, { method: body ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.any([AbortSignal.timeout(timeout), halt(lane).signal]), headers: { ...(who === 'gemini' ? { 'x-goog-api-key': key } : key ? { authorization: 'Bearer ' + key } : {}), 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); j = await r.json() } catch (e) { throw no(e.name === 'TimeoutError' ? `${n} took too long to answer.` : `${n} could not be reached.`) }
  const e = j?.error, code = r.ok ? Number(e?.code) || 0 : r.status; if (r.ok && !e) return j
  const m = `${e?.status || ''} ${e?.message || ''} ${JSON.stringify(e?.details || e?.metadata || '')}`
  throw no(/API_KEY_INVALID|API key not valid/i.test(m) || code === 401 ? `${n} did not accept that key. Check it and connect again in You.` : code === 402 ? 'Your OpenRouter account has no credit left.' : code === 429 || /RESOURCE_EXHAUSTED/.test(m) ? (who === 'gemini' ? 'Your Gemini key has reached its limit. Pictures also need billing turned on in Google AI Studio.' : 'OpenRouter is limiting requests for now. Try again shortly.') : /data policy|No endpoints/i.test(m) ? 'OpenRouter has no provider that fits your privacy settings for this model.' : /moderation|safety|prohibited/i.test(m) ? `${n} would not answer that.` : /location is not supported/i.test(m) ? 'Gemini keys are not available in your country.' : code === 403 ? `Your ${n} key is not allowed to do this.` : `${n} returned an error.`)
}
/** Photos are made small enough to send. */
async function data(file) {
  let f = file, tmp; if (fs.statSync(file).size > 9e5) { tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'closet-ai-')), 'p' + path.extname(file)); await run('/usr/bin/sips', ['-Z', '1100', file, '--out', tmp]); f = tmp }
  try { return { type: TYPE[path.extname(file)] || 'image/jpeg', b64: fs.readFileSync(f).toString('base64') } } finally { if (tmp) fs.rmSync(path.dirname(tmp), { recursive: true, force: true }) }
}
const inline = async f => { const d = await data(f); return { inlineData: { mimeType: d.type, data: d.b64 } } }, link = async f => { const d = await data(f); return { type: 'image_url', image_url: { url: `data:${d.type};base64,${d.b64}` } } }
async function gemini({ key, text, lane }, { instructions, messages, schema }, timeout) {
  const contents = await Promise.all(messages.map(async m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }, ...await Promise.all((m.images || []).map(inline))] })))
  const j = await http('gemini', key, `/models/${text}:generateContent`, { systemInstruction: { parts: [{ text: instructions }] }, contents, generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema } }, timeout, lane)
  if (j.promptFeedback?.blockReason) throw no('Gemini would not answer that.'); return (j.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('')
}
async function geminiDraw({ key, image, lane }, { prompt, images, out }, timeout) {
  const j = await http('gemini', key, `/models/${image}:generateContent`, { contents: [{ role: 'user', parts: [{ text: prompt }, ...await Promise.all(images.map(inline))] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '2:3' } } }, timeout, lane), c = j.candidates?.[0], b = c?.content?.parts?.find(p => p.inlineData && !p.thought)?.inlineData.data
  if (!b) throw no(j.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCK|SPII/.test(c?.finishReason) ? WONT('Gemini') : 'Gemini could not make the picture. Try again.'); fs.writeFileSync(out, Buffer.from(b, 'base64'), { mode: 0o600 })
}
const PRIVATE = { data_collection: 'deny' }
async function openrouter({ key, text, lane }, { instructions, messages, schema }, timeout) {
  const list = await Promise.all(messages.map(async m => ({ role: m.role, content: m.images?.length ? [{ type: 'text', text: m.text }, ...await Promise.all(m.images.map(link))] : m.text })))
  const j = await http('openrouter', key, '/chat/completions', { model: text, messages: [{ role: 'system', content: instructions }, ...list], response_format: { type: 'json_schema', json_schema: { name: 'reply', strict: true, schema } }, provider: { ...PRIVATE, require_parameters: true } }, timeout, lane)
  const c = j.choices?.[0]; if (c?.error) throw no('OpenRouter returned an error.'); return c?.message?.content || ''
}
async function openrouterDraw({ key, image, lane }, { prompt, images, out }, timeout) {
  const j = await http('openrouter', key, '/images', { model: image, prompt, input_references: await Promise.all(images.map(link)), aspect_ratio: '2:3', response_format: 'b64_json', n: 1, provider: PRIVATE }, timeout, lane), b = j.data?.[0]?.b64_json
  if (!b) throw no('OpenRouter could not make the picture. Try again.'); fs.writeFileSync(out, Buffer.from(b, 'base64'), { mode: 0o600 })
}
const pickModel = (have, want, like) => want.find(m => have.includes(m)) || have.find(m => like.test(m)) || null
/** Checks a key and chooses models it can really use. */
export async function checkKey(who, key, lane) {
  if (who === 'gemini') { const all = ((await http('gemini', key, '/models?pageSize=1000', null, 20000, lane)).models || []).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name.replace('models/', '')); return { text: pickModel(all, ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-flash-lite'], /^gemini-[\d.]+-flash(-lite)?$/), image: pickModel(all, ['gemini-3.1-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-2.5-flash-image'], /^gemini-.*flash.*image$/) } }
  await http('openrouter', key, '/key', null, 20000, lane)
  const [t, i] = await Promise.all(['/models', '/images/models'].map(p => http('openrouter', '', p, null, 20000, lane))), texts = t.data.filter(m => m.architecture?.input_modalities?.includes('image') && m.supported_parameters?.includes('structured_outputs')).map(m => m.id)
  return { text: pickModel(texts, ['google/gemini-3.5-flash-lite', 'google/gemini-3.1-flash-lite', 'google/gemini-2.5-flash-lite'], /^google\/gemini-[\d.]+-flash(-lite)?$/), image: pickModel(i.data.map(m => m.id), ['google/gemini-3.1-flash-image', 'google/gemini-3.1-flash-lite-image', 'openai/gpt-image-2'], /^google\/gemini-.*image$/) }
}

export async function answer(c, req, timeout = 90000) {
  if (!c?.provider) throw no('No AI is connected yet. Connect one in You.')
  const n = NAMES[c.provider]; let t
  try { t = await (c.provider === 'chatgpt' ? codex(c, { prompt: `Follow these instructions:\n${req.instructions}\n\nThe conversation so far:\n${talk(req.messages)}\n\nAnswer the last message using only what is above and any attached photo. Do not use tools.`, images: req.messages.at(-1)?.images, schema: req.schema }, timeout) : { claude, gemini, openrouter }[c.provider](c, req, timeout)) } catch (e) { if (e instanceof AiUnavailable) throw e; throw no(`${n} could not answer.`) }
  if (typeof t === 'object') return t; try { const v = JSON.parse(t); if (v && typeof v === 'object') return v } catch {} throw no(`${n} gave an answer I could not read.`)
}
export async function draw(c, { prompt, images, out }, timeout = 200000) {
  if (!c?.provider) throw no('Connect ChatGPT, Gemini or OpenRouter in You to see clothes on yourself.')
  try { if (c.provider === 'chatgpt') return await codex(c, { prompt: `Use your image generation tool once to make one portrait picture, 2:3. Then reply with only the word done.\n\n${prompt}`, images, out }, timeout); return await { gemini: geminiDraw, openrouter: openrouterDraw }[c.provider](c, { prompt, images, out }, timeout) } catch (e) { if (e instanceof AiUnavailable) throw e; throw no(`${NAMES[c.provider]} could not make the picture. Try again.`) }
}
