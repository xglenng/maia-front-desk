// Next aliases this compile-time boundary in server bundles. Node tests need
// the same server alias; production imports and client-build checks are unchanged.
const Module = require('node:module');
const net = require('node:net');
const { syncBuiltinESMExports } = Module;
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  if (name === 'server-only') return require.resolve('next/dist/compiled/server-only/empty.js');
  return resolve.call(this, name, ...args);
};
// Tests may use local disposable PostgreSQL or mock providers, never real ones.
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  let options = args[0];
  if (Array.isArray(options)) options = options[0];
  if (typeof options !== 'object') options = typeof options === 'string' ? { path: options } : { port: options, host: typeof args[1] === 'string' ? args[1] : 'localhost' };
  const localSocket = typeof options.path === 'string' && /^\/private\/tmp\/maia-[A-Za-z0-9_-]+\/\.s\.PGSQL\.\d+$/.test(options.path);
  if (!localSocket && (options.path || !['localhost','127.0.0.1','::1'].includes(options.host || 'localhost'))) throw new Error('Tests blocked outbound provider network access');
  return connect.apply(this, args);
};
syncBuiltinESMExports();
