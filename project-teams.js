// Keep the existing participatingTeams key for saved projects.
export const projectTeamCaption = '主要贡献团队';
const teams = [['algorithm','算法'], ['foundation','基模'], ['product','产品']];
const keys = teams.map(([key]) => key);

export function validateProjectTeams(value, path) {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.length !== new Set(value).size || value.some(key => !keys.includes(key))) {
    throw Error(path + ' ' + projectTeamCaption + '无效或重复');
  }
}

export function setProjectTeams(project, values, initial) {
  // Preserve changes received from another editor while a status form was open.
  const selected = keys.filter(key => {
    const checked = values.includes(key);
    if (initial && initial.includes(key) === checked) return project.participatingTeams?.includes(key);
    return checked;
  });
  if (selected.length) project.participatingTeams = selected;
  else delete project.participatingTeams;
}

export function projectTeamLabel(project) {
  return teams.filter(([key]) => project.participatingTeams?.includes(key)).map(([,name]) => name).join(' · ');
}

export function projectTeamField(project, editable) {
  const label = projectTeamLabel(project);
  if (!editable && !label) return '';
  const choices = editable ? teams.map(([key,name]) =>
    '<label><input type="checkbox" name="participatingTeams" value="'+key+'"'+
    (project.participatingTeams?.includes(key) ? ' checked' : '')+'><span>'+name+'</span></label>'
  ).join('') : '<span>'+label+'</span>';
  return '<div class="project-teams" role="group" aria-label="'+projectTeamCaption+'"><span class="team-caption">'+projectTeamCaption+'</span>'+choices+'</div>';
}
