---
title: Charts
group: Large components
order: 1
description: Bars, lines, areas and more, with a legend, values at the pointer and zoom.
symbol: ui_charts.picture, ui_charts.Chart
options: ui_charts.Chart, ui_charts.Mark, ui_charts.Layer, ui_charts.How, ui_charts.Pile
related: stat-card, meter, table
---
```blood play charts_play stacked&+legend
```

A chart is a list of layers over one axis. Point at it to read the values. Press a name in the legend to hide its layer.

`ui_charts.Colors.here(u)` takes the colors from the design system of the place the chart is in. If the system or the browser decides between light and dark, the chart is drawn for both and the one that fits is shown. Every design system of the kit has eight series colors, `chart-1` to `chart-8`. They are also classes, such as `bg-chart-2`. To choose colors yourself, give numbers: `Colors { series: [0x0D9488FF], ..Colors.here(u) }`.

## Areas and limits

```blood live charts_line
```

## In a line of text

```blood live charts_spark
```

## Other kinds

`ui_charts` also has candles, box plots, violins, funnels, flows and rings. See the [reference](/api/ui_charts).

## Keyboard and accessibility

| Key | What it does |
| --- | --- |
| `Tab` | Moves to the chart. |
| `ArrowLeft`, `ArrowRight` | Reads the previous or the next value. |
| `Enter` | Presses it. |
| `+`, `-`, `0` | With `zoom`: zooms in, out, and back to all. |

The first text names the chart for a screen reader.

## Platform differences

None in behavior. The kit draws this component itself, so it behaves the same on every system.