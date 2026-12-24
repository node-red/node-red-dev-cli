const { Command, Flags } = require('@oclif/core')
const getFromNPM = require('../libs/npmget')
const checkpackage = require('../libs/checkpackage')
const checknodes = require('../libs/checknodes')
const fs = require('fs')
const checkdeps = require('../libs/checkdeps')
const p = require('path')

class ValidateCommand extends Command {
  async run() {
    const { flags } = await this.parse(ValidateCommand)
    const cli = this
    const npmstring = flags.npm
    let scorecard = {}
    let packagename
    let version
    let npm_metadata
    let path
    let cleanup = () => {}
    if (npmstring) {
      if (npmstring.includes('@')) {
        if (npmstring.indexOf('@') == 0) {
          packagename = '@' + npmstring.split('@')[1]
          version = npmstring.split('@')[2]
        } else {
          packagename = npmstring.split('@')[0]
          version = npmstring.split('@')[1]
        }
      } else {
        packagename = npmstring
        version = false
      }
      try {
        ({ path, metadata: npm_metadata, cleanup } = await getFromNPM(packagename, version))
      } catch (error) {
        cli.error(error)
      }
    } else if (flags.path) {
      if (p.isAbsolute(flags.path)) {
        npm_metadata = false
        path = flags.path
      } else {
        npm_metadata = false
        path = process.cwd() + '/' + flags.path
      }
    } else {
      path = process.cwd()
    }
    // async so that an error thrown synchronously still reaches the cleanup
    await (async () => checkpackage(path, cli, scorecard, npm_metadata))()
      .then((scorecard) => {
        let pkg = require(path + '/package.json')
        // Remove the file from the module-cache so if we're being run
        // programmatically we don't cache previous versions
        delete require.cache[require.resolve(path + '/package.json')]

        if (!Object.hasOwn(pkg['node-red'], 'nodes')) { // If no nodes declared skip node validation (could be a plugin)
          cli.warn('No nodes declared in package.json')
          return (scorecard)
        } else {
          return checknodes(path, cli, scorecard)
        }
      })
      .then((scorecard) => {
        return checkdeps(path, cli, scorecard)
      })
      .then(() => {
        if (flags.output) {
          try {
            fs.writeFileSync(flags.output, JSON.stringify(scorecard))
          } catch (err) {
            cli.error(err)
          }
        }
      })

      .catch((e) => {
        cli.error(e)
      })
      .finally(cleanup)
      .then(() => {
        cli.log('Complete')
      })
    if (!flags.embed) {
      cli.exit()
    }
  }
}

ValidateCommand.description = `Run the full suite of Validation tests
...
By default the tool will look in the current folder for a package, 
you can also specify a path with --path or a published npm package with --npm.
`

ValidateCommand.flags = {
  npm: Flags.string({ char: 'n', description: 'Name of package on npm to validate' }),
  path: Flags.string({ char: 'p', description: 'Path of package  to validate' }),
  output: Flags.string({ char: 'o', description: 'Path to write scorecard file to' }),
  embed: Flags.string({ char: 'e', description: 'use when running embedded in anothe node app' }),
}

module.exports = ValidateCommand
