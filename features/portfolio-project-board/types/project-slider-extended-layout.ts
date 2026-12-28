export type ProjectSliderExtendedPanelId = 'allocations'

export interface ProjectSliderExtendedLayout {
  active: ProjectSliderExtendedPanelId | null
  setActive: (id: ProjectSliderExtendedPanelId | null) => void
  toggle: (id: ProjectSliderExtendedPanelId) => void
}
