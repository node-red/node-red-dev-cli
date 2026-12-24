node-red-dev
============

Node-RED Node Developer Tools

Requires Node.js 22.9 or later. The checks are described in the [documentation](https://github.com/node-red/node-red-dev-cli/blob/main/docs/index.md).

[![oclif](https://img.shields.io/badge/cli-oclif-brightgreen.svg)](https://oclif.io)
[![Version](https://img.shields.io/npm/v/node-red-dev.svg)](https://npmjs.org/package/node-red-dev)
[![Downloads/week](https://img.shields.io/npm/dw/node-red-dev.svg)](https://npmjs.org/package/node-red-dev)
[![License](https://img.shields.io/npm/l/node-red-dev.svg)](https://github.com/node-red/node-red-dev-cli/blob/main/package.json)

<!-- toc -->
* [Usage](#usage)
* [Commands](#commands)
* [Using from another application](#using-from-another-application)
<!-- tocstop -->

# Usage
<!-- usage -->
```sh-session
$ npm install -g node-red-dev
$ node-red-dev COMMAND
running command...
$ node-red-dev (--version|-v|version)
node-red-dev/0.2.0 darwin-x64 node-v24.24.0
$ node-red-dev --help [COMMAND]
USAGE
  $ node-red-dev COMMAND
...
```
<!-- usagestop -->
# Commands
<!-- commands -->
* [`node-red-dev help [COMMAND]`](#node-red-dev-help-command)
* [`node-red-dev validate`](#node-red-dev-validate)

## `node-red-dev help [COMMAND]`

Display help for node-red-dev.

```
USAGE
  $ node-red-dev help [COMMAND...] [-n]

ARGUMENTS
  [COMMAND...]  Command to show help for.

FLAGS
  -n, --nested-commands  Include all nested commands in the output.

DESCRIPTION
  Display help for node-red-dev.
```

_See code: [@oclif/plugin-help](https://github.com/oclif/plugin-help/blob/7.0.16/src/commands/help.ts)_

## `node-red-dev validate`

Run the full suite of validation tests

```
USAGE
  $ node-red-dev validate [-n <value>] [-p <value>] [-o <value>] [-e <value>]

FLAGS
  -e, --embed=<value>   Use when running embedded in another Node.js app
  -n, --npm=<value>     Name of package on npm to validate
  -o, --output=<value>  Path to write scorecard file to
  -p, --path=<value>    Path of package to validate

DESCRIPTION
  Run the full suite of validation tests

  By default the tool will look in the current folder for a package,
  you can also specify a path with --path or a published npm package with --npm.
```

_See code: [src/commands/validate.js](https://github.com/node-red/node-red-dev-cli/blob/v0.2.0/src/commands/validate.js)_
<!-- commandsstop -->

# Using from another application
<!-- keep in step with src/index.js -->

`run` takes the same arguments as the command line. Set `--embed` so that it returns to
your application rather than exiting. The scorecard has been written once the promise resolves,
and the promise rejects if the package could not be validated.

```js
const { run } = require('node-red-dev')

await run(['validate', '--path', '/path/to/package', '--output', 'scorecard.json', '--embed', 'true'])
```
