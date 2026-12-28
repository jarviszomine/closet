// Stands in for OpenAI's Codex program. Writes down how it was called.
import fs from 'node:fs'; import path from 'node:path'
const [log, ...argv] = process.argv.slice(2), mode = process.env.FAKE || '', say = o => console.log(JSON.stringify(o)), id = '01a2bbca-416c-7093-9cd8-da5d48dd8c0c', home = process.env.CODEX_HOME
if (argv[0] === 'login') { if (argv[1] === 'status') { console.log(mode === 'out' ? 'Not logged in' : 'Logged in using ChatGPT'); process.exit(mode === 'out' ? 1 : 0) }
  console.log('1. Open this link\n   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m\n2. Enter this one-time code\n   \x1b[94mABCD-12345\x1b[0m\n'); setTimeout(() => process.exit(0), mode === 'hang' ? 60000 : 150) }
else {
  let input = ''; process.stdin.on('data', d => input += d).on('end', () => {
    const f = argv[argv.indexOf('--output-schema') + 1]; fs.writeFileSync(log, JSON.stringify({ argv, input, home, env: Object.keys(process.env).filter(k => /^(OPENAI|CODEX)/.test(k)), schema: argv.includes('--output-schema') && JSON.parse(fs.readFileSync(f)) })); say({ type: 'thread.started', thread_id: id })
    if (mode === 'hang') return setTimeout(() => {}, 60000)
    if (mode === 'limit' || mode === 'out') { say({ type: 'turn.failed', error: { message: mode === 'out' ? '401 Unauthorized: not logged in' : "You've hit your usage limit" } }); process.exit(1) }
    if (!argv.includes('image_generation') && mode !== 'refuse') { const d = path.join(home, 'generated_images', id); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'a.png'), 'PIC') }
    say({ type: 'item.completed', item: { type: 'agent_message', text: mode === 'refuse' ? 'I can’t help with that image.' : argv.includes('image_generation') ? (mode === 'junk' ? 'oops' : '{"ok":true}') : 'done' } }); say({ type: 'turn.completed' })
  })
}
