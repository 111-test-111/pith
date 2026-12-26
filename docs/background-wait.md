# Waiting for background work

When the answer depends on a background command or a delegated report, the model can do independent work and then call `wait`. The SDK keeps the current run open through this tool call and gives the model the collected results before its final reply. A foreground `agent` call already returns its own report.

The model decides which results its answer needs. If it skips `wait`, an unclaimed completion reaches the active run as a steering message. If the parent has already finished and is idle, the completion normally starts another run in the same conversation.

The SDK includes the final-answer guideline in the system prompt only when it declares `wait` to the model. A pending `bash` or background `agent` receipt then supplies a `waitTarget` ready to pass in `targets`. A pending `bash_task` status or output read supplies the same target. With a restricted tool set that omits or hides `wait`, these receipts describe automatic delivery instead. Task and run IDs enter the conversation in tool results, so launching another job leaves the system prompt and tool declarations stable.

```json
{
  "targets": [
    { "kind": "bash", "taskId": "<id from bash>" },
    { "kind": "subagent", "runId": "<runId from agent>" }
  ],
  "mode": "all"
}
```

`targets` accepts 1–32 entries from the owning session's selected branch. Repeated targets count once. A resumed child has a new run ID. The default mode, `any`, returns when a fresh result is available and lists remaining targets in `pending`. `all` waits for every selected result. A target whose result is already in the conversation or its steering queue is identified in `delivered`. A history reference can be returned after the original log or child session has been removed.

The receipt includes each command's exit status and bounded output, or each child's terminal status and report. A child finishes after its own work drains and its terminal record and cleanup complete. Failures and individual stops are terminal results. User steering, an answer to an asynchronous question, or a child's `message_parent` interrupts the wait and leaves the jobs running. Follow-ups keep their usual position. User input still passes through the ordinary Rewind checkpoint barrier. Session Stop, branch teardown and quit cancel the waiter with their existing ownership and queue rules.

`SessionWait` reserves results before subscribing to job completion. The normal outboxes keep their pending records until the parent's wait receipt commits. A committed receipt acknowledges only the structured results that survive in the final model-facing text. If a tool-result hook removes or rewrites an item, its unchanged metadata does not count as delivery; the automatic notification remains eligible. An already queued notification owns its delivery, including when the app restores it after recalling queued user input. This protocol also applies to a nested Bash launch after its outer tool result commits. The wait tool itself requires a top-level receipt.

Successful Bash results in `wait` and automatic completion messages show the last 4,096 UTF-16 units when `bash_task` is declared and the retained log is intact. Automatic delivery also checks that the launching turn declared the log reader, since per-turn tool restrictions can end before an idle wake. Longer results include a truncation marker, start cursor and instructions for reading earlier bytes. Failed jobs, truncated logs and sessions without log access retain the ordinary tail. A new wait receipt records the `tail-v1` projection in its details when it shortens a result. Delivery confirmation uses that receipt's version, so an older receipt or a changed tool roster after reopening cannot silently change what counted as delivered.

Child file evidence stays in the parent receipt for Review and Rewind, independently of model delivery. Goal consumes individual outcomes, including the original command's verification identity and observed file versions.

The `task-wait` suite drives real SDK sessions and controlled shell processes. The opt-in `task-wait-live` suite drives the built Electron app with the configured provider in a temporary profile. It releases two fresh verification codes when the parent waits and checks both codes in the single final response.
