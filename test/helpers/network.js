// Mocks every remote service the tool talks to. Requests to anything that is
// not mocked fail, so the tests never touch the real network.
const { default: nock } = require('nock')

function manifest(name, versions, extra) {
  const doc = {
    name,
    'dist-tags': { latest: Object.keys(versions).pop() },
    'versions': {},
    'time': { created: '2023-01-01T00:00:00.000Z' },
    ...extra,
  }
  Object.keys(versions).forEach((version) => {
    doc.versions[version] = { name, version, ...versions[version] }
  })
  return doc
}

const REGISTRY = {
  'node-red': manifest('node-red', {
    '3.1.0': { engines: { node: '>=14' } },
    '4.1.0': { engines: { node: '>=18' } },
    '5.0.0': { engines: { node: '>=22.9' } },
    '6.0.0-beta.0': { engines: { node: '>=24' } },
  }, {
    'dist-tags': { 'v4-maintenance': '4.1.0', 'latest': '5.0.0', 'next': '6.0.0-beta.0' },
  }),
  'dep-current': manifest('dep-current', { '1.0.0': {}, '1.2.0': {} }),
  'dep-outdated': manifest('dep-outdated', { '1.0.0': {}, '2.0.0': {} }),
  // Depends on a package listed in src/badpackages.json
  'dep-incompatible': manifest('dep-incompatible', { '1.0.0': { dependencies: { 'agent-base': '^5.0.0' } } }),
  // Reaches the same package through a chain that loops back on itself
  'dep-nested': manifest('dep-nested', { '1.0.0': { dependencies: { 'dep-loop': '*' } } }),
  'dep-loop': manifest('dep-loop', { '1.0.0': { dependencies: { 'dep-nested': '^1.0.0', 'dep-incompatible': '1.x' } } }),
  'agent-base': manifest('agent-base', { '5.1.1': {}, '7.0.0': {} }),
}

const CATALOGUE = {
  modules: [
    { id: '@other/node-red-taken', types: ['taken-node'] },
  ],
}

// `packages` adds to, or replaces, entries in the mocked registry.
// `tarballs` maps a registry path to the Buffer served for it.
// `failures` maps a package name to the error status returned for it.
// `beforeCatalogue` can return a promise to delay the catalogue response.
function mockNetwork({ packages = {}, tarballs = {}, failures = {}, catalogueStatus = 200, beforeCatalogue = () => {} } = {}) {
  const registry = { ...REGISTRY, ...packages }
  nock.disableNetConnect()

  nock('https://registry.npmjs.org')
    .persist()
    .get(/.*/)
    .reply((request) => {
      const path = decodeURIComponent(new URL(request.url).pathname)
      if (tarballs[path]) {
        return [200, tarballs[path], { 'content-type': 'application/octet-stream' }]
      }
      const failure = failures[path.slice(1)]
      if (failure) return [failure, { error: 'Failed' }]
      const doc = registry[path.slice(1)]
      return doc ? [200, doc] : [404, { error: 'Not found' }]
    })

  nock('https://catalogue.nodered.org')
    .persist()
    .get('/catalogue.json')
    .reply(async () => {
      await beforeCatalogue()
      return [catalogueStatus, CATALOGUE]
    })
}

function restoreNetwork() {
  nock.cleanAll()
  nock.enableNetConnect()
}

module.exports = { manifest, mockNetwork, restoreNetwork }
