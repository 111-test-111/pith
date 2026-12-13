# Software development templates

Base an execution path on code that was inspected and a performance view on captured timings. Keep an isolated fix or straightforward code answer in the normal reply. Use the [diagnostics reference](diagnostics.md) for profile hierarchies and source excerpts, and the [convolution diagram](diagrams.md) for matrix composition.

## Trace the critical path

Use one time origin. Show overlapping calls as separate spans and name the stage that dominates the request.

```json
{
  "version": 1,
  "title": "Illustrative cache-miss request",
  "summary": "The database query consumes 75 ms of the 120 ms request. Response serialization starts after the query completes.",
  "html": "<pith-timing label=\"Cache-miss trace\" unit=\"ms\" total=\"120\"><pith-span id=\"request\" label=\"HTTP request\" start=\"0\" duration=\"120\" group=\"HTTP\"></pith-span><pith-span id=\"cache\" label=\"Cache lookup\" parent=\"request\" start=\"5\" duration=\"10\" group=\"Cache\"></pith-span><pith-span id=\"query\" label=\"Database query\" parent=\"request\" start=\"15\" duration=\"75\" group=\"Database\"></pith-span><pith-span id=\"encode\" label=\"Serialize response\" parent=\"request\" start=\"90\" duration=\"15\" group=\"HTTP\"></pith-span></pith-timing>"
}
```

## Explain two execution paths

Put peer cases in tabs when their difference matters. Use the same node labels and orientation so the change is easy to spot.

```json
{
  "version": 1,
  "title": "Illustrative cache hit and miss",
  "summary": "A hit returns from cache. A miss adds a database fetch before returning.",
  "html": "<pith-tabs label=\"Read path\" bind=\"path\"><pith-tab label=\"Cache hit\" value=\"hit\"><pith-diagram label=\"Cache hit returns directly\" width=\"480\" height=\"100\"><pith-node id=\"request\" label=\"Request\" x=\"12\" y=\"28\" width=\"104\" height=\"44\"></pith-node><pith-node id=\"cache\" label=\"Cache hit\" x=\"183\" y=\"28\" width=\"114\" height=\"44\" tone=\"green\"></pith-node><pith-node id=\"response\" label=\"Response\" x=\"364\" y=\"28\" width=\"104\" height=\"44\"></pith-node><pith-edge from=\"request\" to=\"cache\"></pith-edge><pith-edge from=\"cache\" to=\"response\"></pith-edge></pith-diagram></pith-tab><pith-tab label=\"Cache miss\" value=\"miss\"><pith-diagram label=\"Cache miss fetches from the database\" width=\"480\" height=\"100\"><pith-node id=\"request\" label=\"Request\" x=\"12\" y=\"28\" width=\"104\" height=\"44\"></pith-node><pith-node id=\"database\" label=\"Database fetch\" x=\"183\" y=\"28\" width=\"114\" height=\"44\" tone=\"amber\"></pith-node><pith-node id=\"response\" label=\"Response\" x=\"364\" y=\"28\" width=\"104\" height=\"44\"></pith-node><pith-edge from=\"request\" to=\"database\"></pith-edge><pith-edge from=\"database\" to=\"response\"></pith-edge></pith-diagram></pith-tab></pith-tabs>",
  "state": {
    "path": "hit"
  }
}
```

## Release risk matrix

Use the project’s ordered likelihood and impact definitions and its agreed release-action policy. Keep the action bands fixed across the matrix. Show the individual risks and the evidence for their ratings alongside it.

```json
{
  "version": 1,
  "title": "Illustrative release risk matrix",
  "summary": "Four open risks are listed. Restore time and queue backlog fall in the release-review band because their impact is high and likelihood is at least medium.",
  "html": "<pith-stack><p>Action bands range from 1 (Monitor) to 2 (Mitigate) to 3 (Release review). The register lists four open risks.</p><pith-chart kind=\"heatmap\" label=\"Release action bands\" data-ref=\"bands\" category=\"impact\" y-category=\"likelihood\" value=\"band\" x-label=\"Impact\" y-label=\"Likelihood\"></pith-chart><pith-table label=\"Open release risks\" data-ref=\"risks\"><pith-column label=\"Risk\" field=\"risk\"></pith-column><pith-column label=\"Likelihood\" field=\"likelihood\"></pith-column><pith-column label=\"Impact\" field=\"impact\"></pith-column><pith-column label=\"Action\" field=\"action\"></pith-column><pith-column label=\"Evidence\" field=\"evidence\"></pith-column></pith-table></pith-stack>",
  "data": {
    "bands": [
      {
        "likelihood": "High",
        "impact": "Low",
        "band": 2
      },
      {
        "likelihood": "High",
        "impact": "Medium",
        "band": 3
      },
      {
        "likelihood": "High",
        "impact": "High",
        "band": 3
      },
      {
        "likelihood": "Medium",
        "impact": "Low",
        "band": 1
      },
      {
        "likelihood": "Medium",
        "impact": "Medium",
        "band": 2
      },
      {
        "likelihood": "Medium",
        "impact": "High",
        "band": 3
      },
      {
        "likelihood": "Low",
        "impact": "Low",
        "band": 1
      },
      {
        "likelihood": "Low",
        "impact": "Medium",
        "band": 1
      },
      {
        "likelihood": "Low",
        "impact": "High",
        "band": 2
      }
    ],
    "risks": [
      {
        "risk": "Restore time",
        "likelihood": "High",
        "impact": "High",
        "action": "Release review",
        "evidence": "Two restore drills exceeded the 30-minute target."
      },
      {
        "risk": "Queue backlog",
        "likelihood": "Medium",
        "impact": "High",
        "action": "Release review",
        "evidence": "The peak-load rehearsal hit retry limits."
      },
      {
        "risk": "Slow dashboard",
        "likelihood": "High",
        "impact": "Low",
        "action": "Mitigate",
        "evidence": "Three rehearsal runs exceeded the dashboard latency target."
      },
      {
        "risk": "Duplicate notices",
        "likelihood": "Low",
        "impact": "Low",
        "action": "Monitor",
        "evidence": "Seen during a manual staging retry."
      }
    ]
  }
}
```

