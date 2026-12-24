# Changelog

## 0.2.1

- **P06** and **P07** warn, rather than fail, if no Node-RED or Node.js version is declared. In the
  scorecard file, they now have `warn: true` as well as `test: false`.

## 0.2.0

### Breaking changes

- Node.js 22.9 or later is required.
- `require('node-red-dev')` only exports `run()`. It no longer re-exports `@oclif/command`, and
  `@oclif/command/flush` is no longer installed. Remove any use of `flush` after calling `run()`,
  as the scorecard has already been written when it resolves.
- The scorecard file has changed:
  - A check can have `warn: true` as well as `test: false`, if it should be shown as a warning
    rather than a failure.
  - P02 and D03 are left out if there is not enough information to decide.
  - P06 has the declared `version` in place of the list of compatible `versions`.
  - P08 has been removed.
  - D01 adds `installed`, and `nodeRed` if Node-RED is a dependency.
  - D03 has `deprecated` and `vulnerable` in place of `packages`.

### Changes to the checks

These can change the result for a package that has not changed itself.

- **P02** is enabled again. It warns if the repository is for the package it was forked from.
- **P04** warns if a package first published since 31 January 2022 does not use a scoped name.
  This was always meant to be reported, but had no effect.
- **P05** fails if the `node-red` keyword is missing. It always passed before.
- **P06** fails if no Node-RED version is declared, and warns if a maximum version is set.
  It no longer depends on the current releases of Node-RED.
- **P07** fails if no Node.js version is declared. It is no longer compared with the versions
  supported by Node-RED.
- **P08** has been removed. A fork can keep the same name under a different scope.
- **D01** warns if `node-red` or `@node-red/*` is a dependency, or if more than 200 packages would
  be installed. It no longer limits the number of dependencies listed in `package.json`.
- **D02** looks for incompatible packages in every dependency. It only checked the first one before.
- **D03** warns about dependencies that are deprecated or have known vulnerabilities, rather than
  any that are behind the latest version.

### Other changes

- A `package.json` without a `node-red` section no longer stops the validation with an error.
- The dependency checks always use the public npm registry, ignoring any registry set in `.npmrc`.
- Proxy environment variables are no longer used by default. On Node.js 24, set
  `NODE_USE_ENV_PROXY=1` to use them.
- Runs in the same process no longer share state. Overlapping runs could validate each other's
  package, and a new version of a package could be given the results of the previous one.
- `--npm` downloads to a new temporary directory each time and removes it afterwards.
- `--npm` gives a clear error for a package or version that does not exist.
- Deprecated and vulnerable dependencies have been replaced or updated.
