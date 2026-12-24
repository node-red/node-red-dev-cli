const { getJSON } = require('./request')

// Where to read a file from the default branch of a repository on each host
const HOSTS = {
  'github.com': repo => `https://raw.githubusercontent.com/${repo}/HEAD/`,
  'gitlab.com': repo => `https://gitlab.com/${repo}/-/raw/HEAD/`,
  'bitbucket.org': repo => `https://bitbucket.org/${repo}/raw/HEAD/`,
  'codeberg.org': repo => `https://codeberg.org/${repo}/raw/HEAD/`,
}

const SHORTCUTS = { github: 'github.com', gitlab: 'gitlab.com', bitbucket: 'bitbucket.org' }

// Parses the `repository` of a package.json. Returns undefined if there isn't
// one, or it is not on a host we know how to read files from.
function parseRepository(repository) {
  const url = typeof repository === 'string' ? repository : repository?.url
  if (typeof url !== 'string') return undefined
  let host
  let path
  // owner/repo or github:owner/repo
  const shortcut = /^(?:(github|gitlab|bitbucket):)?([^/:@\s]+\/[^:@\s]+)$/.exec(url)
  // https://host/owner/repo, git+ssh://git@host/owner/repo or git@host:owner/repo
  const full = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([\w.-]+)(?::\d+(?=\/))?[/:](.+)$/i.exec(url)
  if (full && Object.hasOwn(HOSTS, full[1].toLowerCase().replace(/^www\./, ''))) {
    host = full[1].toLowerCase().replace(/^www\./, '')
    path = full[2]
  } else if (shortcut) {
    host = SHORTCUTS[shortcut[1] || 'github']
    path = shortcut[2]
  } else {
    return undefined
  }
  path = path.replace(/[?#].*$/, '')
  // A link to a directory, such as owner/repo/tree/main/packages/example
  const [root, linked = ''] = path.split(/\/(?:-\/)?(?:tree|src|blob)\/(?:branch\/)?[^/]+/)
  const parts = root.replace(/^\/+|\/+$/g, '').replace(/\.git$/, '').split('/')
  if (parts.length < 2) return undefined
  // Only GitLab has nested groups
  const repo = (host === 'gitlab.com' ? parts : parts.slice(0, 2)).join('/')
  const directory = (typeof repository.directory === 'string' && repository.directory) || linked
  return {
    id: `${host}/${repo}`.toLowerCase(),
    host,
    repo,
    directory: directory.replace(/^(\.?\/)+|\/+$/g, '').replace(/^\.$/, ''),
  }
}

// Reads package.json from the default branch of a repository
function getRepositoryPackage({ host, repo, directory }) {
  const path = [...directory.split('/').filter(Boolean), 'package.json'].map(encodeURIComponent).join('/')
  return getJSON(HOSTS[host](repo) + path)
}

module.exports = { parseRepository, getRepositoryPackage }
