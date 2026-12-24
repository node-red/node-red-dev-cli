// flow-library runs this package in-process to generate its scorecards. These
// tests mirror the way it does that, so a change that breaks them needs a
// matching change there:
// https://github.com/node-red/flow-library/blob/master/lib/scorecard.js
const {expect} = require('chai')
const fs = require('fs')
const os = require('os')
const path = require('path')

const nodeRedDev = require('..')
const capture = require('./helpers/capture')
const {mockNetwork, restoreNetwork} = require('./helpers/network')
const {writePackage} = require('./helpers/package')

describe('flow-library integration', () => {
  let tmp
  let nodePath
  let output

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'node-red-dev-test-'))
    nodePath = path.join(tmp, 'package')
    output = `${nodePath}/../scorecard.json`
  })

  afterEach(() => {
    restoreNetwork()
    fs.rmSync(tmp, {recursive: true, force: true})
  })

  function scorecard() {
    return capture(() =>
      nodeRedDev.run(['validate', '-p', nodePath, '-o', output, '-e', 'true'])
      // flow-library relies on this being installed as a dependency of node-red-dev
      .then(require('@oclif/command/flush'))
      .then(() => JSON.parse(fs.readFileSync(output)))
    )
  }

  it('resolves once the scorecard has been written', async () => {
    mockNetwork()
    writePackage(nodePath)
    const {error, result} = await scorecard()
    expect(error).to.equal(undefined)
    expect(result.package).to.deep.equal({name: '@acme/node-red-example', version: '1.0.0'})
  })

  it('gives every rule a boolean result', async () => {
    mockNetwork()
    writePackage(nodePath)
    const {result} = await scorecard()
    const rules = Object.keys(result).filter(key => key !== 'package')
    expect(rules).to.have.members([
      'P01', 'P03', 'P04', 'P05', 'P06', 'P07', 'P08', 'N01', 'N02', 'D01', 'D02', 'D03',
    ])
    rules.forEach(rule => expect(result[rule].test, rule).to.be.a('boolean'))
  })

  // Bug: npm-check loads package.json with require(), leaving it in the cache
  it.skip('does not cache package.json between runs', async () => {
    mockNetwork()
    writePackage(nodePath)
    await scorecard()
    writePackage(nodePath, {pkg: {version: '2.0.0', license: 'MIT'}})
    const {result} = await scorecard()
    expect(result.package.version).to.equal('2.0.0')
    expect(result.P01.license).to.equal('MIT')
  })

  it('keeps overlapping runs separate', async () => {
    // Hold the first run at its first request until the second has caught up
    let requests = 0
    let release
    const bothStarted = new Promise(resolve => {
      release = resolve
    })
    mockNetwork({beforeCatalogue: () => {
      if (++requests === 2) release()
      return bothStarted
    }})
    const names = ['@acme/first', '@acme/second']
    const {error, result} = await capture(() => Promise.all(names.map(async (name, i) => {
      const dir = writePackage(path.join(tmp, String(i)), {
        pkg: {name},
        types: {[`node-${i}`]: 'function'},
        examples: [`node-${i}`],
      })
      const file = path.join(tmp, `${i}.json`)
      await nodeRedDev.run(['validate', '-p', dir, '-o', file, '-e', 'true'])
      return JSON.parse(fs.readFileSync(file))
    })))
    expect(error).to.equal(undefined)
    expect(result.map(card => card.package.name)).to.deep.equal(names)
    expect(result.map(card => card.N02.nodes)).to.deep.equal([['node-0'], ['node-1']])
  })

  it('rejects when there is no package to validate', async () => {
    mockNetwork()
    const {error} = await scorecard()
    expect(error).to.be.an('error')
    expect(error.message).to.contain('package.json')
    expect(fs.existsSync(output)).to.equal(false)
  })

  it('rejects when a remote service is unavailable', async () => {
    mockNetwork({catalogueStatus: 503})
    writePackage(nodePath)
    const {error} = await scorecard()
    expect(error).to.be.an('error')
    expect(error.message).to.contain('503')
    expect(fs.existsSync(output)).to.equal(false)
  })
})
