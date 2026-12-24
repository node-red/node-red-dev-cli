async function get(url, options) {
  let response
  try {
    response = await fetch(url, options)
  } catch (error) {
    // fetch reports every network problem as 'fetch failed', with the reason in cause
    const reason = (error.cause && (error.cause.message || error.cause.code)) || error.message
    throw new Error(`Request to ${url} failed: ${reason}`, { cause: error })
  }
  if (!response.ok) {
    const error = new Error(`Request to ${url} failed with status code ${response.status}`)
    error.status = response.status
    throw error
  }
  return response
}

async function getJSON(url, headers) {
  return (await get(url, { headers })).json()
}

async function postJSON(url, body) {
  const options = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  return (await get(url, options)).json()
}

async function getBuffer(url) {
  return Buffer.from(await (await get(url)).arrayBuffer())
}

module.exports = { getJSON, postJSON, getBuffer }
