const semver = require('semver')
const { getJSON, postJSON } = require('./request')

const MAX_REQUESTS = 8
// Asks the registry for just the fields needed to install a package
const HEADERS = { accept: 'application/vnd.npm.install-v1+json' }

// Looks up packages on npm. Each package is only requested once, so use a new
// Registry for each run to avoid seeing out of date results.
class Registry {
  constructor() {
    this.packages = new Map()
    this.active = 0
    this.waiting = []
  }

  get(name) {
    if (!this.packages.has(name)) {
      this.packages.set(name, this._request(name))
    }
    return this.packages.get(name)
  }

  async _request(name) {
    if (this.active >= MAX_REQUESTS) {
      // The request that finishes hands its place over to this one
      await new Promise((resolve) => {
        this.waiting.push(resolve)
      })
    } else {
      this.active++
    }
    try {
      return await getJSON('https://registry.npmjs.org/' + name.replace('/', '%2f'), HEADERS)
    } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.active--
    }
  }

  // Finds the version npm would install for an entry in `dependencies`
  async resolve(name, spec) {
    const alias = /^npm:(@?[^@]+)(?:@(.*))?$/.exec(spec)
    if (alias) {
      name = alias[1]
      spec = alias[2] || 'latest'
    }
    if (semver.validRange(spec) === null && !/^[\w.-]+$/.test(spec)) {
      throw new Error(`${spec} is not an npm version`)
    }
    const { versions, 'dist-tags': tags } = await this.get(name)
    let version
    if (semver.validRange(spec) === null) {
      version = tags[spec]
    } else if (semver.satisfies(tags.latest, spec)) {
      version = tags.latest
    } else {
      version = semver.maxSatisfying(Object.keys(versions), spec)
    }
    if (!version) {
      throw new Error(`no version matches ${spec}`)
    }
    const { dependencies = {}, deprecated } = versions[version]
    return { name, version, dependencies, deprecated: Boolean(deprecated) }
  }

  // Finds which of a list of { name, version } have known vulnerabilities, using
  // the same data as `npm audit`
  async vulnerable(items) {
    if (items.length === 0) return []
    const query = {}
    items.forEach(({ name, version }) => {
      query[name] = [...new Set([...(query[name] || []), version])]
    })
    const advisories = await postJSON('https://registry.npmjs.org/-/npm/v1/security/advisories/bulk', query)
    return items.filter(({ name, version }) => (advisories[name] || []).some((advisory) => {
      return semver.satisfies(version, advisory.vulnerable_versions, { includePrerelease: true })
    }))
  }

  // Lists everything installed for a dependency, including itself. Anything
  // that cannot be looked up is passed to `onError` and left out.
  async tree(name, spec, onError) {
    const found = new Map()
    const visit = async (name, spec) => {
      let item
      try {
        item = await this.resolve(name, spec)
      } catch (error) {
        onError(name, spec, error)
        return
      }
      const id = `${item.name}@${item.version}`
      if (found.has(id)) return
      found.set(id, { id, name: item.name, version: item.version })
      await Promise.all(Object.entries(item.dependencies).map(([name, spec]) => visit(name, spec)))
    }
    await visit(name, spec)
    // Requests finish in any order, so sort to give consistent results
    return [...found.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
  }
}

module.exports = Registry
