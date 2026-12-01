// Types and helpers for the consumer watchlist (backend/app/api/v1/watchlist.py, HA-04).

import { http } from './api'

export interface WatchlistItem {
  id: string
  vin: string
  created_at: string
  notifications_enabled: boolean
  make: string | null
  model: string | null
  model_year: number | null
  record_count: number
  latest_service_date: string | null
  /** Records added since the watch started: what the alerts were about. */
  new_record_count: number
}

export interface WatchlistOut {
  items: WatchlistItem[]
  total: number
}

export interface WatchStatus {
  vin: string
  watching: boolean
  notifications_enabled: boolean
}

export function getWatchlist(signal?: AbortSignal) {
  return http.get<WatchlistOut>('/me/watchlist', { signal })
}

// The server validates and normalises the VIN; encoding only keeps an odd value from changing the path.
const watchPath = (vin: string) => `/me/watchlist/${encodeURIComponent(vin)}`

export function getWatchStatus(vin: string, signal?: AbortSignal) {
  return http.get<WatchStatus>(watchPath(vin), { signal })
}

export function watchVin(vin: string) {
  return http.post<WatchlistItem>('/me/watchlist', { vin })
}

/** Switch alerts for one watched VIN on or off. The VIN stays on the watchlist either way. */
export function setWatchAlerts(vin: string, enabled: boolean) {
  return http.patch<WatchlistItem>(watchPath(vin), { notifications_enabled: enabled })
}

export function unwatchVin(vin: string) {
  return http.delete(watchPath(vin))
}

/** "2021 Toyota Land Cruiser", or the VIN when the vehicle has no decoded facts yet. */
export function describeWatch(item: WatchlistItem): string {
  return [item.model_year, item.make, item.model].filter(Boolean).join(' ') || item.vin
}
