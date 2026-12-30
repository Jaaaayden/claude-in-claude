// The one Claude project that new side chats start in, so that they stay together.
//   stored as `project`: { id, name, on }   name: '' while it is not known
//   stored as `projectTip`: true once the offer was made, so it is made once
(function (root, make) {
  const api = make();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RH = Object.assign(root.RH || {}, api);
})(globalThis, function () {
  const ORIGIN = 'https://claude.ai';
  const PATH = /^\/project\/([\w-]{8,})(?=\/|$)/;

  // The id in the address of a claude.ai project, or null. A pasted link may lack https://.
  function projectId(link) {
    const text = String(link || '').trim();
    let url;
    try {
      url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : 'https://' + text);
    } catch {
      return null;
    }
    if (url.origin !== ORIGIN || url.username || url.password) return null;
    const m = PATH.exec(url.pathname);
    if (!m) return null;
    return /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(m[1]) ? m[1].toLowerCase() : m[1]; // two spellings, one project
  }
  const projectUrl = (id) => ORIGIN + '/project/' + id;

  // Is this address that project's own page, and not one of its chats?
  const onProject = (url, id) => !!id && projectId(url) === id && /^\/project\/[\w-]+\/?$/.test(new URL(url).pathname);

  // The name in a tab title such as "Side chats - Claude", or '' when the title does not say it.
  function projectName(title, suffix) {
    const name = String(title || '').replace(suffix, '').trim();
    return /^(claude|chat|new chat|projects?|untitled)?$/i.test(name) ? '' : name.slice(0, 60);
  }
  const quoted = (p) => (p.name ? '\u201c' + p.name + '\u201d' : 'your project');

  // Where a side chat that was never sent starts. plain: its project could not be used.
  const startUrl = (project, node, fresh) => (project && project.on && !(node && node.plain) ? projectUrl(project.id) : fresh);

  return { projectId, projectUrl, onProject, projectName, projectLabel: quoted, startUrl };
});
