// Stands in for the Claude app: records how it was called and answers like it does.
import fs from 'node:fs'
if (process.argv.includes('auth')) { console.log(JSON.stringify({ loggedIn: process.env.FAKE_OUT !== '1' })); process.exit() }
let t = ''; for await (const c of process.stdin) t += c
fs.writeFileSync(process.argv[2], JSON.stringify({ argv: process.argv.slice(3), input: JSON.parse(t), env: Object.keys(process.env).filter(k => /^(CLAUDE|ANTHROPIC)/.test(k)) }))
console.log('{"type":"system"}'); console.log(process.env.FAKE_OUT === '1' ? '{"type":"result","is_error":true,"result":"Not logged in. Please run /login"}' : '{"type":"result","is_error":false,"structured_output":{"ok":true}}')
