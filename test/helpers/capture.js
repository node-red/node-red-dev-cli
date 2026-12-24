// Runs `fn`, collecting anything written to stdout/stderr rather than
// letting it get mixed up with the test report.
async function capture(fn) {
  const original = { stdout: process.stdout.write, stderr: process.stderr.write }
  const output = { stdout: '', stderr: '' }
  Object.keys(original).forEach((stream) => {
    process[stream].write = (chunk, encoding, callback) => {
      output[stream] += chunk
      const done = typeof encoding === 'function' ? encoding : callback
      if (done) done()
      return true
    }
  })
  try {
    output.result = await fn()
  } catch (error) {
    output.error = error
  } finally {
    process.stdout.write = original.stdout
    process.stderr.write = original.stderr
  }
  return output
}

module.exports = capture
