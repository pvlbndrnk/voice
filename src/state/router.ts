import { useEffect, useState } from 'react';

export type Route =
  | { name: 'today' }
  | { name: 'exercise'; id: string }
  | { name: 'done' }
  | { name: 'library'; id?: string }
  | { name: 'stats'; date?: string }
  | { name: 'settings' };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  switch (parts[0]) {
    case 'exercise':
      return parts[1] ? { name: 'exercise', id: parts[1] } : { name: 'today' };
    case 'done':
      return { name: 'done' };
    case 'library':
      return { name: 'library', id: parts[1] };
    case 'stats':
      return { name: 'stats', date: parts[1] };
    case 'settings':
      return { name: 'settings' };
    default:
      return { name: 'today' };
  }
}

export function routeHref(route: Route): string {
  switch (route.name) {
    case 'today':
      return '#/';
    case 'exercise':
      return `#/exercise/${encodeURIComponent(route.id)}`;
    case 'done':
      return '#/done';
    case 'library':
      return route.id ? `#/library/${encodeURIComponent(route.id)}` : '#/library';
    case 'stats':
      return route.date ? `#/stats/${route.date}` : '#/stats';
    case 'settings':
      return '#/settings';
  }
}

export function navigate(route: Route, replace = false) {
  const href = routeHref(route);
  if (replace) {
    history.replaceState(null, '', href);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = href;
  }
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
