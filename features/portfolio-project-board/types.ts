export interface ScoreData {
    title: string;
    description: string;
    value: number | null;
    prefix?: string | null;
    /**
     * Optional second figure shown beneath the headline value, for cards that answer two
     * related questions at once (e.g. lifetime vs currently-deployed capital). Both this
     * and `secondaryLabel` must be set for it to render; omitting them leaves every
     * existing card untouched.
     */
    secondaryValue?: number | null;
    secondaryLabel?: string;
  }