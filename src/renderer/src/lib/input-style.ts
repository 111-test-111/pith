/** Single-line fields share the sessions sidebar filter's text and insets.
 * Text follows the interface preference; geometry keeps the app's 16px rem. */
export const SINGLE_LINE_INPUT_FRAME = 'app-input-field rounded-control'
export const SINGLE_LINE_INPUT_TEXT = 'text-xs'
export const SINGLE_LINE_INPUT_PADDING_X = 'px-3.5'
export const SINGLE_LINE_INPUT_PADDING_Y = 'py-[var(--app-field-padding-y)]'
export const SINGLE_LINE_INPUT_PADDING = `${SINGLE_LINE_INPUT_PADDING_X} ${SINGLE_LINE_INPUT_PADDING_Y}`

/** Menu searches and editable picker triggers share the single-line field geometry. */
const COMBOBOX_LAYOUT = `app-single-line ${SINGLE_LINE_INPUT_TEXT} ${SINGLE_LINE_INPUT_PADDING_X}`
export const COMBOBOX_INPUT_FRAME = `${COMBOBOX_LAYOUT} ${SINGLE_LINE_INPUT_FRAME}`
export const COMBOBOX_TRIGGER_FRAME = `${COMBOBOX_LAYOUT} app-picker-trigger rounded-control`

/** Match the Review turn and Git branch rows. */
export const PANE_PICKER_ROW = 'min-h-9 rounded-lg px-2 py-2 text-xs'
