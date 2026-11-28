export interface ComposerPredictionRequest {
  sessionPath: string
  /** The committed assistant entry that made the composer eligible. */
  turnId: string
  requestId: string
}
