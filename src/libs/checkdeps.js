const semver = require('semver');
const Registry = require('./registry');
const badpackages = require('../badpackages.json');

async function checkdeps(path, cli, scorecard, npm_metadata) {
    const package = require(path+'/package.json');
    // Remove the file from the module-cache so if we're being run
    // programmatically we don't cache previous versions
    delete require.cache[require.resolve(path+'/package.json')]

    const registry = new Registry()
    const dependencies = Object.entries(package.dependencies || {})

    cli.log('    ---Validating Dependencies---')

    // Should have 6 or less dependencies D01
    // 6 is based on the 95th percentile of all packages in catalog at Oct 2021, use https://flows.nodered.org/flow/df33d0171d3d095d7c7b70169b9aa759 to recalculate
    const depcount = dependencies.length
    if (depcount <= 6) {
        cli.log(`✅ Package has ${depcount} dependencies`)
    } else {
        cli.warn(`D01 Package has a large number of dependencies (${depcount})`)
    }
    scorecard.D01 = {'test' : depcount <= 6, total : depcount}

    // Check dependency tree doesn't contain known incompatible packages D02
    const incompatible = new Set()
    const unchecked = new Set()
    const trees = await Promise.all(dependencies.map(([name, spec]) => {
        return registry.tree(name, spec, (name, spec, error) => {
            unchecked.add(`${name}@${spec} (${error.message})`)
        })
    }))
    unchecked.forEach(item => cli.warn(`D02 Unable to check dependency ${item}`))
    trees.forEach((tree, i) => {
        tree.forEach(({id, name, version}) => {
            if (Object.hasOwn(badpackages, name) && semver.satisfies(version, badpackages[name])) {
                cli.warn(`D02 Incompatible package ${id} found as dependency of ${dependencies[i][0]}`)
                incompatible.add(id)
            }
        })
    })
    if (incompatible.size === 0) {
        cli.log(`✅ No incompatible packages found in dependency tree`)
        scorecard.D02 = {'test' : true}
    } else {
        scorecard.D02 = {'test' : false, packages : [...incompatible]}
    }

    // Check if dependencies are out of date D03
    const outdated = []
    for (const [name, spec] of dependencies) {
        // Ignore anything that isn't a version range, such as a git url
        if (semver.validRange(spec) === null) {
            continue
        }
        let latest
        try {
            latest = (await registry.get(name))['dist-tags'].latest
        } catch (error) {
            cli.warn(`D03 Unable to find the latest version of ${name}: ${error.message}`)
            outdated.push(name)
            continue
        }
        if (!semver.satisfies(latest, spec)) {
            cli.warn(`D03 ${name} is not at latest version, package.json specifies: ${spec}, latest is: ${latest}`)
            outdated.push(name)
        }
    }
    if (outdated.length === 0) {
        cli.log(`✅ All prod dependencies using latest versions`)
        scorecard.D03 = {'test' : true}
    } else {
        scorecard.D03 = {'test' : false, packages : outdated}
    }

    return scorecard
}

module.exports = checkdeps
