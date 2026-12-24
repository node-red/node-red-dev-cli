const semver = require('semver')
const { getJSON } = require('./request')
const { parseRepository, getRepositoryPackage } = require('./repository')
const officialnodes = require('../officalnodes.json')

// A range that does not include this must have a maximum version
const ANY_FUTURE_VERSION = '999999.0.0'

// Packages first published before scoped names were asked for do not need one
// https://nodered.org/blog/2022/01/31/introducing-scorecard
const SCOPED_NAMES_FROM = Date.parse('2022-01-31T00:00:00.000Z')

function getMetadata(name) {
  return getJSON('https://registry.npmjs.org/' + name.replace('/', '%2f'))
}

// Whether a package was first published after new packages were asked to use a
// scoped name. If that cannot be determined, it is given the benefit of the doubt.
async function needsScopedName(name, ownMetadata, cli) {
  try {
    return Date.parse((await ownMetadata()).time?.created) >= SCOPED_NAMES_FROM
  } catch (error) {
    // Not on npm, so this will be its first publish
    if (error.status === 404) return true
    cli.warn(`P04 Unable to find when ${name} was first published: ${error.message}`)
    return false
  }
}

// Looks for a fork that still points at the repository of the original package.
// The names can differ for other reasons, such as a monorepo or a rename, so it
// only counts if the other package is on npm, uses the same repository and is
// maintained by other people. Throws if that cannot be determined.
async function findOriginal(package, ownMetadata) {
  const repository = parseRepository(package.repository)
  if (!repository) throw new Error('no repository on a supported host')
  const { name } = await getRepositoryPackage(repository)
  if (typeof name !== 'string' || !name) throw new Error('the package.json in the repository has no name')
  if (name.toLowerCase() === package.name.toLowerCase()) return undefined

  let other
  try {
    other = await getMetadata(name)
  } catch (error) {
    if (error.status === 404) return undefined
    throw error
  }
  const latest = other.versions?.[other['dist-tags']?.latest]
  if (parseRepository(latest?.repository)?.id !== repository.id) return undefined

  const maintainers = (await ownMetadata()).maintainers?.map(m => m.name)
  if (!maintainers?.length || !other.maintainers?.length) throw new Error('the maintainers are not known')
  return other.maintainers.some(m => maintainers.includes(m.name)) ? undefined : name
}

function checkpackage(path, cli, scorecard, npm_metadata) {
  const package = require(path + '/package.json')
  // Remove the file from the module-cache so if we're being run
  // programmatically we don't cache previous versions
  delete require.cache[require.resolve(path + '/package.json')]

  // Only looked up if a check needs it, and then only once
  let lookup
  const ownMetadata = () => {
    lookup ??= npm_metadata ? Promise.resolve(npm_metadata) : getMetadata(package.name)
    return lookup
  }

  return new Promise((resolve) => {
    cli.log('    ---Validating Package---')
    cli.log(`   ${package.name}@${package.version}`)
    scorecard.package = { name: package.name, version: package.version }
    resolve()
  })
    .then(() => {
      // MUST Have a License P01
      if (Object.hasOwn(package, 'license')) {
        cli.log(`✅ Package is ${package.license} licensed`)
        scorecard.P01 = { test: true, license: package.license }
      } else {
        cli.warn('No License Specified')
        scorecard.P01 = { test: false }
      }
    })
    .then(() => {
      // MUST Have Repository or Bugs url/email P03
      if (Object.hasOwn(package, 'repository') || Object.hasOwn(package, 'bugs')) {
        cli.log(`✅ Repository/Bugs Link Supplied`)
        scorecard.P03 = { test: true }
      } else {
        cli.warn('P03 Please provide either a repository URL or a Bugs URL/Email')
        scorecard.P03 = { test: false }
      }
    })
    .then(async () => {
      // SHOULD NOT point at the repository of the package it was forked from P02
      let original
      try {
        original = await findOriginal(package, ownMetadata)
      } catch (error) {
        // Left out of the scorecard, as there is nothing to say it is wrong
        cli.log(`   P02 Unable to check the repository: ${error.message}`)
        return
      }
      if (original) {
        cli.warn(`P02 The repository is for a different package: ${original}`)
        scorecard.P02 = { test: false, name: original }
      } else {
        cli.log('✅ Repository is not for a different package')
        scorecard.P02 = { test: true }
      }
    })
    .then(async () => {
      // P04 Naming
      const scopedRegex = new RegExp('@[a-z\\d][\\w-.]+/[a-z\\d][\\w-.]*')
      const prefixRegex = new RegExp('^(node-red|nodered)(?!-contrib-).*', 'i')
      if (scopedRegex.test(package.name)) {
        cli.log('✅ Package uses a Scoped Name')
        scorecard.P04 = { test: true }
      } else if (officialnodes.nodes.includes(package.name)) {
        cli.log('✅ Package is on the official nodes list')
        scorecard.P04 = { test: true }
      } else if (prefixRegex.test(package.name)) {
        // A new package should use a scoped name rather than switch to node-red-contrib
        if (await needsScopedName(package.name, ownMetadata, cli)) {
          cli.warn('P04 New Packages must not use the node-red prefix in their name, and should use a scoped name')
        } else {
          cli.warn('P04 Packages using the node-red prefix in their name must use node-red-contrib')
        }
        scorecard.P04 = { test: false }
      } else if (await needsScopedName(package.name, ownMetadata, cli)) {
        // Not a failure, as a published package cannot be renamed
        cli.warn('P04 New Packages should use a scoped name')
        scorecard.P04 = { test: false, warn: true }
      } else {
        cli.log('✅ Package uses a valid name')
        scorecard.P04 = { test: true }
      }
    })
    .then(() => {
      // MUST have Node-RED in keywords P05
      if (Object.hasOwn(package, 'keywords') && package.keywords.includes('node-red')) {
        cli.log(`✅ Node-RED Keyword Found`)
        scorecard.P05 = { test: true }
      } else {
        cli.warn('P05 Package.json keywords MUST contain node-red')
        scorecard.P05 = { test: false }
      }
    })
    .then(() => {
      // SHOULD declare min node-red version in node-red P06
      const version = package['node-red']?.version
      if (!version || semver.validRange(version) === null) {
        cli.warn('P06 Node-RED version compatibility not declared')
        scorecard.P06 = { test: false, warn: true }
      } else if (!semver.satisfies(ANY_FUTURE_VERSION, version)) {
        // The package will need updating for a future Node-RED release
        cli.warn(`P06 Node-RED version sets a maximum version: ${version}`)
        scorecard.P06 = { test: false, warn: true, version }
      } else {
        cli.log(`✅ Node-RED version declared: ${version}`)
        scorecard.P06 = { test: true, version }
      }
    })
    .then(() => {
      // SHOULD declare min node version in engines P07
      const version = package.engines?.node
      if (!version || semver.validRange(version) === null) {
        cli.warn('P07 Node version not declared in engines')
        scorecard.P07 = { test: false, warn: true }
      } else {
        cli.log(`✅ Node version declared: ${version}`)
        scorecard.P07 = { test: true, version }
      }
    })
    .then(() => {
      return scorecard
    })
    .catch((e) => {
      cli.error(e)
    })
}

module.exports = checkpackage
