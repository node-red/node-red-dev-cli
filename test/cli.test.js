const { expect } = require('chai')
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const { version } = require('../package.json')
const { writePackage } = require('./helpers/package')

const BIN = path.join(__dirname, '..', 'bin', 'run')
const PRELOAD = path.join(__dirname, 'helpers', 'mock-network-preload.js')

describe('command line', () => {
  let tmp

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'node-red-dev-test-'))
  })

  afterEach(() => {
    fs.rmSync(tmp, { recursive: true, force: true })
  })

  function cli(...args) {
    return spawnSync(process.execPath, ['--require', PRELOAD, BIN, ...args], {
      cwd: tmp,
      encoding: 'utf8',
      timeout: 20000,
    })
  }

  ;['--version', '-v', 'version'].forEach((arg) => {
    it(`reports its version with ${arg}`, () => {
      const { status, stdout } = cli(arg)
      expect(status).to.equal(0)
      expect(stdout).to.contain(`node-red-dev/${version}`)
    })
  })

  it('lists its commands', () => {
    const { status, stdout } = cli('help')
    expect(status).to.equal(0)
    expect(stdout).to.contain('validate')
  })

  it('rejects unknown flags', () => {
    const { status, stderr } = cli('validate', '--unknown')
    expect(status).to.not.equal(0)
    expect(stderr).to.contain('--unknown')
  })

  it('describes the validate options', () => {
    const { status, stdout } = cli('validate', '--help')
    expect(status).to.equal(0)
    ;['--npm', '--path', '--output', '--embed'].forEach(flag => expect(stdout).to.contain(flag))
  })

  it('validates the current directory by default, then exits', () => {
    writePackage(tmp)
    const { status, stdout } = cli('validate', '-o', 'scorecard.json')
    expect(status).to.equal(0)
    expect(stdout).to.contain('@acme/node-red-example@1.0.0')
    expect(stdout).to.contain('Complete')
    expect(JSON.parse(fs.readFileSync(path.join(tmp, 'scorecard.json'))).P01.test).to.equal(true)
  })

  it('accepts a relative path', () => {
    writePackage(path.join(tmp, 'nested'))
    const { status, stdout } = cli('validate', '-p', 'nested')
    expect(status).to.equal(0)
    expect(stdout).to.contain('@acme/node-red-example@1.0.0')
  })

  it('exits with an error when there is no package to validate', () => {
    const { status, stderr } = cli('validate')
    expect(status).to.not.equal(0)
    expect(stderr).to.contain('package.json')
  })
})
