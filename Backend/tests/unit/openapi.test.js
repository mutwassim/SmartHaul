/** NF-14: docs/openapi.yaml describes every route the server answers, and nothing else. */
const fs = require('fs');
const path = require('path');

const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');

function servedOperations() {
  const app = read('src/app.js');
  const files = Object.fromEntries([...app.matchAll(/const (\w+) = require\('(\.\/modules\/[^']+)'\)/g)].map((m) => [m[1], m[2]]));
  const operations = [];
  for (const [, mount, name] of app.matchAll(/app\.use\(`\$\{API_PREFIX\}(\/\w+)`, (\w+)\)/g)) {
    const router = require(path.join(__dirname, '../../src', files[name]));
    for (const { route } of router.stack.filter((layer) => layer.route)) {
      const url = (mount + (route.path === '/' ? '' : route.path)).replace(/:\w+/g, '{}');
      for (const method of Object.keys(route.methods)) operations.push(`${method} ${url}`);
    }
  }
  return operations.sort();
}

function documentedOperations() {
  const operations = [];
  let url;
  for (const line of read('docs/openapi.yaml').split(/\r?\n/)) {
    const pathLine = line.match(/^ {2}(\/\S*):$/);
    const methodLine = line.match(/^ {4}(get|post|put|patch|delete):$/);
    if (pathLine) url = pathLine[1].replace(/\{\w+\}/g, '{}');
    if (methodLine && url !== '/health') operations.push(`${methodLine[1]} ${url}`);
  }
  return operations.sort();
}

test('the API description covers exactly the routes that exist', () => {
  const served = servedOperations();
  expect(served.length).toBeGreaterThan(90);
  expect(documentedOperations()).toEqual(served);
});
