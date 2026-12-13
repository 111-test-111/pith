# Office templates

Use measured figures for reporting and actual dates for schedules. Copy a complete input and replace its illustrative data. Use a plain table when the reader mainly needs an exact lookup.

## Actuals against targets

Compare measures with a common unit. Use grouped bars for differences between teams or periods. A deficit is readable from position and the series labels.

```json
{
  "version": 1,
  "title": "Illustrative support volume versus target",
  "summary": "Chat closed 72 of its target of 80 tickets. Email exceeded its target by 6.",
  "html": "<pith-chart kind=\"bar\" label=\"Closed tickets\" unit=\"tickets\" data-ref=\"channels\" category=\"channel\"><pith-series label=\"Actual\" field=\"actual\"></pith-series><pith-series label=\"Target\" field=\"target\"></pith-series></pith-chart>",
  "data": {
    "channels": [
      {
        "channel": "Chat",
        "actual": 72,
        "target": 80
      },
      {
        "channel": "Email",
        "actual": 66,
        "target": 60
      },
      {
        "channel": "Phone",
        "actual": 48,
        "target": 50
      }
    ]
  }
}
```

## Overlapping milestones

Place durations on one relative clock. Include the actual date anchor when known. A zero-duration span is a milestone.

```json
{
  "version": 1,
  "title": "Illustrative launch schedule",
  "summary": "Drafting and review overlap on day 4. Launch is on day 9 after kickoff.",
  "html": "<pith-timing label=\"Days after kickoff\" unit=\"days\" total=\"10\"><pith-span id=\"draft\" label=\"Draft\" start=\"0\" duration=\"5\" group=\"Content\"></pith-span><pith-span id=\"review\" label=\"Review\" start=\"4\" duration=\"3\" group=\"Approval\"></pith-span><pith-span id=\"launch\" label=\"Launch\" start=\"9\" duration=\"0\" tone=\"green\"></pith-span></pith-timing>"
}
```

## Cost calculator

Expose an assumption only when changing it informs a decision. Use an explicit currency or unit and state which charges are included.

```json
{
  "version": 1,
  "title": "Illustrative print budget",
  "summary": "At 100 copies, the modeled print cost is $55, including a $15 setup fee. The budget is $90.",
  "html": "<pith-stack><pith-slider label=\"Copies\" bind=\"copies\" min=\"50\" max=\"250\" step=\"10\"></pith-slider><pith-meter label=\"Projected cost against budget\" value-ref=\"total\" min=\"0\" max=\"90\" unit=\"USD\"></pith-meter></pith-stack>",
  "state": {
    "copies": 100
  },
  "derived": {
    "variable": {
      "op": "mul",
      "args": [
        {
          "ref": "copies"
        },
        0.4
      ]
    },
    "total": {
      "op": "add",
      "args": [
        {
          "ref": "variable"
        },
        15
      ]
    }
  }
}
```

## Budget variance waterfall

Start at zero with the opening budget as the first bar. Use positive changes for spending increases and negative changes for reductions. Compute the forecast from those same inputs and give it its own readout so every figure reconciles.

```json
{
  "version": 1,
  "title": "Illustrative budget variance",
  "summary": "The forecast is 131,000 USD, 11,000 USD above the opening budget. Contract labor contributes the largest increase.",
  "html": "<pith-stack><pith-chart kind=\"waterfall\" label=\"Budget to forecast\" unit=\"k USD\"><pith-series label=\"Opening budget\" value-ref=\"opening\"></pith-series><pith-series label=\"Contract labor\" value-ref=\"labor\"></pith-series><pith-series label=\"Licenses\" value-ref=\"licenses\"></pith-series><pith-series label=\"Travel\" value-ref=\"travel\"></pith-series><pith-series label=\"Hosting\" value-ref=\"hosting\"></pith-series></pith-chart><pith-number label=\"Forecast (USD thousands)\" value-ref=\"forecast\"></pith-number></pith-stack>",
  "state": {
    "opening": 120,
    "labor": 18,
    "licenses": 6,
    "travel": -9,
    "hosting": -4
  },
  "derived": {
    "withLabor": {
      "op": "add",
      "args": [
        {
          "ref": "opening"
        },
        {
          "ref": "labor"
        }
      ]
    },
    "withLicenses": {
      "op": "add",
      "args": [
        {
          "ref": "withLabor"
        },
        {
          "ref": "licenses"
        }
      ]
    },
    "withTravel": {
      "op": "add",
      "args": [
        {
          "ref": "withLicenses"
        },
        {
          "ref": "travel"
        }
      ]
    },
    "forecast": {
      "op": "add",
      "args": [
        {
          "ref": "withTravel"
        },
        {
          "ref": "hosting"
        }
      ]
    }
  }
}
```

## Option decision table

Compare the same criteria across every option. Keep the trade-off and its evidence beside the option, and link the real source in the reply when available. Draw the decision from the reader’s priorities.

```json
{
  "version": 1,
  "title": "Illustrative weekly reporting decision",
  "summary": "A shared document fits comment-driven review. The dashboard fits readers who need hourly figures when the team can own the data feed.",
  "html": "<pith-table label=\"Weekly reporting options\" data-ref=\"options\"><pith-column label=\"Option\" field=\"option\"></pith-column><pith-column label=\"Best when\" field=\"fit\"></pith-column><pith-column label=\"Trade-off\" field=\"tradeoff\"></pith-column><pith-column label=\"Evidence\" field=\"evidence\"></pith-column></pith-table>",
  "data": {
    "options": [
      {
        "option": "Shared document",
        "fit": "Inline review",
        "tradeoff": "Manual updates",
        "evidence": "2 pilot reviewers commented inline"
      },
      {
        "option": "Read-only dashboard",
        "fit": "Current figures",
        "tradeoff": "Feed needs monitoring",
        "evidence": "Prototype refreshed hourly"
      },
      {
        "option": "Email digest",
        "fit": "Push updates",
        "tradeoff": "Old copies stay in inboxes",
        "evidence": "Dry run sent one weekly snapshot"
      }
    ]
  }
}
```

