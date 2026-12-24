const fs = require('fs')
const path = require('path')

// A package that passes every check
const VALID = {
  'name': '@acme/node-red-example',
  'version': '1.0.0',
  'license': 'Apache-2.0',
  'repository': 'acme/node-red-example',
  'keywords': ['node-red'],
  'engines': { node: '>=18' },
  'dependencies': { 'dep-current': '^1.0.0' },
  'node-red': {
    version: '>=4.0.0',
    nodes: { example: 'nodes/example.js' },
  },
}

function nodeHtml(types) {
  const registrations = Object.keys(types).map(type =>
    `RED.nodes.registerType('${type}', {category: '${types[type]}', defaults: {name: {value: ''}}})`)
  return `<script type="text/javascript">\n${registrations.join('\n')}\n</script>`
}

// Writes a package to `dir`.
//  - `pkg` overrides package.json properties; set one to undefined to remove it
//  - `types` maps the node types it registers to their palette category
//  - `examples` lists the node types used by its example flow
function writePackage(dir, {
  pkg = {},
  types = { 'example-node': 'function', 'example-config': 'config' },
  examples = ['example-node'],
} = {}) {
  fs.mkdirSync(path.join(dir, 'nodes'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ ...VALID, ...pkg }))
  fs.writeFileSync(path.join(dir, 'nodes', 'example.js'), 'module.exports = function () {}\n')
  fs.writeFileSync(path.join(dir, 'nodes', 'example.html'), nodeHtml(types))
  if (examples.length > 0) {
    fs.mkdirSync(path.join(dir, 'examples'), { recursive: true })
    fs.writeFileSync(
      path.join(dir, 'examples', 'flow.json'),
      JSON.stringify(examples.map((type, i) => ({ id: String(i), type }))),
    )
  }
  return dir
}

module.exports = { writePackage }
