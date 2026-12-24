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
      P02: { test: true },
      P03: { test: true },
      P04: { test: true },
      P05: { test: true },
      P06: { test: true, version: '>=4.0.0' },
      P07: { test: true, version: '>=18' },
      N01: { test: true },
      N02: { test: true, nodes: ['example-node'] },
      D01: { test: true, total: 1, installed: 1 },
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

    describe('P02', () => {
      const GITHUB = 'https://raw.githubusercontent.com/'
      const maintainers = (...names) => names.map(name => ({ name }))

      // Validates @acme/fork, whose repository contains a package called `original`
      function fork({ own = {}, other = {}, repository = 'original/repo', file = `${GITHUB}original/repo/HEAD/package.json`, contents = { name: 'original' }, ...options } = {}) {
        mockNetwork({
          packages: {
            '@acme/fork': manifest('@acme/fork', { '1.0.0': {} }, { maintainers: maintainers('acme'), ...own }),
            'original': manifest('original', { '1.0.0': { repository: { url: 'git+https://github.com/Original/repo.git' } } }, { maintainers: maintainers('someone'), ...other }),
          },
          repositories: { [file]: contents },
          ...options,
        })
        return run(['-p', writePackage(path.join(tmp, 'pkg'), { pkg: { name: '@acme/fork', repository } })])
      }

      it('fails for a fork that uses the repository of the original', async () => {
        const { card } = await fork()
        expect(card.P02).to.deep.equal({ test: false, name: 'original' })
      })

      it('passes when the packages share a maintainer', async () => {
        const { card } = await fork({ other: { maintainers: maintainers('someone', 'acme') } })
        expect(card.P02).to.deep.equal({ test: true })
      })

      it('passes when the other package uses a different repository', async () => {
        const { card } = await fork({ repository: 'acme/repo', file: `${GITHUB}acme/repo/HEAD/package.json` })
        expect(card.P02).to.deep.equal({ test: true })
      })

      it('passes when the other name is not on npm', async () => {
        const { card } = await fork({ contents: { name: 'monorepo' } })
        expect(card.P02).to.deep.equal({ test: true })
      })

      it('ignores the case of the name', async () => {
        const { card } = await fork({ contents: { name: '@ACME/fork' } })
        expect(card.P02).to.deep.equal({ test: true })
      })

      it('is left out when there is not enough information', async () => {
        const cases = [
          ['no repository', { repository: null }],
          ['no repository', { repository: 'https://git.example.com/acme/repo' }],
          ['404', { repository: 'acme/missing' }],
          ['no name', { contents: {} }],
          ['JSON', { contents: 'not json' }],
          ['503', { failures: { original: 503 } }],
          ['404', { failures: { '@acme/fork': 404 } }],
          ['maintainers', { own: { maintainers: undefined } }],
        ]
        for (const [reason, options] of cases) {
          restoreNetwork()
          const { card, stdout } = await fork(options)
          expect(card, JSON.stringify(options)).to.not.have.property('P02')
          expect(card).to.have.property('P03')
          expect(stdout).to.match(new RegExp(`P02 Unable to check.*${reason}`))
        }
      })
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
      const { card, stderr } = await validate({ pkg: { name: 'node-red-example' } })
      expect(card.P04).to.deep.equal({ test: false })
      // Not to use node-red-contrib, as that would fail as well
      expect(stderr).to.contain('scoped name')
      expect(stderr).to.not.contain('node-red-contrib')
    })

    it('P04 accepts an official node', async () => {
      const { card } = await validate({ pkg: { name: 'node-red-dashboard' } })
      expect(card.P04).to.deep.equal({ test: true })
    })

    it('P04 warns for an unscoped name that has not been published before', async () => {
      const { card, stderr } = await validate({ pkg: { name: 'node-red-contrib-new' } })
      expect(card.P04).to.deep.equal({ test: false, warn: true })
      expect(stderr).to.contain('scoped name')
    })

    // Validates a local copy of a package that is already on npm
    async function published(name, created) {
      mockNetwork({ packages: { [name]: manifest(name, { '1.0.0': {} }, { time: { created } }) } })
      return run(['-p', writePackage(path.join(tmp, 'pkg'), { pkg: { name } })])
    }

    it('P04 accepts an unscoped name first published before scoped names were asked for', async () => {
      const { card } = await published('node-red-contrib-old', '2022-01-30T23:59:59.000Z')
      expect(card.P04).to.deep.equal({ test: true })
    })

    it('P04 warns for an unscoped name first published since then', async () => {
      const { card } = await published('node-red-contrib-newer', '2022-01-31T00:00:00.000Z')
      expect(card.P04).to.deep.equal({ test: false, warn: true })
    })

    it('P04 fails for an old package using the node-red prefix', async () => {
      const { card } = await published('node-red-old', '2020-01-01T00:00:00.000Z')
      expect(card.P04).to.deep.equal({ test: false })
    })

    it('P04 passes when the first publish date is missing', async () => {
      const { card } = await published('node-red-contrib-undated', undefined)
      expect(card.P04).to.deep.equal({ test: true })
    })

    it('P04 passes when the first publish date cannot be looked up', async () => {
      mockNetwork({ failures: { 'node-red-contrib-unknown': 503 } })
      const { card, stderr } = await run(['-p', writePackage(path.join(tmp, 'pkg'), { pkg: { name: 'node-red-contrib-unknown' } })])
      expect(card.P04).to.deep.equal({ test: true })
      expect(stderr).to.contain('Unable to find when')
    })

    it('P05 fails without the node-red keyword', async () => {
      const { card } = await validate({ pkg: { keywords: [] } })
      expect(card.P05).to.deep.equal({ test: false })
    })

    function nodeRedVersion(version) {
      return validate({ pkg: { 'node-red': { version, nodes: {} } } })
    }

    it('P06 accepts any version without a maximum', async () => {
      for (const version of ['>=1.0.0', '>=99.0.0', '*', '^3.0.0 || >=4.1.0']) {
        const { card } = await nodeRedVersion(version)
        expect(card.P06).to.deep.equal({ test: true, version })
      }
    })

    it('P06 warns when a maximum version is set', async () => {
      for (const version of ['<5.0.0', '>=3.0.0 <5', '^4.0.0', '4.x', '4.1.0', '^3.0.0 || ^4.0.0']) {
        const { card } = await nodeRedVersion(version)
        expect(card.P06).to.deep.equal({ test: false, warn: true, version })
      }
    })

    it('P06 warns when no usable Node-RED version is declared', async () => {
      for (const version of [undefined, '', 'not a version']) {
        const { card } = await nodeRedVersion(version)
        expect(card.P06).to.deep.equal({ test: false, warn: true })
      }
    })

    it('P07 accepts any Node version', async () => {
      for (const node of ['>=24', '<20']) {
        const { card } = await validate({ pkg: { engines: { node } } })
        expect(card.P07).to.deep.equal({ test: true, version: node })
      }
    })

    it('P07 warns when no usable Node version is declared', async () => {
      for (const engines of [undefined, {}, { node: 'not a version' }]) {
        const { card } = await validate({ pkg: { engines } })
        expect(card.P07).to.deep.equal({ test: false, warn: true })
      }
    })

    it('handles a package.json with no node-red section', async () => {
      const { card, stderr } = await validate({ pkg: { 'node-red': undefined } })
      expect(card.P06).to.deep.equal({ test: false, warn: true })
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
      expect(card.D01).to.deep.equal({ test: true, total: 0, installed: 0 })
      expect(card.D02).to.deep.equal({ test: true })
      expect(card.D03).to.deep.equal({ test: true })
    })

    it('D01 allows 200 installed packages but not 201', async () => {
      const install = async (count) => {
        const packages = {}
        const dependencies = {}
        // The package that lists all of these is installed as well
        for (let i = 1; i < count; i++) {
          packages[`many-${i}`] = manifest(`many-${i}`, { '1.0.0': {} })
          dependencies[`many-${i}`] = '^1.0.0'
        }
        packages.many = manifest('many', { '1.0.0': { dependencies } })
        mockNetwork({ packages })
        // many-1 is shared, so is only counted once
        const pkg = { dependencies: { 'many': '^1.0.0', 'many-1': '^1.0.0' } }
        return (await run(['-p', writePackage(path.join(tmp, 'pkg'), { pkg })])).card.D01
      }
      expect(await install(200)).to.deep.equal({ test: true, total: 2, installed: 200 })
      restoreNetwork()
      expect(await install(201)).to.deep.equal({ test: false, total: 2, installed: 201 })
    })

    it('D01 fails when Node-RED is a dependency', async () => {
      const dependencies = { 'node-red': '^5.0.0', '@node-red/util': '^5.0.0', 'node-red-other': '^1.0.0' }
      const { card } = await validate({ pkg: { dependencies } })
      expect(card.D01).to.deep.equal({ test: false, total: 3, installed: 1, nodeRed: ['node-red', '@node-red/util'] })
    })

    it('D01 allows Node-RED as a dev dependency', async () => {
      const { card } = await validate({ pkg: { devDependencies: { 'node-red': '^5.0.0' } } })
      expect(card.D01).to.deep.equal({ test: true, total: 1, installed: 1 })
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

    it('D03 fails for deprecated and vulnerable dependencies', async () => {
      const dependencies = { 'dep-current': '^1.0.0', 'dep-deprecated': '^1.0.0', 'dep-vulnerable': '^1.0.0' }
      const { card } = await validate({ pkg: { dependencies } })
      expect(card.D03).to.deep.equal({ test: false, deprecated: ['dep-deprecated@1.0.0'], vulnerable: ['dep-vulnerable@1.0.0'] })
    })

    it('D03 only looks at the version that would be installed', async () => {
      const { card } = await validate({ pkg: { dependencies: { 'dep-deprecated': '>=1.0.0', 'dep-vulnerable': 'latest' } } })
      expect(card.D03).to.deep.equal({ test: true })
    })

    it('D03 accepts an older major version with no known problems', async () => {
      const { card } = await validate({ pkg: { dependencies: { 'dep-outdated': '^1.0.0' } } })
      expect(card.D03).to.deep.equal({ test: true })
    })

    it('D03 ignores dependencies that are not on npm', async () => {
      const { card, stderr } = await validate({ pkg: { dependencies: { missing: '^1.0.0', git: 'github:acme/dep' } } })
      expect(card.D03).to.deep.equal({ test: true })
      expect(stderr).to.contain('missing@^1.0.0')
    })

    it('D03 ignores dev dependencies', async () => {
      const { card } = await validate({ pkg: { devDependencies: { 'dep-vulnerable': '^1.0.0' } } })
      expect(card.D03).to.deep.equal({ test: true })
    })

    it('D03 is left out when vulnerabilities cannot be checked, unless a dependency is deprecated', async () => {
      mockNetwork({ advisoryStatus: 503 })
      const check = pkg => run(['-p', writePackage(path.join(tmp, 'pkg'), { pkg })])
      const { card, stderr } = await check({})
      expect(card).to.not.have.property('D03')
      expect(stderr).to.contain('Unable to check for known vulnerabilities')
      const deprecated = await check({ dependencies: { 'dep-deprecated': '^1.0.0' } })
      expect(deprecated.card.D03).to.deep.equal({ test: false, deprecated: ['dep-deprecated@1.0.0'], vulnerable: [] })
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

    it('does not require a scoped name for packages created before 31 January 2022', async () => {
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
