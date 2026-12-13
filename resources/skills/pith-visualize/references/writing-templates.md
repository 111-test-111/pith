# Writing and editing templates

Deliver a requested rewrite as usable prose. A view helps when the reader needs to choose among requested alternatives, compare a common brief across audiences, or plan a set of deliverables. Preserve the factual claims and the audience's context. Use editorial criteria that can be observed in the copy instead of assigning scores.

## Compare variants for one brief

Use tabs for short peer examples. The reply can name the tradeoff and preserve any copy the reader asked to reuse.

```json
{
  "version": 1,
  "title": "Illustrative reminder for two audiences",
  "summary": "The customer line explains the effect on shipping. The internal line highlights the action and cutoff.",
  "html": "<pith-tabs label=\"Reminder variants\" bind=\"audience\"><pith-tab label=\"Customer\" value=\"customer\"><p>Order by 4 p.m. for next-day shipping.</p></pith-tab><pith-tab label=\"Internal team\" value=\"internal\"><p>Flag any order received after 4 p.m. for the following dispatch.</p></pith-tab></pith-tabs>",
  "state": {
    "audience": "customer"
  }
}
```

## Filter an editorial plan by stage

Use a small set of meaningful filters when the reader needs to switch between stages. Keep due dates and status text explicit.

```json
{
  "version": 1,
  "title": "Illustrative editorial plan",
  "summary": "The launch email is ready for review. The FAQ and help article are still in drafting.",
  "html": "<pith-stack><pith-select label=\"Stage\" bind=\"stage\"><pith-option label=\"All stages\" value=\"\"></pith-option><pith-option label=\"Drafting\" value=\"draft\"></pith-option><pith-option label=\"Ready for review\" value=\"review\"></pith-option></pith-select><pith-table label=\"Editorial deliverables\" data-ref=\"items\" filter-field=\"stage\" filter-ref=\"stage\"><pith-column label=\"Deliverable\" field=\"title\"></pith-column><pith-column label=\"Due\" field=\"due\"></pith-column><pith-column label=\"Next action\" field=\"action\"></pith-column></pith-table></pith-stack>",
  "state": {
    "stage": ""
  },
  "data": {
    "items": [
      {
        "title": "Launch email",
        "due": "18 May",
        "action": "Review delivery claim",
        "stage": "review"
      },
      {
        "title": "FAQ",
        "due": "20 May",
        "action": "Draft pricing answers",
        "stage": "draft"
      },
      {
        "title": "Help article",
        "due": "22 May",
        "action": "Draft setup section",
        "stage": "draft"
      }
    ]
  }
}
```

