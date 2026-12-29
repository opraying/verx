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

A chart takes its colors as numbers. `ui_charts.Colors.of(design, dark)` makes them from your theme. If your app knows whether it is dark, one chart is enough. The function `both_ways` in the example is for pages that do not know. In this page the colors of the charts do not follow the design system above.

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
