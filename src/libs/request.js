async function get(url) {
  let response
  try {
    response = await fetch(url)
  } catch (error) {
    // fetch reports every network problem as 'fetch failed', with the reason in cause
    const reason = (error.cause && (error.cause.message || error.cause.code)) || error.message
    throw new Error(`Request to ${url} failed: ${reason}`, {cause: error})
  }
  if (!response.ok) {
    const error = new Error(`Request to ${url} failed with status code ${response.status}`)
    error.status = response.status
    throw error
  }
  return response
}

async function getJSON(url) {
  return (await get(url)).json()
}

async function getBuffer(url) {
  return Buffer.from(await (await get(url)).arrayBuffer())
}

module.exports = {getJSON, getBuffer}
