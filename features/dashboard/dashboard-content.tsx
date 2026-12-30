/**
 * Dashboard Content Component (dashboard)
 * 
 * Purpose: Purely presentational — renders health cards, pie charts,
 *          bar chart, risk notifications, and timeline from a pre-fetched summary
 * Used in: features/dashboard/index.tsx
 * Why: Receives the DashboardSummary as a prop (already filtered by the API),
 *      so it has no data-fetching or filtering logic of its own
 * 
 * Steps:
 * 1. Derive health cards config from summary
 * 2. Derive risk notifications from summary
 * 3. Derive pie chart data (by status, by company) from summary
 * 4. Derive bar chart data (leverage vs equity) from summary
 * 5. Render layout: health row → composition + risks → bar chart → slider
 */

'use client'

import React, { useMemo, useState } from 'react'
import { sortLeverageEquityByHighestEquity } from './utils/sort-leverage-equity'
import ScoreCardsContainer from './components/score-cards-container'
import NotificationItemsContainer from './components/notification-items-container'
import { HealthCardConfig } from './components/health-card'
import { NotificationCardConfig, RiskLevel } from './components/notification-card'
import RightSlider from '@/components/design/right-slider'
import PieChartContainer from './components/piechart/PieChartContainer'
import BarChartContainer from './components/barchart/BarChartContainer-v1'
import { ChartData } from 'chart.js'
import { AlertTriangle, AlertCircle, Info } from 'lucide-react'

import type { DashboardSummary } from '@/hooks/useDashboard'
import { capitalizeAllFirstLetters } from '@/lib/utils'
import Timeline from './components/timeline/Timeline'

//////////////////////////////////
// Props
//////////////////////////////////

interface DashboardContentProps {
  /** Pre-aggregated (and optionally filtered) summary from the API */
  summary: DashboardSummary | null
  /** "limited" hides most cards and charts for restricted roles */
  variant?: 'full' | 'limited'
}

//////////////////////////////////
// Component
//////////////////////////////////

/**
 * Repeats `palette` until it covers `count` slices.
 *
 * The palettes hold six colours and were `.slice(0, labels.length)`-ed, so with eleven
 * statuses or a dozen companies every slice past the sixth got no colour at all and
 * Chart.js fell back to grey — several legend dots rendered identical.
 */
function cycleColors(palette: string[], count: number): string[] {
  if (count <= 0) return []
  return Array.from({ length: count }, (_, i) => palette[i % palette.length])
}

