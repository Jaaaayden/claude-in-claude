// The Claude project that new side chats start in, so that they stay together.
// Only a classic project can hold chats. One with a "Project coordinator" is a conversation of its own (seen
// 2026-12-30): its page is not at /project/<id>, and what is typed there goes to the coordinator.
//   stored as `projectEach`: true when each main chat gets a project of its own:
//     `project` on that chat's node in the tree: { id, name }, or { off: true } for normal chats there.
//     Rabbit Hole opens the page for a new project and fills in the name. The person presses Create.
//   stored as `project`: { id, name, on }   one for all, used while projectEach is off. name: '' while it is not known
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
  const CREATE_URL = ORIGIN + '/projects/create';
  // The list of projects, and the page for a new one.
  const amongProjects = (url) => /^\/projects(\/|$)/.test(new URL(url).pathname);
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

  // Its project: { id, name }, null for normal chats, or 'new' when one is still to be made. top: the main chat's node.
  function homeOf(top, shared, each) {
    if (!each) return shared && shared.on ? shared : null;
    const own = top && top.project;
    return !own ? 'new' : own.off ? null : own;
  }

  // A name for the project of a main chat: its title, or else the first of these that says something.
  const nameFor = (title, suffix, ...others) => projectName(title, suffix) || others.map((x) => projectName(x)).find(Boolean) || 'Side chats';

  return { CREATE_URL, amongProjects, homeOf, nameFor, projectId, projectUrl, onProject, projectName, projectLabel: quoted, startUrl };
});
