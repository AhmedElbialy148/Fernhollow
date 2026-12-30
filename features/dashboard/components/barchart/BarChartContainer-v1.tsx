'use client'

import React, { useEffect, useMemo, useState } from 'react'
import BarChart from './BarChart'
import PieChartLegend, { PieChartLegendItem } from '../piechart/PieChartLegend'
import { ChartData } from 'chart.js'

interface BarChartContainerProps {
    title: string;
    valueColors?: string[]; // RGB colors for value labels (one per dataset)
    data?: ChartData<'bar'>; // Optional chart data
}

/** How many categories to show from the start of labels/datasets (parent should pass pre-sorted data). */
type BarSizeMode = '10' | '25' | '50' | 'all'

/**
 * Keeps first `limit` categories aligned across labels and every dataset (and per-index color arrays).
 * WHY: Dashboard leverage chart is sorted by leverage; user picks top N via the dropdown.
 */
function sliceBarChartData(data: ChartData<'bar'>, mode: BarSizeMode): ChartData<'bar'> {
  if (mode === 'all') return data

  const limit = Number(mode)
  const rawLabels = data.labels
  const labels = Array.isArray(rawLabels) ? rawLabels : []
  const n = Math.min(limit, labels.length)
  if (n === 0) return data

  const newLabels = labels.slice(0, n)

  const datasets = (data.datasets ?? []).map((ds) => {
    const arr = ds.data
    const newData = Array.isArray(arr) ? arr.slice(0, n) : arr
    let bg = ds.backgroundColor
    if (Array.isArray(bg)) bg = bg.slice(0, n) as typeof bg
    let bc = ds.borderColor
    if (Array.isArray(bc)) bc = bc.slice(0, n) as typeof bc
    let hb = ds.hoverBackgroundColor
    if (Array.isArray(hb)) hb = hb.slice(0, n) as typeof hb
    let hbc = ds.hoverBorderColor
    if (Array.isArray(hbc)) hbc = hbc.slice(0, n) as typeof hbc
    return {
      ...ds,
      data: newData,
      backgroundColor: bg,
      borderColor: bc,
      hoverBackgroundColor: hb,
      hoverBorderColor: hbc,
    }
  })

  return { ...data, labels: newLabels, datasets }
}

/** Fallback sample data (module scope so useMemo deps stay stable when `data` is omitted). */
const DEFAULT_BAR_CHART_DATA: ChartData<'bar'> = {
  labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  datasets: [
    {
      label: 'Paid',
      data: [1200, 1900, 2300, 2800, 2500, 3200, 3100, 2900, 2700, 3000, 2800, 3200],
      backgroundColor: 'rgba(150, 166, 207, 0.8)',
      // Muted blue throughout, matching the pie charts. Only the fallback sample data,
      // but keeping it in step stops the vibrant blue-600 reappearing if a caller ever
      // renders this without passing `data`.
      borderColor: 'rgba(150, 166, 207, 1)',
      hoverBackgroundColor: 'rgba(150, 166, 207, 1)',
      hoverBorderColor: 'rgba(150, 166, 207, 1)',
    },
    {
      label: 'Unpaid',
      data: [300, 500, 400, 600, 450, 700, 650, 550, 500, 600, 550, 700],
      backgroundColor: 'rgba(159, 165, 177, 0.8)',
      borderColor: 'rgba(107, 114, 128, 1)',
      hoverBackgroundColor: 'rgba(107, 114, 128, 1)',
      hoverBorderColor: 'rgba(107, 114, 128, 1)',
    },
  ],
}

