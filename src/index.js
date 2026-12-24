const path = require('path')
const { run } = require('@oclif/core')

const ROOT = path.join(__dirname, '..')

module.exports = {
  // Runs a command in the current process, for example:
  //   run(['validate', '-p', path, '-o', output, '-e', 'true'])
  // Resolves once the command has finished and any output file is written.
  async run(argv) {
    const { exitCode } = process
    try {
      return await run(argv, ROOT)
    } finally {
      // oclif sets this when a command fails, but here that would change the
      // exit code of the application that called us
      process.exitCode = exitCode
    }
  },
}
