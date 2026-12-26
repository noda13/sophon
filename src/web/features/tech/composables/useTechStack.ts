import { useMemo } from 'react';
import { useStoredState } from '../../../composables/useStoredState';
import { createStackMatcher, EMPTY_STACK, TechStackSchema } from '../logic/stack';

export const TECH_STACK_STORAGE_KEY = 'sophon-tech-stack';

export function useTechStack() {
  const [stack, save, clear] = useStoredState(TECH_STACK_STORAGE_KEY, TechStackSchema, EMPTY_STACK);
  const matcher = useMemo(() => createStackMatcher(stack), [stack]);
  return { stack, matcher, save, clear };
}
