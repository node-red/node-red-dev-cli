const fs = require('fs')
const os = require('os')
const p = require('path')
const tar = require('tar')
const { getJSON, getBuffer } = require('./request')

// Downloads a package from npm and extracts it to a new temporary directory.
// The caller must call `cleanup` once it has finished with `path`.
async function getFromNPM(name, version) {
  let metadata
  try {
    metadata = await getJSON('https://registry.npmjs.org/' + name)
  } catch (error) {
    if (error.status === 404) {
      throw new Error(`Package ${name} not found on npm`, { cause: error })
    }
    throw error
  }

  const wanted = version || metadata['dist-tags'].latest
  if (!Object.hasOwn(metadata.versions, wanted)) {
    throw new Error(`Version ${wanted} of ${name} not found on npm`)
  }

  const dir = fs.mkdtempSync(p.join(os.tmpdir(), 'node-red-dev-'))
  const cleanup = () => fs.rmSync(dir, { recursive: true, force: true })
  try {
    const tarball = p.join(dir, 'package.tgz')
    const path = p.join(dir, 'package')
    fs.writeFileSync(tarball, await getBuffer(metadata.versions[wanted].dist.tarball))
    fs.mkdirSync(path)
    // strict: fail on a corrupt archive rather than extracting what it can
    await tar.x({ file: tarball, cwd: path, strip: 1, strict: true })
    return { path, metadata, cleanup }
  } catch (error) {
    cleanup()
    throw error
  }
}

module.exports = getFromNPM
