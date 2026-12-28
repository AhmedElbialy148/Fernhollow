'use client'
// npm install chartjs-plugin-datalabels
import React, { useCallback, useMemo, useState } from 'react'
import PieChart, { LabelCustomization } from './PieChart'
import { ChartData, ChartOptions } from 'chart.js'
import PieChartLegend, { PieChartLegendItem } from './PieChartLegend'

// Module-level constants so references stay stable across renders.
// WHY: PieChart's create-effect re-runs (destroying + recreating the chart) when these
// props change by reference. Inline literals would give a fresh ref on every render,
// causing a full chart rebuild on every legend-hover state change.
const RIGHT_LEGEND_LABEL_CUSTOMIZATION: LabelCustomization = {
  color: '#ffffff00',
  font: { size: 12, weight: '500' },
  offsetX: 20,
}

const TOP_LEGEND_LABEL_CUSTOMIZATION: LabelCustomization = {
  color: '#ffffff00',
  font: { size: 12, weight: '500' },
  offsetX: 20,
}

/**
 * Tooltip/plugin defaults. A factory rather than a constant so the slice tooltip can use
 * the same formatter as the legend — otherwise a by-amount chart shows a legend reading
 * "$59.1M" beside a tooltip reading "59142000".
 */
const buildChartOptions = (formatValue?: (v: number) => string): ChartOptions<'pie'> => ({
  plugins: {
    tooltip: {
      backgroundColor: 'rgba(0, 0, 0, 0.9)',
      titleColor: '#fff',
      bodyColor: '#fff',
      borderColor: 'rgba(255, 255, 255, 0.1)',
      borderWidth: 1,
      padding: 12,
      titleFont: { size: 12, weight: 500 },
      bodyFont: { size: 9, weight: 400 },
      displayColors: false,
      callbacks: {
        label: (item: { label?: string; parsed: number; dataset: { data: unknown[] } }) => {
          const value = Number(item.parsed) || 0
          const total = (item.dataset?.data ?? []).reduce(
            (sum: number, v) => sum + (Number(v) || 0), 0,
          )
          const pct = total > 0 ? ((value / total) * 100).toFixed(1) : '0.0'
          const shown = formatValue ? formatValue(value) : value.toLocaleString()
          return `${item.label ?? ''}: ${shown} (${pct}%)`
        },
      },
    },
  },
})

