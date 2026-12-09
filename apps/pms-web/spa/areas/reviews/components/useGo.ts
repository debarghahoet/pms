import { useRouter } from '@tanstack/react-router';

/** Goes to an address in the app (a path with its query string): for a filter or a button that moves to another view. */
export function useGo(): (to: string) => void {
  const router = useRouter();
  return (to) => void router.navigate({ href: to });
}
