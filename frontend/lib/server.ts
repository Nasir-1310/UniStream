'use client'
// frontend/lib/server.ts
//
// The server's health check (GET /). Asking wakes a sleeping server early,
// and the answer says whether it can send email: without that, people get
// their password on WhatsApp and no page may promise them an email.

import { useSyncExternalStore } from 'react'
import { API } from './api'

let emailOn = true
let answered = false
let asking = false
const listeners = new Set<() => void>()

/**
 * Fire-and-forget ping that starts the backend spinning up while the user is
 * still typing, so the request that matters isn't the one paying the cold start.
 */
export function warmBackend(): void {
  if (asking) return
  asking = true
  // '' resolves to '/api' itself; '/api/' would first bounce off a 308 redirect.
  API.get<{ email?: boolean }>('', { timeout: 120000 })
    .then(({ data }) => {
      answered = true
      const next = data?.email !== false
      if (next === emailOn) return
      emailOn = next
      listeners.forEach(listener => listener())
    })
    .catch(() => { /* best effort; the next page asks again */ })
    .finally(() => {
      asking = false
    })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!answered) warmBackend()
  return () => listeners.delete(listener)
}

const getEmailOn = () => emailOn
const getServerEmailOn = () => true

/** Can the server send email? Yes until it says otherwise. */
export function useEmailOn(): boolean {
  return useSyncExternalStore(subscribe, getEmailOn, getServerEmailOn)
}
