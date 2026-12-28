export type InvestorSliderExtendedPanelId = 'journey' | 'allocations'

export interface InvestorSliderExtendedLayout {
  active: InvestorSliderExtendedPanelId | null
  setActive: (id: InvestorSliderExtendedPanelId | null) => void
  toggle: (id: InvestorSliderExtendedPanelId) => void
}
