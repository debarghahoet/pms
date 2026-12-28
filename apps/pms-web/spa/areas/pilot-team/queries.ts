// The team's reads live in shared/ (the people area's person page reads the same KPIs); this re-exports them for the area's own files.
export { loadPersonKpis, loadTeam, personKpisQuery, personTeamQuery, teamQuery } from '../../shared/pilotKpis.ts';
