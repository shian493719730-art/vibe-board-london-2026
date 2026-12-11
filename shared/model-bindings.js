// A role has one explicit route per project; global defaults remain untouched.
export function bindProjectRoute(project, role, route, roles, memberId) {
  if (project?.type !== 'project' || !roles[role] || !route?.provider || !route?.model) return false;
  project.modelRoutes = {...project.modelRoutes, [role]: {provider: route.provider, model: route.model}};
  project.members ||= [];
  if (!project.members.some(m => m.kind === 'ai' && m.role === role)) project.members.push({id: memberId, kind: 'ai', role, name: roles[role].name});
  return true;
}
