import React from 'react'
import HealthCard, { HealthCardConfig } from './health-card'

interface HealthCardsConfig {
  cards: HealthCardConfig[]
}

interface ScoreCardsContainerProps {
  config: HealthCardsConfig
}

const ScoreCardsContainer = ({ config }: ScoreCardsContainerProps) => {
  const gridClassName =
    config.cards.length <= 2
      ? 'grid grid-cols-1 gap-3 sm:grid-cols-2 h-full w-full max-w-3xl'
      : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 h-full w-full'

  return (
    <div className={gridClassName}>
      {config.cards.map((cardConfig, index) => (
      <div key={index} className='col-span-1 p-1 md:p-1 w-full'>
        <HealthCard config={cardConfig} />
      </div>
      ))}
    </div>
  )
}

export default ScoreCardsContainer
