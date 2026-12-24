const semver = require('semver')
const Registry = require('./registry')
const badpackages = require('../badpackages.json')

// Based on the 95th percentile (180) of a sample of 298 packages in the catalogue, Dec 2026
const MAX_INSTALLED = 200

async function checkdeps(path, cli, scorecard) {
  const package = require(path + '/package.json')
  // Remove the file from the module-cache so if we're being run
  // programmatically we don't cache previous versions
  delete require.cache[require.resolve(path + '/package.json')]

  const registry = new Registry()
  const dependencies = Object.entries(package.dependencies || {})

  cli.log('    ---Validating Dependencies---')

  const unchecked = new Set()
  const trees = await Promise.all(dependencies.map(([name, spec]) => {
    return registry.tree(name, spec, (name, spec, error) => {
      unchecked.add(`${name}@${spec} (${error.message})`)
    })
  }))
  unchecked.forEach(item => cli.warn(`Unable to check dependency ${item}`))

  // Should not depend on Node-RED itself, or install too many packages D01
  const nodeRed = dependencies.map(([name]) => name).filter(name => name === 'node-red' || name.startsWith('@node-red/'))
  const installed = new Set(trees.flat().map(({ id }) => id)).size
  scorecard.D01 = { test: nodeRed.length === 0 && installed <= MAX_INSTALLED, total: dependencies.length, installed }
  if (nodeRed.length > 0) {
    cli.warn(`D01 Node-RED should not be a dependency: ${nodeRed.join(', ')}`)
    scorecard.D01.nodeRed = nodeRed
  }
  if (installed > MAX_INSTALLED) {
    cli.warn(`D01 Package installs a large number of packages (${installed})`)
  }
  if (scorecard.D01.test) {
    cli.log(`✅ Package has ${dependencies.length} dependencies, installing ${installed} packages`)
  }

  // Check dependency tree doesn't contain known incompatible packages D02
  const incompatible = new Set()
  trees.forEach((tree, i) => {
    tree.forEach(({ id, name, version }) => {
      if (Object.hasOwn(badpackages, name) && semver.satisfies(version, badpackages[name])) {
        cli.warn(`D02 Incompatible package ${id} found as dependency of ${dependencies[i][0]}`)
        incompatible.add(id)
      }
    })
  })
  if (incompatible.size === 0) {
    cli.log(`✅ No incompatible packages found in dependency tree`)
    scorecard.D02 = { test: true }
  } else {
    scorecard.D02 = { test: false, packages: [...incompatible] }
  }

  // Check for deprecated or vulnerable dependencies D03
  // Only looks at direct dependencies, as those are the ones the author can change
  const installs = (await Promise.all(dependencies.map(([name, spec]) => {
    // Anything that cannot be looked up has already been reported
    return registry.resolve(name, spec).then(item => ({ ...item, dependency: name }), () => undefined)
  }))).filter(Boolean)
  const describe = ({ dependency, version }) => `${dependency}@${version}`
  const deprecated = installs.filter(item => item.deprecated).map(describe)
  let vulnerable = []
  let audited = true
  try {
    vulnerable = (await registry.vulnerable(installs)).map(describe)
  } catch (error) {
    cli.warn(`D03 Unable to check for known vulnerabilities: ${error.message}`)
    audited = false
  }
  deprecated.forEach(item => cli.warn(`D03 ${item} is deprecated`))
  vulnerable.forEach(item => cli.warn(`D03 ${item} has known vulnerabilities`))
  if (deprecated.length > 0 || vulnerable.length > 0) {
    scorecard.D03 = { test: false, deprecated, vulnerable }
  } else if (audited) {
    cli.log('✅ No deprecated or vulnerable dependencies')
    scorecard.D03 = { test: true }
  }

  return scorecard
}

module.exports = checkdeps
