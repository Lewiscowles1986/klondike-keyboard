const { resolve } = require('node:path');
const Module = require('node:module');

const root = resolve(__dirname, '..');
const resolveFilename = Module._resolveFilename;

Module._resolveFilename = function (request, ...rest) {
  const target = request.startsWith('@/') ? resolve(root, request.slice(2)) : request;
  return resolveFilename.call(this, target, ...rest);
};