export default function DashboardContent({
  summary,
  variant = 'full',
}: DashboardContentProps) {

  //////////////////////////////////////////////////////////////////////////
  // Health Cards — derived from summary
  // WHY: useMemo avoids re-building the array on every render
  // HOW: Maps summary scalars to HealthCardConfig objects
  //////////////////////////////////////////////////////////////////////////
  const healthCards = useMemo<HealthCardConfig[]>(() => {
    const loadingCount = variant === 'limited' ? 2 : 12
    if (!summary) {
      return Array.from({ length: loadingCount }, () => ({
        title: '...',
        value: null,
      }))
    }
    const fullCards: HealthCardConfig[] = [
      // Row 1
      { title: 'total portfolio arv', value: summary.totalPortfolioArv, prefix: '$' },
      {
        title: 'net equity position',
        value: summary.netEquity,
        prefix: '$',
        subtitle: 'Portfolio ARV - Mortgages - Current Investment Value',
      },
      { title: 'total distributed to date', value: summary.totalDistributed, prefix: '$' },
      // Row 2
      { title: 'total private investment', value: summary.totalPrivateInvestment, prefix: '$' },
      { title: 'total accrued interest', value: summary.totalAccruedInterest, prefix: '$' },
      {
        title: 'total investment current value',
        value: summary.totalCurrentInvestment,
        prefix: '$',
        subtitle: 'Allocation amounts + accrued interest',
      },
      // Row 3
      { title: 'live projects', value: summary.liveProjects },
      { title: 'total mortgages', value: summary.totalMortgages, prefix: '$' },
      { title: 'note maturity velocity', value: summary.expiringIn30Days, subtitle: 'Notes maturing within 30 days' },
    ]
    return variant === 'limited' ? fullCards.slice(0, 2) : fullCards
  }, [summary, variant])

  //////////////////////////////////////////////////////////////////////////
  // Risk Notifications — derived from summary thresholds
  // WHY: useMemo keeps the array stable between renders
  // HOW: Pushes notification configs based on leverage/expiration thresholds
  //////////////////////////////////////////////////////////////////////////
  const riskNotifications = useMemo<NotificationCardConfig[]>(() => {
    if (!summary) {
      return Array.from({ length: 3 }, () => ({
        title: '',
        subtitle: '',
      }))
    }
    const notes: NotificationCardConfig[] = []

    if (summary.expiringIn30Days > 0) {
      notes.push({
        title: 'Expiration Reminder',
        subtitle: `${summary.expiringIn30Days} note${summary.expiringIn30Days > 1 ? 's' : ''} expiring within 30 days`,
        risk: summary.expiringIn30Days >= 3 ? 'medium' : 'low',
      })
    }
    return notes
  }, [summary])

  //////////////////////////////////////////////////////////////////////////
  // Pie Chart: Projects by Status (lifecycle phase)
  // WHY: useMemo avoids rebuilding chart data on every render
  // HOW: Reads summary.projectsByStatus keys/values into Chart.js format
  //////////////////////////////////////////////////////////////////////////
  /**
   * Composition can be read by project count or by ARV. One large property and one small
   * one are the same slice by number and very different slices by value, so the two views
   * answer different questions.
   */
  const [compositionMode, setCompositionMode] = useState<'count' | 'value'>('count')
  const byValue = compositionMode === 'value'

  /** Compact currency for the by-amount view; counts stay bare. */
  const formatCompositionValue = useMemo(
    () =>
      byValue
        ? (v: number) =>
            v.toLocaleString('en-US', {
              style: 'currency',
              currency: 'USD',
              notation: 'compact',
              maximumFractionDigits: 1,
            })
        : undefined,
    [byValue],
  )

  const lifecyclePhaseData = useMemo<ChartData<'pie'>>(() => {
    if (!summary) return { labels: [], datasets: [{ data: [] }] }
    const source = byValue ? (summary.arvByStatus ?? {}) : summary.projectsByStatus
    const labels = Object.keys(source).map(capitalizeAllFirstLetters)
    const values = Object.values(source)
    return {
      labels,
      datasets: [{
        label: byValue ? 'ARV by Status' : 'Projects by Status',
        data: values,
        backgroundColor: cycleColors([
          'rgba(150, 166, 207, 0.8)',
          'rgba(159, 165, 177, 0.8)',
          'rgba(37, 69, 71, 0.8)',
          'rgba(120, 102, 79, 1)',
          'rgba(93, 72, 107, 0.8)',
          'rgba(110, 125, 150, 0.8)',
        ], labels.length),
        borderColor: cycleColors([
          'rgba(37, 99, 235, 0.1)',
          'rgba(107, 114, 128, 0.1)',
          'rgba(80, 120, 200, 0.1)',
          'rgba(130, 150, 180, 0.1)',
          'rgba(100, 130, 170, 0.1)',
          'rgba(70, 100, 150, 0.1)',
        ], labels.length),
        borderWidth: 1,
      }],
    }
  }, [summary, byValue])

  //////////////////////////////////////////////////////////////////////////
  // Pie Chart: Projects by Company
  // WHY: Same memoisation rationale as above
  // HOW: Reads summary.projectsByCompany
  //////////////////////////////////////////////////////////////////////////
  const companyData = useMemo<ChartData<'pie'>>(() => {
    if (!summary) return { labels: [], datasets: [{ data: [] }] }
    const source = byValue ? (summary.arvByCompany ?? {}) : summary.projectsByCompany
    const labels = Object.keys(source)
    const values = Object.values(source)
    return {
      labels,
      datasets: [{
        label: byValue ? 'ARV by Company' : 'Projects by Company',
        data: values,
        backgroundColor: cycleColors([
          'rgba(150, 166, 207, 0.8)',
          'rgba(159, 165, 177, 0.8)',
          'rgba(37, 69, 71, 0.8)',
          'rgba(99, 102, 79, 0.8)',
          'rgba(93, 72, 107, 0.8)',
          'rgba(110, 125, 150, 0.8)',
        ], labels.length),
        borderColor: cycleColors([
          'rgba(37, 99, 235, 0.1)',
          'rgba(107, 114, 128, 0.1)',
          'rgba(80, 120, 200, 0.1)',
          'rgba(130, 150, 180, 0.1)',
          'rgba(100, 130, 170, 0.1)',
          'rgba(70, 100, 150, 0.1)',
        ], labels.length),
        borderWidth: 1,
      }],
    }
  }, [summary, byValue])

  //////////////////////////////////////////////////////////////////////////
  // Bar Chart: Leverage vs Equity per project
  // WHY: useMemo + sort utility keep the chart data stable and ordered
  // HOW: Sorts by highest leverage, truncates long addresses for labels
  //////////////////////////////////////////////////////////////////////////
  const leverageEquityData = useMemo<ChartData<'bar'>>(() => {
    if (!summary) return { labels: [], datasets: [] }
    const items = sortLeverageEquityByHighestEquity(summary.leverageEquity)
    const labels = items.map((p) => {
      const addr = p.address || ''
      return addr.length > 25 ? addr.slice(0, 22) + '...' : addr
    })

    return {
      labels,
      datasets: [
        {
          // Dollars owed against the property: bank loan + investor principal + unpaid
          // accrued interest. Note the board's "Leverage %" is the same quantity as a
          // ratio to ARV, so the word means a figure here and a percentage there — the
          // hover tooltip spells out the composition to keep that unambiguous.
          label: 'Leverage',
          data: items.map((p) => p.leverage),
          backgroundColor: 'rgba(150, 166, 207, 0.8)',
          borderColor: 'rgba(150, 166, 207, 1)',
          // Hover is the same muted blue as the resting bar and the pie charts, just at
          // full opacity. It was `rgba(37, 99, 235, 1)` — Tailwind blue-600 — which is far
          // more saturated than anything else on the dashboard and read as a colour change
          // rather than a hover state.
          hoverBackgroundColor: 'rgba(150, 166, 207, 1)',
          hoverBorderColor: 'rgba(150, 166, 207, 1)',
        },
        {
          label: 'Equity',
          data: items.map((p) => p.equity),
          backgroundColor: 'rgba(159, 165, 177, 0.8)',
          borderColor: 'rgba(107, 114, 128, 1)',
          hoverBackgroundColor: 'rgba(107, 114, 128, 1)',
          hoverBorderColor: 'rgba(107, 114, 128, 1)',
        },
      ],
    }
  }, [summary])

  //////////////////////////////////////////////////////////////////////////
  // Risk Notification Slider — local UI state
  //////////////////////////////////////////////////////////////////////////
  const [selectedRisk, setSelectedRisk] = useState<NotificationCardConfig | null>(null)
  const [isSliderOpen, setIsSliderOpen] = useState(false)

  const handleNotificationClick = (config: NotificationCardConfig) => {
    setSelectedRisk(config)
    setIsSliderOpen(true)
  }

  const riskIconConfig: Record<RiskLevel, { icon: React.ComponentType<{ size?: number; className?: string }>; className: string; size?: number }> = {
    high: { icon: AlertTriangle, className: 'text-red-600 dark:text-red-500', size: 18 },
    medium: { icon: AlertCircle, className: 'text-amber-600 dark:text-amber-500', size: 18 },
    low: { icon: Info, className: 'text-blue-500', size: 18 },
  }

  const getRiskHeaderClassName = (risk: NotificationCardConfig['risk'] | undefined): string => {
    if (!risk) return 'backdrop-blur-sm'
    switch (risk) {
      case 'high': return 'bg-red-700/100 dark:bg-red-900/50 backdrop-blur-sm'
      case 'medium': return 'bg-amber-500/40 dark:bg-amber-500/40 backdrop-blur-sm'
      case 'low': return 'bg-blue-900/100 dark:bg-blue-700/50 backdrop-blur-sm'
      default: return 'backdrop-blur-sm'
    }
  }

  const getRiskHeaderIcon = (risk: NotificationCardConfig['risk'] | undefined) => {
    if (!risk) return undefined
    return riskIconConfig[risk]
  }

  //////////////////////////////////////////////////////////////////////////
  // Limited variant — restricted role view
  //////////////////////////////////////////////////////////////////////////
  if (variant === 'limited') {
    return (
      <div className="flex min-h-full w-full flex-col gap-8 border border-transparent">
        <div className="w-full flex-1">
          <div className="flex max-h-[600px] flex-col items-start justify-center border border-transparent">
            Health
            <ScoreCardsContainer config={{ cards: healthCards }} />
          </div>
        </div>
        <div className="flex w-full flex-col items-start justify-start">
          Portfolio Composition
          <div className="flex h-[420px] w-full max-w-3xl items-center justify-center md:h-[400px] 2xl:h-[400px]">
            <PieChartContainer title="By Status" data={lifecyclePhaseData} formatLegendValue={formatCompositionValue} />
          </div>
        </div>
      </div>
    )
  }

  //////////////////////////////////////////////////////////////////////////
  // Full variant — admin view
  //////////////////////////////////////////////////////////////////////////
  return (
    <div className="w-full border border-transparent min-h-full flex flex-col gap-8 print:block print:space-y-6">
      {/* Row 1: Health score cards (2/3) + Risk Notifications (1/3) */}
      <div className='grid grid-cols-1 xl:grid-cols-3 w-full gap-2 print:grid-cols-3 print:break-inside-avoid'>
        <div className="flex flex-col items-start justify-start col-span-1 xl:col-span-2 print:col-span-2 border border-transparent">
          Health
          <ScoreCardsContainer config={{ cards: healthCards }} />
        </div>

        <div className='relative flex flex-col h-full items-start justify-start gap-1 lg:gap-2 col-span-1 rounded-xl border border-foreground/5 p-3'>
          <h3 className='text-sm font-semibold text-foreground/80 mb-2'>Risk Notifications</h3>
          <div className="h-full w-full overflow-y-auto flex flex-col items-start justify-start relative">
            <NotificationItemsContainer
              config={riskNotifications}
              onCardClick={handleNotificationClick}
              isLoading={!summary}
            />
          </div>

          {riskNotifications.length > 6 && (
            <>
              <div className='absolute lg:dark:hidden rounded-b-xl bottom-0 left-0 w-full h-[50px] bg-gradient-to-t md:from-[#f0f3fc] from-[#f2f2f3] dark:from-[#111416ce] lg:dark:via-[#0f1113] to-transparent'/>
              <div className='hidden lg:dark:block absolute rounded-b-xl -bottom-6 left-0 w-full h-[50px] bg-gradient-to-t from-transparent via-[#0f1113] to-transparent'/>
            </>
          )}
        </div>
      </div>

      {/* Row 2: Pie charts 50/50 */}
      <div className='flex flex-col items-start justify-start w-full print:break-inside-avoid'>
        <div className='mb-2 lg:mb-4 flex flex-wrap items-center justify-between gap-2'>
          <h3 className='text-sm font-semibold text-foreground/80'>Portfolio Composition</h3>
          <span className='hidden print:inline text-xs text-foreground/60'>{byValue ? 'By amount (ARV)' : 'By count'}</span>
          {/* By number vs by value — the same buckets counted or summed by ARV. */}
          <div className='inline-flex rounded-md border border-foreground/20 overflow-hidden print:hidden'>
            {([
              { mode: 'count' as const, label: 'By count', hint: 'Share by number of projects' },
              { mode: 'value' as const, label: 'By amount', hint: 'Share by ARV' },
            ]).map((opt) => (
              <button
                key={opt.mode}
                type='button'
                title={opt.hint}
                aria-pressed={compositionMode === opt.mode}
                onClick={() => setCompositionMode(opt.mode)}
                className={`px-2.5 py-1 text-xs transition-colors ${
                  compositionMode === opt.mode
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-foreground hover:bg-muted/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <div className='grid grid-cols-1 xl:grid-cols-2 w-full gap-2 print:grid-cols-2'>
          <div className='flex items-center justify-center xl:h-[400px] rounded-xl border border-foreground/5 p-3'>
            <PieChartContainer title="By Status" data={lifecyclePhaseData} legendPosition="right" formatLegendValue={formatCompositionValue} />
          </div>
          <div className='flex items-center justify-center xl:h-[400px] rounded-xl border border-foreground/5 p-3'>
            <PieChartContainer title="By Company" data={companyData} legendPosition="right" formatLegendValue={formatCompositionValue} />
          </div>
        </div>
      </div>

      {/* Row 3: Leverage & Equity bar chart */}
      <div className='flex flex-col items-start justify-start h-[300px] md:h-[400px] 2xl:h-[400px] print:!h-auto print:break-inside-avoid'>
        <h3
          className='text-sm font-semibold text-foreground/80 mb-2'
          title={'Leverage = bank loan + investor principal + unpaid accrued interest. '
            + 'Equity = ARV minus leverage, so the two stack to ARV. '
            + 'Sorted by equity, highest first.'}
        >
          Leverage &amp; Equity Heatmap
        </h3>
        
        <div className="flex items-center justify-center w-full h-full
        bg-[rgba(0,0,0,0.02)] border-[rgba(0,0,0,0.03)] rounded-lg
        dark:bg-[rgba(255,255,255,0.05)] dark:border-[rgba(255,255,255,0.05)] mr-2">
          <BarChartContainer title="" data={leverageEquityData} />
        </div>
      </div>

      {/* <div className='flex flex-col items-start justify-start'>
        Portfolio Performance
        <span className='text-sm text-muted-foreground'>Upcoming expirations and total capital due at each "spike"</span>
        <div className='overflow-x-auto w-full h-[300px] md:h-[400px] 2xl:h-[500px] flex items-center justify-start'>
          <Timeline className="" expirations={summary?.timelineExpirations} />
        </div>
      </div> */}

      {/* Right Slider for Risk Notification Details */}
      <div className='print:hidden'>
      <RightSlider
        isOpen={isSliderOpen}
        onClose={() => { setIsSliderOpen(false); setSelectedRisk(null) }}
        header={selectedRisk?.title || 'Risk Notification'}
        subHeader={selectedRisk?.subtitle}
        headerClassName={getRiskHeaderClassName(selectedRisk?.risk)}
        headerIcon={getRiskHeaderIcon(selectedRisk?.risk)}
        closeOnOverlayClick={true}
      >
        <div className="p-4">
          {selectedRisk && (
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-foreground/80 mb-2">Risk Level</h3>
                <p className="text-base font-medium text-foreground capitalize">{selectedRisk.risk}</p>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground/80 mb-2">Description</h3>
                <p className="text-sm text-foreground/70">{selectedRisk.subtitle}</p>
              </div>
            </div>
          )}
        </div>
      </RightSlider>
      </div>
    </div>
  )
}