const BarChartContainer = ({
    title,
    valueColors,
    data: providedData,
}: BarChartContainerProps) => {

const paidUnpaidData = providedData ?? DEFAULT_BAR_CHART_DATA

const [primaryColor, setPrimaryColor] = useState<string>("#000000");
const [secondaryColor, setSecondaryColor] = useState<string>("#000000");
const [tertiaryColor, setTertiaryColor] = useState<string>("#000000");
const [foregroundColor, setForegroundColor] = useState<string>("#000000");
/** Theme-aware grid lines: `--foreground` at low alpha; Y grid is lighter than X. */
const [xAxisGridColor, setXAxisGridColor] = useState('hsl(0 0% 3.9% / 0.14)');
const [yAxisGridColor, setYAxisGridColor] = useState('hsl(0 0% 3.9% / 0.07)');
const [barSize, setBarSize] = useState<BarSizeMode>('25')

    // Function to update colors from CSS variables
    const updateColors = () => {
        
          const colorPrimary = getComputedStyle(document.documentElement)
            .getPropertyValue('--color-primary').trim();
          const colorSecondary = getComputedStyle(document.documentElement)
            .getPropertyValue('--color-secondary').trim();
          const colorTertiary = getComputedStyle(document.documentElement)
            .getPropertyValue('--color-tertiary').trim();
          // Get foreground color (HSL format: "0 0% 3.9%")
          const foregroundHsl = getComputedStyle(document.documentElement)
            .getPropertyValue('--secondary-foreground').trim();
          // Convert HSL to hsl() format
          if (foregroundHsl) {
            setForegroundColor(`hsl(${foregroundHsl})`);
          }
          const fgRaw = getComputedStyle(document.documentElement)
            .getPropertyValue('--foreground').trim();
          if (fgRaw) {
            setXAxisGridColor(`hsl(${fgRaw} / 0.04)`);
            setYAxisGridColor(`hsl(${fgRaw} / 0.13)`);
          }
        // const colorPrimary = "#ffffff36";
        // const colorSecondary = "#ffffff";
        // const colorTertiary = "#8b5cf6";
        if (colorPrimary) setPrimaryColor(colorPrimary);
        if (colorSecondary) setSecondaryColor(colorSecondary);
        if (colorTertiary) setTertiaryColor(colorTertiary);
    };

    // Initial color setup
    useEffect(() => {
    updateColors();
    }, []);

    // Listen for theme changes
    useEffect(() => {
    // Create a MutationObserver to watch for changes to the document's class or style
    const observer = new MutationObserver(updateColors);
    
    // Start observing the document with the configured parameters
    observer.observe(document.documentElement, { 
        attributes: true, 
        attributeFilter: ['class', 'style'] 
    });
    
    // Clean up the observer on component unmount
    return () => observer.disconnect();
    }, []);

  /** Datasets toggled off from the legend, by index — Chart.js legend behaviour, by hand. */
  const [hiddenDatasets, setHiddenDatasets] = useState<number[]>([])

  const toggleDataset = React.useCallback((index: number) => {
    setHiddenDatasets((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index],
    )
  }, [])

  const displayData = useMemo(() => {
    const sliced = sliceBarChartData(paidUnpaidData, barSize)
    if (hiddenDatasets.length === 0) return sliced
    // `hidden` keeps the dataset in place so legend indices and colours stay aligned;
    // dropping it would renumber everything underneath.
    return {
      ...sliced,
      datasets: sliced.datasets.map((ds, i) => ({ ...ds, hidden: hiddenDatasets.includes(i) })),
    }
  }, [paidUnpaidData, barSize, hiddenDatasets])

  // Prepare legend items from bar chart datasets (stacked elements)
  const legendItems: PieChartLegendItem[] = (paidUnpaidData.datasets || []).map((dataset) => {
    let color = 'rgba(0, 0, 0, 0.5)'; // default fallback color
    
    if (typeof dataset.backgroundColor === 'string') {
      color = dataset.backgroundColor;
    } else if (Array.isArray(dataset.backgroundColor) && dataset.backgroundColor.length > 0) {
      const bgColor = dataset.backgroundColor[0];
      if (typeof bgColor === 'string') {
        color = bgColor;
      }
    }
    
    return {
      label: dataset.label || '',
      color,
    };
  });

  const [isMobile, setIsMobile] = useState(false);
  
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <div className='relative text-foreground flex flex-col items-center justify-center h-full w-full'>
        {/* Legend + bar width control */}
        <div className='p-2 w-full flex flex-wrap justify-between items-center gap-3'>
          <PieChartLegend
            items={legendItems}
            layout="flex-row"
            className=""
            onItemToggle={toggleDataset}
            hiddenIndices={hiddenDatasets}
          />
          <label className="flex items-center gap-2 text-xs text-muted-foreground shrink-0 print:hidden">
            <span className="whitespace-nowrap">Show</span>
            <select
              value={barSize}
              onChange={(e) => setBarSize(e.target.value as BarSizeMode)}
              className="rounded-md border border-border bg-background px-2 py-1.5 text-xs text-foreground shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Number of categories to show"
            >
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="all">All</option>
            </select>
          </label>
        </div>

        <div className="w-full h-full min-h-0 min-w-0 overflow-x-hidden p-2">
          <div className="relative h-full w-full min-w-0 p-2">
              <BarChart
              // backgroundColor = "rgba(255, 255, 255, 0.1)"
              // borderColor = "rgba(255, 255, 255, 0.1)"
              borderWidth = {0}
              borderRadius = {0}
              // hoverBackgroundColor = {primaryColor}
              // hoverBorderColor = {primaryColor}
              // xAxisLabel = ''
              // yAxisLabel = ''
              // title = ''
              legend = {false}
              responsive = {true}
              maintainAspectRatio = {false}
              animation = {true}
              barPercentage = {0.4}
              categoryPercentage = {0.8}
              indexAxis = 'x'
              stacked = {true}
              xAxisTicksDisplay = {isMobile ? false : true}
              yAxisTicksDisplay = {isMobile ? false : true}
              // xAxisTicksColor = {primaryColor}
              // yAxisTicksColor = {primaryColor}
              xAxisGridDisplay = {true}
              yAxisGridDisplay = {true}
              xAxisGridColor = {xAxisGridColor}
              yAxisGridColor = {yAxisGridColor}

              data={displayData}
          //   title="Quarterly Financial Performance"
          //   xAxisLabel="Quarter"
          //   yAxisLabel="Amount (USD)"
          //   borderRadius={8}
          //   stacked={true}
              options={{
              /**
               * Index mode so hovering any part of a bar reports the whole project, not
               * just the segment under the cursor. The two series stack to ARV, so seeing
               * one without the other tells you very little.
               */
              interaction: { mode: 'index' as const, intersect: false },
              plugins: {
                  tooltip: {
                  mode: 'index' as const,
                  intersect: false,
                  callbacks: {
                      /** Currency, so the series lines read like the cards above them. */
                      label: (item: { dataset: { label?: string }; parsed: { y?: number | null } }) =>
                          `${item.dataset?.label ?? ''}: ${(Number(item.parsed?.y) || 0).toLocaleString('en-US', {
                              style: 'currency', currency: 'USD', maximumFractionDigits: 0,
                          })}`,
                      /**
                       * ARV is not a series of its own — the two bars stack to it — so it is
                       * derived here. `footer` renders bold and sits directly under the series
                       * lines, which is where a total belongs.
                       *
                       * The composition of "leverage" deliberately lives on the chart heading's
                       * tooltip rather than here: repeating it on every hover pushed this total
                       * far down the panel.
                       */
                      footer: (items: { parsed: { y?: number | null } }[]) => {
                          const total = (items ?? []).reduce((sum, i) => sum + (Number(i.parsed?.y) || 0), 0)
                          if (!total) return []
                          return [`ARV: ${total.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })}`]
                      },
                  },
                  },
                  // Add datalabels plugin to show values on bars with colors
                  datalabels: {
                      display: false,
                      color: function(context: any) {
                          // Get the dataset index
                          const datasetIndex = context.datasetIndex;
                          // Use provided valueColors if available
                          if (valueColors && valueColors[datasetIndex]) {
                              return valueColors[datasetIndex];
                          }
                          // Fallback to foreground color from state
                          return foregroundColor || '#000000';
                      },
                      anchor: 'end',
                      align: 'start',
                      font: {
                          size: 11,
                          weight: 500,
                      },
                      formatter: (value: number) => {
                          // Format the value (e.g., add commas for thousands)
                          return value.toLocaleString();
                      },
                  },
              },
              }}
              />
            </div>
        </div>


        <h3 className='text-xs md:text-sm text-foreground font-medium mb-2'>{title}</h3>
    </div>

  


  )
}

export default BarChartContainer

