const { expect } = require('chai')
const fs = require('fs')
const os = require('os')
const path = require('path')
const tar = require('tar')

const nodeRedDev = require('../..')
const capture = require('../helpers/capture')
const { manifest, mockNetwork, restoreNetwork } = require('../helpers/network')
const { writePackage } = require('../helpers/package')

describe('validate', () => {
  let tmp
  let originalTmpdir

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'node-red-dev-test-'))
    // --npm downloads to the system temp directory, so keep that isolated too
    originalTmpdir = process.env.TMPDIR
    process.env.TMPDIR = path.join(tmp, 'tmpdir')
    fs.mkdirSync(process.env.TMPDIR)
  })

  afterEach(() => {
    restoreNetwork()
    if (originalTmpdir === undefined) delete process.env.TMPDIR
    else process.env.TMPDIR = originalTmpdir
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  async function run(args) {
    const file = path.join(tmp, 'scorecard.json')
    const output = await capture(() => nodeRedDev.run(['validate', ...args, '-o', file, '-e', 'true']))
    if (output.error) throw output.error
    return { ...output, card: JSON.parse(fs.readFileSync(file)) }
  }

  function validate(options) {
    mockNetwork()
    return run(['-p', writePackage(path.join(tmp, 'pkg'), options)])
  }

  it('passes every check for a valid package', async () => {
    const { card, stdout } = await validate()
    expect(card).to.deep.equal({
      package: { name: '@acme/node-red-example', version: '1.0.0' },
      P01: { test: true, license: 'Apache-2.0' },
      P03: { test: true },
      P04: { test: true },
      P05: { test: true },
      P06: { test: true, versions: ['4.1.0', '5.0.0'] },
      P07: { test: true, version: '>=18' },
      P08: { test: true },
      N01: { test: true },
      N02: { test: true, nodes: ['example-node'] },
      D01: { test: true, total: 1 },
      D02: { test: true },
      D03: { test: true },
    })
    expect(stdout).to.contain('Complete')
  })

  describe('package checks', () => {
    it('P01 fails without a license', async () => {
      const { card } = await validate({ pkg: { license: undefined } })
      expect(card.P01).to.deep.equal({ test: false })
    })

    it('P03 fails without a repository or bugs link', async () => {
      const { card } = await validate({ pkg: { repository: undefined } })
      expect(card.P03).to.deep.equal({ test: false })
    })

    it('P03 accepts a bugs link on its own', async () => {
      const { card } = await validate({ pkg: { repository: undefined, bugs: 'https://example.com' } })
      expect(card.P03).to.deep.equal({ test: true })
    })

    it('P04 fails for an unscoped name using the node-red prefix', async () => {
      const { card } = await validate({ pkg: { name: 'node-red-example' } })
      expect(card.P04).to.deep.equal({ test: false })
    })

    it('P04 accepts an official node', async () => {
      const { card } = await validate({ pkg: { name: 'node-red-dashboard' } })
      expect(card.P04).to.deep.equal({ test: true })
    })

    it('P05 fails without the node-red keyword', async () => {
      const { card } = await validate({ pkg: { keywords: [] } })
      expect(card.P05).to.deep.equal({ test: false })
    })

    it('P06 lists only the compatible Node-RED versions', async () => {
      const { card } = await validate({ pkg: { 'node-red': { version: '>=5.0.0', nodes: {} } } })
      expect(card.P06).to.deep.equal({ test: true, versions: ['5.0.0'] })
    })

    it('P06 fails when no current Node-RED version is compatible', async () => {
      const { card } = await validate({ pkg: { 'node-red': { version: '<4.0.0', nodes: {} } } })
      expect(card.P06).to.deep.equal({ test: false })
    })

    it('P06 fails when no Node-RED version is declared', async () => {
      const { card } = await validate({ pkg: { 'node-red': { nodes: {} } } })
      expect(card.P06).to.deep.equal({ test: false })
    })

    it('P07 fails when the minimum Node version of Node-RED is not supported', async () => {
      const { card } = await validate({ pkg: { engines: { node: '<20' } } })
      expect(card.P07).to.deep.equal({ test: false, version: '<20' })
    })

    it('P07 fails when no Node version is declared', async () => {
      const { card } = await validate({ pkg: { engines: undefined } })
      expect(card.P07).to.deep.equal({ test: false })
    })

    it('P08 fails when another package has the same name in a different scope', async () => {
      const { card } = await validate({ pkg: { name: '@acme/node-red-taken' } })
      expect(card.P08).to.deep.equal({ test: false, similar: ['@other/node-red-taken'] })
    })

    it('P08 ignores the entry for the package itself', async () => {
      const { card } = await validate({ pkg: { name: '@other/node-red-taken' } })
      expect(card.P08).to.deep.equal({ test: true })
    })

    it('handles a package.json with no node-red section', async () => {
      const { card, stderr } = await validate({ pkg: { 'node-red': undefined } })
      expect(card.P06).to.deep.equal({ test: false })
      expect(card).to.not.have.any.keys('N01', 'N02')
      expect(card).to.include.all.keys('P07', 'D01', 'D02', 'D03')
      expect(stderr).to.contain('No nodes declared')
    })
  })

  describe('node checks', () => {
    it('N01 fails when a node type is used by another package', async () => {
      const { card } = await validate({ types: { 'taken-node': 'function' }, examples: ['taken-node'] })
      expect(card.N01).to.deep.equal({ test: false, nodes: ['@other/node-red-taken'] })
    })

    it('N02 fails when a node has no example, listing the ones that do', async () => {
      const { card } = await validate({ types: { 'example-node': 'function', 'other-node': 'function' } })
      expect(card.N02).to.deep.equal({ test: false, nodes: ['example-node'] })
    })

    it('N02 fails when there are no examples', async () => {
      const { card } = await validate({ examples: [] })
      expect(card.N02).to.deep.equal({ test: false })
    })

    it('skips the node checks when no nodes are declared', async () => {
      const { card, stderr } = await validate({ pkg: { 'node-red': { version: '>=4.0.0', plugins: {} } } })
      expect(card).to.not.have.any.keys('N01', 'N02')
      expect(card).to.include.all.keys('P01', 'D01', 'D02', 'D03')
      expect(stderr).to.contain('No nodes declared')
    })
  })

  describe('dependency checks', () => {
    it('passes when there are no dependencies', async () => {
      const { card } = await validate({ pkg: { dependencies: undefined } })
      expect(card.D01).to.deep.equal({ test: true, total: 0 })
      expect(card.D02).to.deep.equal({ test: true })
      expect(card.D03).to.deep.equal({ test: true })
    })

    it('D01 allows six dependencies but not seven', async () => {
      const dependencies = {}
      for (let i = 1; i <= 6; i++) dependencies[`dep-${i}`] = 'github:acme/dep'
      dependencies['dep-current'] = '^1.0.0'
      const seven = await validate({ pkg: { dependencies } })
      expect(seven.card.D01).to.deep.equal({ test: false, total: 7 })

      delete dependencies['dep-1']
      const six = await validate({ pkg: { dependencies } })
      expect(six.card.D01).to.deep.equal({ test: true, total: 6 })
    })

    it('D02 fails when an incompatible package is in the dependency tree', async () => {
      const { card } = await validate({ pkg: { dependencies: { 'dep-incompatible': '^1.0.0' } } })
      expect(card.D02).to.deep.equal({ test: false, packages: ['agent-base@5.1.1'] })
    })

    it('D02 checks every dependency', async () => {
      const { card } = await validate({ pkg: { dependencies: { 'dep-current': '^1.0.0', 'dep-incompatible': '^1.0.0' } } })
      expect(card.D02).to.deep.equal({ test: false, packages: ['agent-base@5.1.1'] })
    })

    it('D02 follows nested and circular dependencies, listing each package once', async () => {
      const { card } = await validate({ pkg: { dependencies: { 'dep-nested': '^1.0.0', 'dep-incompatible': '^1.0.0' } } })
      expect(card.D02).to.deep.equal({ test: false, packages: ['agent-base@5.1.1'] })
    })

    it('D02 checks the real package behind an alias', async () => {
      const { card } = await validate({ pkg: { dependencies: { renamed: 'npm:agent-base@^5.0.0' } } })
      expect(card.D02).to.deep.equal({ test: false, packages: ['agent-base@5.1.1'] })
    })

    it('D02 warns about dependencies it cannot look up, but checks the rest', async () => {
      const dependencies = { 'missing': '^1.0.0', 'git': 'github:acme/dep', 'dep-current': '^9.0.0', 'dep-incompatible': 'latest' }
      const { card, stderr } = await validate({ pkg: { dependencies } })
      expect(card.D02).to.deep.equal({ test: false, packages: ['agent-base@5.1.1'] })
      ;['missing@^1.0.0', 'git@github:acme/dep', 'dep-current@^9.0.0'].forEach(item => expect(stderr).to.contain(item))
    })

    it('D03 fails for a dependency that is not on npm', async () => {
      const { card } = await validate({ pkg: { dependencies: { missing: '^1.0.0' } } })
      expect(card.D03).to.deep.equal({ test: false, packages: ['missing'] })
    })

    it('D03 ignores dependencies that do not use a version range', async () => {
      const { card } = await validate({ pkg: { dependencies: { 'dep-outdated': 'github:acme/dep' } } })
      expect(card.D03).to.deep.equal({ test: true })
    })

    it('D03 fails when the latest version is outside the declared range', async () => {
      const { card } = await validate({ pkg: { dependencies: { 'dep-current': '^1.0.0', 'dep-outdated': '^1.0.0' } } })
      expect(card.D03).to.deep.equal({ test: false, packages: ['dep-outdated'] })
    })

    it('D03 ignores dev dependencies', async () => {
      const { card } = await validate({ pkg: { devDependencies: { 'dep-outdated': '^1.0.0' } } })
      expect(card.D03).to.deep.equal({ test: true })
    })
  })

  describe('--npm', () => {
    // Publishes one version of a package per entry to the mocked registry
    async function publish(name, versions, extra) {
      const tarballs = {}
      const docs = {}
      for (const version of Object.keys(versions)) {
        const src = path.join(tmp, 'src', version)
        const file = path.join(tmp, `${version}.tgz`)
        writePackage(path.join(src, 'package'), { ...versions[version], pkg: { name, version } })
        await tar.c({ gzip: true, file, cwd: src }, ['package'])
        const url = `/${name}/-/${version}.tgz`
        tarballs[url] = fs.readFileSync(file)
        docs[version] = { dist: { tarball: `https://registry.npmjs.org${url}` } }
      }
      mockNetwork({ packages: { [name]: manifest(name, docs, extra) }, tarballs })
    }

    it('validates the latest version by default', async () => {
      await publish('@acme/node-red-example', { '1.0.0': {}, '1.1.0': {} })
      const { card } = await run(['-n', '@acme/node-red-example'])
      expect(card.package).to.deep.equal({ name: '@acme/node-red-example', version: '1.1.0' })
      expect(card.N02).to.deep.equal({ test: true, nodes: ['example-node'] })
    })

    it('validates a specific version of a scoped package', async () => {
      await publish('@acme/node-red-example', { '1.0.0': {}, '1.1.0': {} })
      const { card } = await run(['-n', '@acme/node-red-example@1.0.0'])
      expect(card.package.version).to.equal('1.0.0')
    })

    it('validates a specific version of an unscoped package', async () => {
      await publish('node-red-contrib-example', { '1.0.0': {}, '1.1.0': {} })
      const { card } = await run(['-n', 'node-red-contrib-example@1.0.0'])
      expect(card.package.version).to.equal('1.0.0')
    })

    it('does not require a scoped name for packages created before February 2022', async () => {
      const extra = { time: { created: '2020-01-01T00:00:00.000Z' } }
      await publish('node-red-contrib-example', { '1.0.0': {} }, extra)
      const { card, stderr } = await run(['-n', 'node-red-contrib-example'])
      expect(card.P04).to.deep.equal({ test: true })
      expect(stderr).to.not.contain('scoped name')
    })

    it('does not see files left over from another version', async () => {
      await publish('node-red-contrib-example', { '1.0.0': {}, '1.1.0': { examples: [] } })
      await run(['-n', 'node-red-contrib-example@1.0.0'])
      const { card } = await run(['-n', 'node-red-contrib-example@1.1.0'])
      expect(card.N02).to.deep.equal({ test: false })
    })

    it('removes the download when it has finished', async () => {
      await publish('@acme/node-red-example', { '1.0.0': {} })
      await run(['-n', '@acme/node-red-example'])
      expect(fs.readdirSync(process.env.TMPDIR)).to.deep.equal([])
    })

    describe('errors', () => {
      async function failure(args) {
        const { error } = await capture(() => nodeRedDev.run(['validate', ...args, '-e', 'true']))
        expect(error).to.be.an('error')
        expect(fs.readdirSync(process.env.TMPDIR)).to.deep.equal([])
        return error.message
      }

      it('reports a package that does not exist', async () => {
        mockNetwork()
        expect(await failure(['-n', 'missing'])).to.contain('Package missing not found')
      })

      it('reports a version that does not exist', async () => {
        await publish('@acme/node-red-example', { '1.0.0': {} })
        expect(await failure(['-n', '@acme/node-red-example@9.9.9'])).to.contain('Version 9.9.9')
      })

      it('reports a tarball that cannot be downloaded', async () => {
        const docs = { '1.0.0': { dist: { tarball: 'https://registry.npmjs.org/gone.tgz' } } }
        mockNetwork({ packages: { example: manifest('example', docs) } })
        expect(await failure(['-n', 'example'])).to.contain('404')
      })

      it('reports a tarball that cannot be extracted', async () => {
        const docs = { '1.0.0': { dist: { tarball: 'https://registry.npmjs.org/bad.tgz' } } }
        mockNetwork({
          packages: { example: manifest('example', docs) },
          tarballs: { '/bad.tgz': Buffer.from('not a tarball') },
        })
        await failure(['-n', 'example'])
      })
    })
  })
})
