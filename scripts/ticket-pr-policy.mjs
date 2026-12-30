export function activeHumanDecision(comments, head, humans, bindings = []) {
  if (!/^[a-f0-9]{40}$/.test(head)) return null;
  const decisions = comments.filter((comment) =>
    comment.user?.type === 'User' && humans.includes(comment.user.login) &&
    ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(comment.author_association) &&
    new RegExp(`^/(reviewed|revoke-review)(?: ${head})?$`).test((comment.body || '').trim()),
  ).sort((a, b) => new Date(b.updated_at || b.created_at) - new Date(a.updated_at || a.created_at) || b.id - a.id);
  const latest = decisions[0];
  if (!latest || latest.body.trim().startsWith('/revoke-review') || latest.updated_at !== latest.created_at) return null;
  const automatic = latest.body.trim() === '/reviewed';
  const matches = bindings.filter((binding) => binding.comment_id === latest.id && binding.head_sha === head && binding.comment_created_at === latest.created_at);
  if (automatic && matches.length !== 1) return null;
  if (automatic && !Number.isFinite(Date.parse(matches[0].recorded_at))) return null;
  return {
    login: latest.user.login, comment_id: latest.id, url: latest.html_url, head_sha: head, reviewed_at: latest.created_at,
    ...(automatic ? { recorded_at: matches[0].recorded_at } : {}),
  };
}
