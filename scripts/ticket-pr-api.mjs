const MAX_COLLECTION_PAGES = 100;

export function createApi(env = process.env, fetchImpl = fetch) {
  const github = 'https://api.github.com';
  async function request(url, token, method = 'GET', body) {
    if (!token) throw new Error('Required API credential unavailable');
    const response = await fetchImpl(url, {
      method, redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'gfrm-ticket-delivery' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error(`API request failed (${response.status})`);
    return response.status === 204 ? null : response.json();
  }
  return {
    gh(path, method, body) {
      if (!path.startsWith('/repos/') && path !== '/graphql') throw new Error('Untrusted GitHub API path');
      return request(github + path, env.GH_TOKEN, method, body);
    },
  };
}

export async function githubList(api, path) {
  const rows = [];
  for (let page = 1; page <= MAX_COLLECTION_PAGES; page++) {
    const response = await api.gh(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    const entries = Array.isArray(response) ? response : response.check_runs;
    if (!Array.isArray(entries)) throw new Error('Invalid GitHub collection');
    rows.push(...entries);
    if (entries.length < 100) return rows;
  }
  throw new Error('Collection pagination limit reached; no truncated evidence accepted');
}
