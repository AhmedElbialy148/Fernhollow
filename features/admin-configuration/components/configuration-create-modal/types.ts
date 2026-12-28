export type ConfigurationEntityCreateMode =
  | 'companies'
  | 'lenders'
  | 'realtors'
  | 'contractors'
  | 'titleCompanies'
  | 'projectStatuses'

export interface ConfigurationEntityCreatedPayload {
  mode: ConfigurationEntityCreateMode
  record: { id: string }
}

export interface ConfigurationAddFormByModeProps {
  mode: ConfigurationEntityCreateMode
  onSuccess?: () => void
  onCancel?: () => void
  /** Prefills the primary name field (and related single-line label fields where applicable). */
  initialName?: string
  /** Fired when a form returns a created record (e.g. title company id for “new” badges). */
  onEntityCreated?: (payload: ConfigurationEntityCreatedPayload) => void
}

export interface ConfigurationCreateInstructionsModalProps {
  showModal: boolean
  setShowModal: (show: boolean) => void
  mode: ConfigurationEntityCreateMode
  initialName?: string
  /** Called after the inner form succeeds; modal closes after this. */
  onSuccess?: () => void
  onEntityCreated?: (payload: ConfigurationEntityCreatedPayload) => void
  height?: string
}
