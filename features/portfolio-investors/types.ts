/**
 * Kept structurally identical to the board's `ScoreData`
 * (`features/portfolio-project-board/types.ts`), which is the type the shared `ScoreCards`
 * component actually declares. The duplication predates this change — if the two drift,
 * cards silently lose fields, so add to both.
 */
export interface ScoreData {
  title: string;
  description: string;
  value: number | null;
  prefix?: string | null;
  /** Optional second figure under the headline value; needs `secondaryLabel` set too. */
  secondaryValue?: number | null;
  secondaryLabel?: string;
}

export type InvestorJourneyItem = {
  title: string;
  description: string;
  date: string;
  color: 'blue' | 'green' | 'red';
};