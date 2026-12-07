import { useSyncExternalStore } from 'react'

/** A per-browser setting, shared across tabs. Keep the current choice in
 *  memory if storage is unavailable. */
export function browserChoice<T extends string>(key: string, fallback: T, accepts: (value: unknown) => value is T) {
  let unsaved: T | undefined
  const listeners = new Set<() => void>()
  function get(): T {
    if (unsaved !== undefined) return unsaved
    try {
      const value = localStorage.getItem(key)
      if (accepts(value)) return value
    } catch {
      // Storage can be disabled in a webview.
    }
    return fallback
  }
  function set(value: T) {
    try {
      localStorage.setItem(key, value)
      unsaved = undefined
    } catch {
      unsaved = value
    }
    listeners.forEach((notify) => notify())
  }
  function subscribe(notify: () => void) {
    listeners.add(notify)
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return
      unsaved = undefined
      notify()
    }
    window.addEventListener('storage', onStorage)
    return () => {
      listeners.delete(notify)
      window.removeEventListener('storage', onStorage)
    }
  }
  function useChoice() {
    return useSyncExternalStore(subscribe, get)
  }
  return { get, set, useChoice }
}
