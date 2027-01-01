import { useEffect, useState } from 'react';
import { apiClient } from '@transaction-report/shared';
import { monthFromUrl, toMonthYear } from './useMonthSelection';
import type { MonthYear } from './useMonthSelection';

/** The month in the URL, else the latest report's month. Null while that is being looked up. */
export function useInitialMonth(): MonthYear | null {
  const [initial, setInitial] = useState(monthFromUrl);

  useEffect(() => {
    if (initial) return;
    let cancelled = false;
    const start = (date: Date) => {
      if (!cancelled) setInitial(toMonthYear(date));
    };
    apiClient
      .getTrendAnalysis(1)
      .then(({ reports }) => start(reports[0] ? new Date(reports[0].Date) : new Date()))
      .catch(() => start(new Date()));
    return () => {
      cancelled = true;
    };
  }, [initial]);

  return initial;
}
