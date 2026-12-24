const { expect } = require('chai')
const { parseRepository } = require('../src/libs/repository')

describe('parseRepository', () => {
  const cases = {
    'acme/repo': 'github.com/acme/repo',
    'github:acme/repo': 'github.com/acme/repo',
    'gitlab:acme/repo': 'gitlab.com/acme/repo',
    'bitbucket:acme/repo': 'bitbucket.org/acme/repo',
    'https://github.com/Acme/Repo': 'github.com/acme/repo',
    'https://www.github.com/acme/repo/': 'github.com/acme/repo',
    'github.com/acme/repo': 'github.com/acme/repo',
    'git+https://github.com/acme/repo.git': 'github.com/acme/repo',
    'https://github.com/acme/repo.js.git#main': 'github.com/acme/repo.js',
    'https://github.com/acme/repo/issues': 'github.com/acme/repo',
    'git://github.com/acme/repo.git': 'github.com/acme/repo',
    'git@github.com:acme/repo.git': 'github.com/acme/repo',
    'git+ssh://git@github.com/acme/repo.git': 'github.com/acme/repo',
    'ssh://git@github.com:22/acme/repo.git': 'github.com/acme/repo',
    'https://user:token@github.com/acme/repo.git': 'github.com/acme/repo',
    'https://gitlab.com/group/subgroup/repo.git': 'gitlab.com/group/subgroup/repo',
    'https://codeberg.org/acme/repo': 'codeberg.org/acme/repo',
  }
  Object.entries(cases).forEach(([url, id]) => {
    it(`understands ${url}`, () => {
      expect(parseRepository(url).id).to.equal(id)
      expect(parseRepository({ type: 'git', url })).to.include({ id, directory: '' })
    })
  })

  it('finds the directory of a package in a monorepo', () => {
    const url = 'https://github.com/acme/repo'
    expect(parseRepository({ url, directory: './packages/example/' }).directory).to.equal('packages/example')
    expect(parseRepository({ url, directory: '.' }).directory).to.equal('')
    expect(parseRepository(`${url}/tree/main/packages/example`)).to.include({ id: 'github.com/acme/repo', directory: 'packages/example' })
    expect(parseRepository('https://gitlab.com/a/b/c/-/tree/main/packages/example')).to.include({ id: 'gitlab.com/a/b/c', directory: 'packages/example' })
  })

  it('ignores anything else', () => {
    [undefined, null, '', {}, { url: 1 }, 'repo', 'https://github.com/acme', 'https://git.example.com/acme/repo', 'https://github.com.example.com/acme/repo', 'gist:abc'].forEach((repository) => {
      expect(parseRepository(repository), JSON.stringify(repository)).to.equal(undefined)
    })
  })
})