const PieChartContainer = ({
  donut = false,
  cutout = '60%',
  legend = true,
  labelPosition = 'none',
  labelTemplate,
  labelCustomization,
  title,
  data: providedData,
  legendPosition = 'top',
  formatLegendValue,
}: {
  donut?: boolean;
  cutout?: string | number;
  legend?: boolean;
  labelPosition?: 'inside' | 'outside' | 'none';
  labelTemplate?: (label: string, value: number, percentage: number) => string;
  labelCustomization?: LabelCustomization;
  title?: string;
  data?: ChartData<'pie'>;
  legendPosition?: 'top' | 'right'
  /** Formats the value shown after each legend label (e.g. currency for a by-value view). */
  formatLegendValue?: (value: number) => string;
}) => {
  // Colors from bar chart (first 2)
  const barChartColors = {
    paid: {
      background: 'rgba(150, 166, 207, 0.8)', // Dark blue
      border: 'rgba(37, 99, 235, 0.1)', // Border with 0.1 opacity
    },
    unpaid: {
      background: 'rgba(159, 165, 177, 0.8)', // Gray
      border: 'rgba(107, 114, 128, 0.1)', // Border with 0.1 opacity
    },
  }

  // Generate additional distinct yet close colors (similar hue family)
  // Based on the blue-gray palette, create variations
  const additionalColors = [
    { background: 'rgba(37, 69, 71, 0.8)', border: 'rgba(80, 120, 200, 0.1)' }, // Lighter blue-gray
    { background: 'rgba(99, 102, 79, 0.8)', border: 'rgba(130, 150, 180, 0.1)' }, // Light blue-gray
    { background: 'rgba(93, 72, 107, 0.8)', border: 'rgba(100, 130, 170, 0.1)' }, // Medium blue-gray
    { background: 'rgba(110, 125, 150, 0.8)', border: 'rgba(70, 100, 150, 0.1)' }, // Darker blue-gray
  ]

  // Use provided data or fallback to sample data
  const defaultChartData: ChartData<'pie'> = {
    labels: ['Red', 'Blue', 'Yellow', 'Green', 'Purple', 'Orange'],
    datasets: [
      {
        label: 'Dataset 1',
        data: [12, 19, 3, 5, 2, 3],
        backgroundColor: [
          barChartColors.paid.background,      // First color from bar chart
          barChartColors.unpaid.background,    // Second color from bar chart
          additionalColors[0].background,      // Additional distinct color
          additionalColors[1].background,       // Additional distinct color
          additionalColors[2].background,       // Additional distinct color
          additionalColors[3].background,       // Additional distinct color
        ],
        borderColor: [
          barChartColors.paid.border,          // Border with 0.1 opacity
          barChartColors.unpaid.border,        // Border with 0.1 opacity
          additionalColors[0].border,          // Border with 0.1 opacity
          additionalColors[1].border,          // Border with 0.1 opacity
          additionalColors[2].border,          // Border with 0.1 opacity
          additionalColors[3].border,          // Border with 0.1 opacity
        ],
        borderWidth: 1,
      },
    ],
  };

  // If provided data doesn't have colors, add them
  const chartData: ChartData<'pie'> = providedData || defaultChartData;
  
  // Ensure colors are applied if data was provided without them
  if (providedData && providedData.datasets?.[0]) {
    const dataset = providedData.datasets[0];
    const dataLength = Array.isArray(dataset.data) ? dataset.data.length : 0;
    
    // If no backgroundColor provided, add colors
    if (!dataset.backgroundColor || (Array.isArray(dataset.backgroundColor) && dataset.backgroundColor.length === 0)) {
      const allColors = [
        barChartColors.paid.background,
        barChartColors.unpaid.background,
        ...additionalColors.map(c => c.background)
      ];
      dataset.backgroundColor = allColors.slice(0, dataLength);
    }
    
    // If no borderColor provided, add borders
    if (!dataset.borderColor || (Array.isArray(dataset.borderColor) && dataset.borderColor.length === 0)) {
      const allBorders = [
        barChartColors.paid.border,
        barChartColors.unpaid.border,
        ...additionalColors.map(c => c.border)
      ];
      dataset.borderColor = allBorders.slice(0, dataLength);
    }
    
    // Ensure borderWidth is set
    if (!dataset.borderWidth) {
      dataset.borderWidth = 1;
    }
  }

  // Prepare legend items from chart data (include slice value for counts)
  const rawData = chartData.datasets[0]?.data;
  const dataValues = Array.isArray(rawData) ? rawData : [];

  const legendItems: PieChartLegendItem[] = (chartData.labels || []).map((label, index) => {
    const backgroundColor = chartData.datasets[0]?.backgroundColor;
    let color = 'rgba(0, 0, 0, 0.5)'; // default fallback color

    if (Array.isArray(backgroundColor)) {
      const bgColor = backgroundColor[index];
      if (typeof bgColor === 'string') {
        color = bgColor;
      }
    }

    const raw = dataValues[index];
    const value =
      typeof raw === 'number' && !Number.isNaN(raw)
        ? raw
        : typeof raw === 'string'
          ? Number(raw)
          : undefined;
    const safeValue =
      value !== undefined && !Number.isNaN(value) ? value : undefined;

    return {
      label: String(label),
      color,
      value: safeValue,
    };
  });

  /** Rebuilt when the formatter changes, i.e. when the count/amount toggle flips. */
  const chartOptions = useMemo(() => buildChartOptions(formatLegendValue), [formatLegendValue])

  const isRightLegend = legendPosition === 'right'
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)
  /**
   * Slices toggled off from the legend, by index — the behaviour Chart.js's own legend
   * gives you for free and which this custom legend has to reimplement.
   */
  const [hiddenIndices, setHiddenIndices] = useState<number[]>([])

  const toggleSlice = useCallback((index: number) => {
    setHiddenIndices((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    )
    // A hidden slice cannot stay highlighted.
    setHoveredIndex((prev) => (prev === index ? null : prev))
  }, [])

  /**
   * Hidden slices are zeroed rather than removed, so every colour, label and legend index
   * stays aligned with the original data. Chart.js draws a zero-value arc as nothing.
   */
  const visibleChartData = useMemo(() => {
    if (hiddenIndices.length === 0) return chartData
    const ds = chartData.datasets[0]
    if (!ds) return chartData
    const data = (Array.isArray(ds.data) ? ds.data : []).map((v, i) =>
      hiddenIndices.includes(i) ? 0 : (v as number),
    )
    return { ...chartData, datasets: [{ ...ds, data }] }
  }, [chartData, hiddenIndices])

  if (isRightLegend) {
    return (
      <div className='w-full h-full flex flex-row items-center justify-center gap-2'>
        <div className='h-full w-1/2 flex items-center justify-center'>
          <PieChart
            data={visibleChartData}
            legend={false}
            scale={1}
            cutout={110}
            labelPosition='outside'
            labelTemplate={labelTemplate}
            externalActiveIndex={hoveredIndex}
            labelCustomization={RIGHT_LEGEND_LABEL_CUSTOMIZATION}
            options={chartOptions}
          />
        </div>
        <div className='flex-1 min-w-0 flex flex-col items-start justify-center p-2'>
          {title && <h3 className='text-xs md:text-sm text-foreground font-medium mb-2'>{title}</h3>}
          <PieChartLegend
            items={legendItems}
            layout='single-column'
            onItemHover={setHoveredIndex}
            onItemToggle={toggleSlice}
            hiddenIndices={hiddenIndices}
            formatValue={formatLegendValue}
            className=''
          />
        </div>
      </div>
    )
  }

  return (
    <div className='w-full h-full flex flex-col items-center justify-center'>
        {/* Legend Labels */}
        <div className='p-2 w-full mb-auto hidden xl:block'>
          <PieChartLegend items={legendItems} className="" />
        </div>

        <div className='h-[50%] w-[90%] mt-auto mb-5'>
          <PieChart
            data={visibleChartData}
            legend={false}
            scale={1}
            cutout={110}
            labelPosition='outside'
            labelTemplate={labelTemplate}
            labelCustomization={TOP_LEGEND_LABEL_CUSTOMIZATION}
            options={chartOptions}
          />
        </div>

        <h3 className='text-xs md:text-sm text-foreground font-medium mb-2'>{title}</h3>
    </div>
  )
}

export default PieChartContainer
