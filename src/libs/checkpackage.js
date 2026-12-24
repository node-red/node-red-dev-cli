const semver = require('semver')
// const nodegit = require('nodegit');
const { getJSON } = require('./request')
const officialnodes = require('../officalnodes.json')

// Only needed by the P02 check, which is currently disabled
// eslint-disable-next-line no-unused-vars
function isGitUrl(str) {
  // var regex = /(?:git|ssh|https?|git@[-\w.]+):(\/\/)?(.*?)(\.git)(\/?|\#[-\d\w._]+?)$/;
  var regex = /(?:git|ssh|https?|git@[-\w.]+):(\/\/)?(.*?)(\/?|#[-\d\w._]+?)$/
  return regex.test(str)
};

// A range that does not include this must have a maximum version
const ANY_FUTURE_VERSION = '999999.0.0'

// Packages first published before scoped names were asked for do not need one
// https://nodered.org/blog/2022/01/31/introducing-scorecard
const SCOPED_NAMES_FROM = Date.parse('2022-01-31T00:00:00.000Z')

// Whether a package was first published after new packages were asked to use a
// scoped name. If that cannot be determined, it is given the benefit of the doubt.
async function needsScopedName(name, npm_metadata, cli) {
  let metadata = npm_metadata
  if (!metadata) {
    try {
      metadata = await getJSON('https://registry.npmjs.org/' + name.replace('/', '%2f'))
    } catch (error) {
      // Not on npm, so this will be its first publish
      if (error.status === 404) return true
      cli.warn(`P04 Unable to find when ${name} was first published: ${error.message}`)
      return false
    }
  }
  return Date.parse(metadata.time?.created) >= SCOPED_NAMES_FROM
}

function checkpackage(path, cli, scorecard, npm_metadata) {
  const package = require(path + '/package.json')
  // Remove the file from the module-cache so if we're being run
  // programmatically we don't cache previous versions
  delete require.cache[require.resolve(path + '/package.json')]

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
    // Test P02 Disabled pending a more effieint method than nodegit
    // .then(() => {
    //     // Check package in repository is the same name as the package.json (check for forks) - This may need more thought and testing P02
    //    if (package.hasOwnProperty('repository')){
    //        let repourl = package.repository.url
    //        let repo = p.basename(repourl)
    //        const repopath = os.tmpdir()+'/'+repo
    //        if (!fs.existsSync(repopath)){
    //            fs.mkdirSync(repopath);
    //        } else{
    //            fs.rmSync(repopath+'/', { recursive:true })
    //        }
    //        //Fix for repourls that contain credentials eg 'git@github.com:username/project.git'
    //        if (repourl.indexOf('@') != -1){ repourl = 'https://'+repourl.replace(':', '/').split('@')[1]}
    //       if (!isGitUrl(repourl)){
    //            cli.error('Invalid Repository URL: '+ repourl)
    //        }
    //        return nodegit.Clone(repourl, repopath)
    //        .then(function (r){
    //            if (package.repository.hasOwnProperty('directory')){
    //                let path = r.workdir()+package.repository.directory
    //            } else{
    //                let path = r.workdir()
    //            }
    //            let repopackage = require(path+'/package.json')
    //            delete require.cache[require.resolve(path+'/package.json')]
    //            if (package.name != repopackage.name){
    //                cli.warn('P02 Package name does not match package.json in repository')
    //                scorecard.P02 = {'test' : false}
    //            } else {
    //                cli.log('✅ Package Name Matches Repository')
    //                scorecard.P02 = {'test' : true}
    //            }
    //        })
    //        .catch((e) =>{
    //            cli.error('P02 Failed to clone git repository '+e)
    //            scorecard.P02 = {'test' : false}
    //        })
    //    } else {
    //        cli.warn('P02 No Repository listed in package.json')
    //        scorecard.P02 = {'test' : false}
    //    }
    // })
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
        if (await needsScopedName(package.name, npm_metadata, cli)) {
          cli.warn('P04 New Packages must not use the node-red prefix in their name, and should use a scoped name')
        } else {
          cli.warn('P04 Packages using the node-red prefix in their name must use node-red-contrib')
        }
        scorecard.P04 = { test: false }
      } else if (await needsScopedName(package.name, npm_metadata, cli)) {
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
        scorecard.P06 = { test: false }
      } else if (!semver.satisfies(ANY_FUTURE_VERSION, version)) {
        // Not a failure, but the package will need updating for a future Node-RED release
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
        scorecard.P07 = { test: false }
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
