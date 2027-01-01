import { useCallback, useEffect, useMemo, useState } from 'react';

export interface MonthYear {
  month: number; // 1-12
  year: number;
}

export interface MonthSelection extends MonthYear {
  navigate: (delta: number) => void;
  setMonthYear: (month: number, year: number) => void;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
}

const URL_PARAM = 'month';

export function monthFromUrl(): MonthYear | null {
  const value = new URLSearchParams(window.location.search).get(URL_PARAM);
  const match = value?.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
}

function writeMonthToUrl(value: string | null): void {
  const url = new URL(window.location.href);
  if (value) url.searchParams.set(URL_PARAM, value);
  else url.searchParams.delete(URL_PARAM);
  window.history.replaceState({}, '', url);
}

export function toMonthYear(date: Date): MonthYear {
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

export function useMonthSelection(initial: MonthYear): MonthSelection {
  const { month: currentMonth, year: currentYear } = toMonthYear(new Date());

  const [{ month, year }, setState] = useState(initial);

  useEffect(() => {
    writeMonthToUrl(`${year}-${String(month).padStart(2, '0')}`);
  }, [month, year]);

  // The next person to sign in on this tab should start on their own latest month.
  useEffect(() => () => writeMonthToUrl(null), []);

  const navigate = useCallback((delta: number) => {
    setState(({ month, year }) => {
      let m = month + delta;
      let y = year;
      if (m > 12) {
        m = 1;
        y++;
      }
      if (m < 1) {
        m = 12;
        y--;
      }
      return { month: m, year: y };
    });
  }, []);

  const setMonthYear = useCallback((month: number, year: number) => {
    setState({ month, year });
  }, []);

  const isCurrentMonth = month === currentMonth && year === currentYear;
  const isPastMonth = year < currentYear || (year === currentYear && month < currentMonth);

  return useMemo(
    () => ({ month, year, navigate, setMonthYear, isCurrentMonth, isPastMonth }),
    [month, year, navigate, setMonthYear, isCurrentMonth, isPastMonth]
  );
}
