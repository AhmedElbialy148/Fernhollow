/**
 * Maps API {@link Project} rows to {@link ProjectBoardTableItem} with badge-friendly
 * `address`, `owner`, `lender`, and `titleCompany` shapes (label + bg/fg).
 *
 * Use after `projectsHook.getAll`, `create`, `update`, or any path that replaces board
 * `data` so colored pills match `loadProjects` / table column renderers.
 */

import type { Project } from '@/lib/types'
import type { ProjectBoardTableItem } from '../config/table-config'

export function mapApiProjectToBoardItem(project: Project): ProjectBoardTableItem {
  const statusName = project.project_status?.name?.trim() ?? ''
  return {
    ...project,
    status: statusName,
    address: {
      label: project.address || 'N/A',
      bg: project.color_bg ?? null,
      fg: project.color_text ?? null,
    } as ProjectBoardTableItem['address'],
    owner: {
      label: project.company?.name || 'N/A',
      bg: project.company?.color_bg ?? null,
      fg: project.company?.color_text ?? null,
    } as ProjectBoardTableItem['owner'],
    lender: project.lender_org
      ? {
          label: project.lender_org.name || 'N/A',
          bg: project.lender_org.color_bg ?? null,
          fg: project.lender_org.color_text ?? null,
        }
      : null,
    titleCompany: {
      label: project.title_company?.name || 'N/A',
      bg: project.title_company?.color_bg ?? null,
      fg: project.title_company?.color_text ?? null,
    } as ProjectBoardTableItem['titleCompany'],
  }
}

export function mapApiProjectsToBoardItems(projects: Project[]): ProjectBoardTableItem[] {
  return projects.map(mapApiProjectToBoardItem)
}
