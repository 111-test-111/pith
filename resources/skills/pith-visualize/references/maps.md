# World point maps

Use `pith-map` when the pattern depends on where observations happened. Supply geographic coordinates from the data or a reliable source. Give the reader a chart or table instead when the task is ranking or exact lookup. The app supplies a bundled world land outline.

| Attribute | Value |
| --- | --- |
| `label` | Short title naming the geographic pattern. |
| `data-ref` | Dataset with up to 40 location rows. |
| `place` | Field containing a readable, nonblank text label for each location. |
| `latitude`, `longitude` | Fields containing numeric WGS84 decimal degrees. Latitude ranges from −90 to 90 and longitude from −180 to 180. |
| `value` | Optional numeric field. Pith scales point area by magnitude relative to the largest displayed magnitude, with a minimum visible marker. The size legend shows examples from the visible points. Hover, tap, or focus to read the signed value. Omit the field for equal-size points. |
| `unit` | Optional suffix for the value. |
| `filter-field`, `filter-ref` | Optional paired filter. Use the empty string to show all rows. |

The map uses a world-scale equirectangular basemap. Use it for global location patterns and separate close observations with a meaningful filter or a supporting table. Hover, tap, or focus a point to read the label, value and coordinates. Keep the important result understandable from the surrounding reply.

```json
{
  "version": 1,
  "title": "Workshop attendance around the world",
  "summary": "The sample includes workshops in South America, Europe, and East Asia. Seoul has the highest attendance.",
  "html": "<pith-map label=\"Workshop attendance\" data-ref=\"workshops\" place=\"city\" latitude=\"lat\" longitude=\"lon\" value=\"attendance\" unit=\"people\"></pith-map>",
  "data": {
    "workshops": [
      { "city": "São Paulo", "lat": -23.55, "lon": -46.63, "attendance": 24 },
      { "city": "Berlin", "lat": 52.52, "lon": 13.41, "attendance": 34 },
      { "city": "Seoul", "lat": 37.57, "lon": 126.98, "attendance": 48 }
    ]
  }
}
```
