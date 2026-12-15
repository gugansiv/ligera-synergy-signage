// Abort stalled requests, including a response body that stops arriving.
export async function requestJSON(url, options = {}, timeout = 20000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const data = response.status === 204 ? null : await response.json().catch(() => null);
    if (!response.ok) {
      throw Object.assign(new Error(data?.error || 'Request failed. Please try again.'), {
        status: response.status,
      });
    }
    if (response.status !== 204 && data === null)
      throw Error('The server returned an unreadable response.');
    return { data, response };
  } catch (error) {
    if (controller.signal.aborted)
      throw Error('Request timed out. Refresh to check the latest changes.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function latestRequest() {
  let generation = 0;
  return () => {
    const current = ++generation;
    return () => generation === current;
  };
}
