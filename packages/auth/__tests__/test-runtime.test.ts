import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
test('Node test runtime loads server-only modules and blocks external provider sockets', () => {
  const output = execFileSync(process.execPath, ['--require', './scripts/test-runtime.cjs', '-e', `
    require('server-only');
    const socket = new (require('node:net').Socket)();
    try { socket.connect({host:'api.twilio.com',port:443}); process.exit(2); }
    catch(error) { if(!error.message.includes('blocked outbound provider')) throw error; }
    socket.destroy();
    console.log('isolated');
  `], { encoding: 'utf8' });
  assert.equal(output.trim(), 'isolated');
});
