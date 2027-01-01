import { useCallback, useEffect, useState } from 'react';
import { apiClient, categoryDisplayName } from '@transaction-report/shared';
import type { CategoryDefinition } from '@transaction-report/shared';

export function useCategoryName(): (name: string) => string {
  const [definitions, setDefinitions] = useState<CategoryDefinition[]>([]);

  useEffect(() => {
    apiClient
      .getCategories()
      .then(setDefinitions)
      .catch(() => {});
  }, []);

  return useCallback(name => categoryDisplayName(definitions, name), [definitions]);
}
